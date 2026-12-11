import asyncio
from collections import OrderedDict
from hashlib import sha256
from html import escape
import ipaddress
import io
import json
import re
import socket
from threading import Lock
import zipfile
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from typing import Literal
from uuid import uuid4
from urllib.parse import parse_qs, urljoin, urlparse

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, Response, UploadFile, status
import httpx
from openai import OpenAI
from pydantic import BaseModel, Field, HttpUrl, field_validator
from bs4 import BeautifulSoup

from app import database, guest_store
from app.auth import get_optional_user
from app.config import get_openai_api_key
from app.schemas import JobCreate, JobResponse

router = APIRouter(prefix="/jobs", tags=["jobs"])
_JOB_PARSE_CACHE: OrderedDict[str, dict[str, object]] = OrderedDict()
_JOB_PARSE_CACHE_LOCK = Lock()
_JOB_PARSE_CACHE_SIZE = 64


def _normalize_job_url_input(value: object) -> object:
    """Accept copied bare domains while still requiring an absolute HTTP URL."""
    if not isinstance(value, str):
        return value
    cleaned = value.strip().strip("<>").rstrip(".,;)")
    if cleaned.startswith("//"):
        return f"https:{cleaned}"
    if cleaned and not re.match(r"^[a-z][a-z0-9+.-]*://", cleaned, flags=re.IGNORECASE):
        return f"https://{cleaned}"
    return cleaned


class JobAttachmentPreview(BaseModel):
    company: str = ""
    title: str = ""
    description: str
    source_url: str = ""
    filename: str
    notice: str


class JobUrlExtractRequest(BaseModel):
    url: HttpUrl

    @field_validator("url", mode="before")
    @classmethod
    def normalize_url(cls, value: object) -> object:
        return _normalize_job_url_input(value)


class JobUrlExtractResponse(BaseModel):
    company: str = ""
    title: str = ""
    description: str
    source_url: str
    notice: str


async def _validate_public_http_url(url: str) -> None:
    parsed = urlparse(url)
    if parsed.scheme not in {"http", "https"} or not parsed.hostname or parsed.username or parsed.password:
        raise HTTPException(status_code=422, detail="공개된 http 또는 https 공고 URL을 입력해 주세요.")
    try:
        results = await asyncio.to_thread(socket.getaddrinfo, parsed.hostname, parsed.port or (443 if parsed.scheme == "https" else 80), type=socket.SOCK_STREAM)
    except OSError as exc:
        raise HTTPException(status_code=422, detail="공고 URL의 서버 주소를 확인할 수 없습니다.") from exc
    if not results or any(not ipaddress.ip_address(item[4][0]).is_global for item in results):
        raise HTTPException(status_code=422, detail="내부망 또는 사설 네트워크 주소는 가져올 수 없습니다.")


async def _fetch_saramin_job_html(url: str) -> tuple[str, str]:
    parsed = urlparse(url)
    rec_idx = parse_qs(parsed.query).get("rec_idx", [""])[0]
    if not re.fullmatch(r"\d{1,20}", rec_idx):
        raise HTTPException(status_code=422, detail="사람인 상세 공고 URL에서 공고 번호(rec_idx)를 찾지 못했습니다. 검색 목록 주소가 아닌 공고 상세 주소를 입력해 주세요.")

    endpoint = "https://www.saramin.co.kr/zf_user/jobs/relay/view-ajax"
    await _validate_public_http_url(endpoint)
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        "Accept": "text/html, */*; q=0.01",
        "Accept-Language": "ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7",
        "Origin": "https://www.saramin.co.kr",
        "Referer": url,
        "X-Requested-With": "XMLHttpRequest",
    }
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(15.0), follow_redirects=False) as client:
            response = await client.post(endpoint, data={"rec_idx": rec_idx}, headers=headers)
            if response.is_redirect:
                raise HTTPException(status_code=502, detail="사람인 공고 본문 요청이 다른 페이지로 이동했습니다. 상세 공고 URL을 확인해 주세요.")
            response.raise_for_status()
            if len(response.content) > 5 * 1024 * 1024:
                raise HTTPException(status_code=413, detail="사람인 공고 내용이 너무 커서 불러올 수 없습니다.")
            html = response.text
            try:
                payload = response.json()
                fragments: list[str] = []

                def collect_html(value: object) -> None:
                    if isinstance(value, str) and "<" in value and ">" in value:
                        fragments.append(value)
                    elif isinstance(value, dict):
                        for child in value.values():
                            collect_html(child)
                    elif isinstance(value, list):
                        for child in value:
                            collect_html(child)

                collect_html(payload)
                if fragments:
                    html = "\n".join(fragments)
            except ValueError:
                pass
            if len(BeautifulSoup(html, "html.parser").get_text(" ", strip=True)) < 80:
                raise HTTPException(status_code=422, detail="사람인 응답에서 공고 본문을 찾지 못했습니다. 공고가 비공개·마감됐거나 사람인 응답 형식이 바뀌었을 수 있습니다.")
            return html, url
    except HTTPException:
        raise
    except httpx.HTTPStatusError as exc:
        raise HTTPException(status_code=502, detail=f"사람인에서 공고 본문 요청을 거절했습니다. (HTTP {exc.response.status_code})") from exc
    except httpx.RequestError as exc:
        raise HTTPException(status_code=502, detail="사람인 공고 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.") from exc


async def _fetch_public_job_page(url: str) -> tuple[str, str]:
    parsed = urlparse(url)
    hostname = (parsed.hostname or "").lower()
    if hostname == "saramin.co.kr" or hostname.endswith(".saramin.co.kr"):
        await _validate_public_http_url(url)
        return await _fetch_saramin_job_html(url)

    current_url = url
    headers = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", "Accept": "text/html,application/xhtml+xml", "Accept-Language": "ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7"}
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(12.0), follow_redirects=False, max_redirects=0) as client:
            for _ in range(5):
                await _validate_public_http_url(current_url)
                async with client.stream("GET", current_url, headers=headers) as response:
                    if response.is_redirect:
                        location = response.headers.get("location")
                        if not location:
                            raise HTTPException(status_code=422, detail="공고 페이지가 올바르지 않은 이동 주소를 반환했습니다.")
                        current_url = urljoin(current_url, location)
                        continue
                    response.raise_for_status()
                    content_type = response.headers.get("content-type", "").lower()
                    if "html" not in content_type and "xhtml" not in content_type:
                        raise HTTPException(status_code=415, detail="현재는 웹페이지 형식의 공고 URL만 가져올 수 있습니다. PDF는 파일로 첨부해 주세요.")
                    chunks = bytearray()
                    async for chunk in response.aiter_bytes():
                        chunks.extend(chunk)
                        if len(chunks) > 5 * 1024 * 1024:
                            raise HTTPException(status_code=413, detail="공고 페이지 크기가 너무 커서 읽을 수 없습니다.")
                    charset = response.encoding or "utf-8"
                    return bytes(chunks).decode(charset, errors="replace"), str(response.url)
        raise HTTPException(status_code=422, detail="공고 페이지의 이동 횟수가 너무 많습니다.")
    except HTTPException:
        raise
    except httpx.HTTPStatusError as exc:
        raise HTTPException(status_code=502, detail=f"공고 사이트가 페이지 요청을 거절했습니다. (HTTP {exc.response.status_code})") from exc
    except httpx.RequestError as exc:
        raise HTTPException(status_code=502, detail="공고 페이지에 연결하지 못했습니다. URL과 사이트 접근 가능 여부를 확인해 주세요.") from exc


async def _fetch_reader_text(url: str) -> str:
    """Use Jina Reader only when direct fetching cannot expose a public posting."""
    await _validate_public_http_url(url)
    reader_url = f"https://r.jina.ai/{url}"
    headers = {"Accept": "text/plain", "X-Return-Format": "text"}
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(25.0), follow_redirects=True) as client:
            response = await client.get(reader_url, headers=headers)
            response.raise_for_status()
            if len(response.content) > 2 * 1024 * 1024:
                return ""
            return "\n".join(line.strip() for line in response.text.splitlines() if line.strip())[:20_000]
    except httpx.HTTPError:
        return ""


def _has_job_detail_sections(text: str) -> bool:
    detail_headings = re.compile(
        r"주요\s*업무|담당\s*업무|직무\s*내용|자격\s*요건|지원\s*자격|필수\s*요건|"
        r"우대\s*(?:사항|조건)|필수\s*역량|기술\s*스택|이런\s*(?:업무|분|기술)|"
        r"responsibilities|qualifications|requirements|"
        r"required\s+(?:skills?|qualifications?)|preferred\s+(?:skills?|qualifications?)",
        re.IGNORECASE,
    )
    return bool(detail_headings.search(text))


def _has_sufficient_job_posting_details(
    text: str, structured_posting: dict[str, object] | None
) -> bool:
    if structured_posting:
        structured_details = "\n".join(
            _jsonld_text(structured_posting.get(key))
            for key in ("description", "responsibilities", "qualifications")
        )
        return (
            bool(structured_posting.get("skills"))
            or _has_job_detail_sections(structured_details)
            or len(structured_details) >= 1_000
        )
    return (
        _has_job_detail_sections(text)
        or len(text) >= 1_000
    )


async def _fetch_job_page_with_fallback(url: str) -> tuple[str, str]:
    """Use Reader when direct fetching exposes metadata but not the job details."""
    direct_error: HTTPException | None = None
    try:
        source_host = (urlparse(url).hostname or "").lower()
        if source_host == "saramin.co.kr" or source_host.endswith(".saramin.co.kr"):
            html, final_url = await _fetch_saramin_job_html(url)
        else:
            html, final_url = await _fetch_public_job_page(url)
        _, _, description = _extract_job_page_fields(html)
        structured_posting = _find_jobposting_jsonld(html)
        if len(description) >= 80 and _has_sufficient_job_posting_details(
            description, structured_posting
        ):
            return html, final_url
        direct_error = HTTPException(
            status_code=422,
            detail="공고 본문에서 상세한 업무 또는 자격요건을 읽지 못했습니다.",
        )
    except HTTPException as exc:
        direct_error = exc

    reader_text = await _fetch_reader_text(url)
    if len(reader_text) >= 80:
        fallback_html = f"<html><body><main><pre>{escape(reader_text)}</pre></main></body></html>"
        return fallback_html, url
    if direct_error:
        raise direct_error
    raise HTTPException(status_code=422, detail="공고 URL에서 본문을 가져오지 못했습니다. 공개된 공고 주소인지 확인해 주세요.")


def _extract_job_page_fields(html: str) -> tuple[str, str, str]:
    soup = BeautifulSoup(html, "html.parser")
    title = ""
    company = ""
    structured_description = ""
    structured_posting: dict[str, object] | None = None

    def first_text(node: object) -> str:
        if isinstance(node, dict):
            return str(node.get("name") or node.get("alternateName") or "").strip()
        return " ".join(node.get_text(" ", strip=True).split()) if node else ""

    def collect_job_postings(value: object) -> list[dict[str, object]]:
        if isinstance(value, list):
            return [item for child in value for item in collect_job_postings(child)]
        if not isinstance(value, dict):
            return []
        raw_type = value.get("@type", [])
        types = raw_type if isinstance(raw_type, list) else [raw_type]
        found = [value] if any(str(item).lower() == "jobposting" for item in types) else []
        for child in value.values():
            found.extend(collect_job_postings(child))
        return found

    for script in soup.find_all("script", attrs={"type": re.compile(r"ld\+json", re.I)}):
        try:
            payload = json.loads(script.string or script.get_text())
        except (TypeError, ValueError):
            continue
        job_postings = collect_job_postings(payload)
        if not job_postings:
            continue
        posting = job_postings[0]
        structured_posting = posting
        title = str(posting.get("title") or "").strip()
        company = first_text(posting.get("hiringOrganization"))
        structured_description = str(posting.get("description") or "").strip()
        if title or company or structured_description:
            break

    if not title:
        for selector in (
            ".tit_job", ".job_tit", ".recruitment-title", ".job-title",
            "[data-testid*='job-title']", "[class*='jobTitle']",
            "main h1", "article h1", "h1",
        ):
            title = first_text(soup.select_one(selector))
            if title:
                break
    if not company:
        for selector in (".company_name", ".company_nm", ".company-name", "[itemprop='hiringOrganization']"):
            company = first_text(soup.select_one(selector))
            if company:
                break

    for key in ("og:site_name", "application-name"):
        node = soup.find("meta", attrs={"property": key}) or soup.find("meta", attrs={"name": key})
        if node and node.get("content"):
            company = company or node["content"].strip()
            break
    page_title = soup.title.get_text(" ", strip=True) if soup.title else ""
    description = ""
    for key in ("og:description", "description"):
        node = soup.find("meta", attrs={"property": key}) or soup.find("meta", attrs={"name": key})
        if node and node.get("content"):
            description = node["content"].strip()
            break
    for node in soup(["script", "style", "noscript", "svg", "header", "footer", "nav", "aside"]):
        node.decompose()
    main = soup.find("main") or soup.find("article") or soup.body or soup
    structured_description = BeautifulSoup(structured_description, "html.parser").get_text(" ", strip=True)
    description = structured_description or description
    if structured_posting and structured_description:
        # JobPosting JSON-LD already contains the canonical posting. Send only its
        # relevant fields instead of repeating the same content from the full page.
        structured_labels = {
            "employmentType": "고용 형태",
            "datePosted": "등록일",
            "validThrough": "마감일",
            "jobLocation": "근무지",
            "experienceRequirements": "경력 요건",
            "educationRequirements": "학력 요건",
            "qualifications": "자격 요건",
            "responsibilities": "주요 업무",
            "skills": "기술",
            "baseSalary": "급여",
            "jobBenefits": "복지",
            "industry": "산업 분야",
            "occupationalCategory": "직무 분야",
        }
        compact_fields = [f"회사명: {company}", f"직무명: {title}"]
        for key, label in structured_labels.items():
            value = structured_posting.get(key)
            if value:
                compact_fields.append(f"{label}: {json.dumps(value, ensure_ascii=False, separators=(',', ':'))}")
        compact_fields.append(f"공고 원문: {structured_description}")
        text = "\n".join(compact_fields)
    else:
        text = "\n".join(line.strip() for line in main.get_text("\n").splitlines() if line.strip())
        if description and description not in text:
            text = f"{description}\n{text}"
    text = text[:20_000]
    if len(text) < 80:
        raise HTTPException(status_code=422, detail="공고 본문을 읽지 못했습니다. 로그인 필요 페이지나 JavaScript로만 표시되는 페이지는 파일 첨부를 이용해 주세요.")
    company_guess, title_guess = _suggest_job_fields(text)
    company = company or company_guess
    title = title or title_guess
    if not title and page_title:
        normalized_page_title = " ".join(page_title.split())
        is_generic_title = normalized_page_title.lower() in {
            "사람인", "채용", "채용정보", "채용공고", "careers", "career", "jobs", "job search",
        }
        if not is_generic_title and normalized_page_title != company:
            title = normalized_page_title
    return company[:150], title[:150], text


def _suggest_job_fields(text: str) -> tuple[str, str]:
    lines = [" ".join(line.split()).strip(" -•|\t") for line in text.splitlines()]
    lines = [line for line in lines if line]
    company = ""
    title = ""
    company_index = next((index for index, line in enumerate(lines) if re.match(r"(?:회사명|기업명|회사|기업)(?:\s*[:：])?$", line) or re.match(r"(?:회사명|기업명|회사|기업)\s*[:：]", line)), -1)
    if company_index >= 0:
        match = re.match(r"(?:회사명|기업명|회사|기업)\s*[:：]?\s*(.{2,100})", lines[company_index])
        company = match.group(1).strip() if match else (lines[company_index + 1] if company_index + 1 < len(lines) else "")
    if not company:
        for line in lines[:20]:
            if re.search(r"(?:\(주\)|㈜|주식회사|유한회사)", line) and len(line) <= 100:
                company = line
                break
    title_index = next((index for index, line in enumerate(lines) if re.match(r"(?:모집\s*직무|모집\s*분야|채용\s*분야|직무명|포지션)(?:\s*[:：])?$", line) or re.match(r"(?:모집\s*직무|모집\s*분야|채용\s*분야|직무명|포지션)\s*[:：]", line)), -1)
    if title_index >= 0:
        match = re.match(r"(?:모집\s*직무|모집\s*분야|채용\s*분야|직무명|포지션)\s*[:：]?\s*(.{2,120})", lines[title_index])
        title = match.group(1).strip() if match else (lines[title_index + 1] if title_index + 1 < len(lines) else "")
    if not title:
        for line in lines[:15]:
            candidate = re.sub(r"\s+", " ", line)
            if (
                len(candidate) >= 6
                and len(candidate) <= 120
                and not re.search(r"GOODVIBE|INTERVIEW PREP|채용\s*공고|사람인|출처\s*:", candidate, re.I)
                and not re.search(r"(?:마감|확인일|경력|학력|근무지)\s*[:：]", candidate)
                and ("개발자" in candidate or "채용" in candidate or "모집" in candidate or "엔지니어" in candidate)
            ):
                title = candidate
                break
    if not title:
        title = next((line for line in lines[:20] if 4 <= len(line) <= 60 and line != company and not re.search(r"GOODVIBE|INTERVIEW PREP|사람인|지원자격|주요업무|복리후생|근무조건|마감일|접수기간|채용\s*공고|^회사명$|^기업명$", line, re.I)), "")
    title = re.split(r"(?:입니다|합니다)[.!?]?\s*", title, maxsplit=1)[0].strip()
    if title.endswith(" 채용"):
        title = title[:-3].strip()
    return company[:150], title[:150]


async def _read_job_attachment(file: UploadFile) -> str:
    filename = (file.filename or "").lower()
    suffix = filename.rsplit(".", 1)[-1] if "." in filename else ""
    if suffix not in {"pdf", "txt", "docx"}:
        raise HTTPException(status_code=415, detail="공고 첨부는 PDF, DOCX, TXT 파일만 지원합니다.")
    data = await file.read(10 * 1024 * 1024 + 1)
    if len(data) > 10 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="공고 파일은 10MB 이하로 첨부해 주세요.")
    try:
        if suffix == "pdf":
            try:
                from pypdf import PdfReader
            except ImportError as exc:
                raise HTTPException(status_code=503, detail="PDF 처리 모듈이 없습니다. 백엔드에서 requirements.txt를 설치해 주세요.") from exc
            text = "\n".join(page.extract_text() or "" for page in PdfReader(io.BytesIO(data)).pages)
        elif suffix == "docx":
            with zipfile.ZipFile(io.BytesIO(data)) as archive:
                xml = ET.fromstring(archive.read("word/document.xml"))
            text = "\n".join(
                "".join(node.text or "" for node in paragraph.iter() if node.tag.endswith("}t"))
                for paragraph in xml.iter()
                if paragraph.tag.endswith("}p")
            )
        else:
            try:
                text = data.decode("utf-8-sig")
            except UnicodeDecodeError:
                text = data.decode("cp949", errors="replace")
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=422, detail="첨부 공고에서 글자를 읽지 못했습니다.") from exc
    cleaned = "\n".join(line.strip() for line in text.splitlines() if line.strip())
    if not cleaned:
        raise HTTPException(status_code=422, detail="첨부 파일에 읽을 수 있는 공고 내용이 없습니다.")
    return cleaned[:20_000]


def _job_response(record: dict) -> JobResponse:
    fields = JobResponse.model_fields
    return JobResponse.model_validate({key: record[key] for key in fields if key in record})


def _clean_text(text: str, max_len: int) -> str:
    # 1. Remove markdown links [label](url) -> label
    text = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", text)
    # 2. Remove full URLs
    text = re.sub(r"https?://\S+", "", text)
    # 3. Remove parenthesized domain citations, including mobile subdomains.
    domain_pattern = r"(?:[a-zA-Z0-9-]+\.)+(?:com|co\.kr|kr|net|org|io|ai)"
    text = re.sub(
        rf"\(\s*(?:출처\s*[:：]\s*)?{domain_pattern}(?:\s*[,;|]\s*[^)]*)?\s*\)",
        "",
        text,
        flags=re.I,
    )
    # 4. Remove standalone domain names, including mobile subdomains.
    text = re.sub(rf"\b{domain_pattern}\b", "", text, flags=re.I)
    text = re.sub(r"\(\s*(?:m|mobile)\.\s*\)", "", text, flags=re.I)
    # 5. Clean leftover empty parentheses or trailing punctuation
    text = re.sub(r"\(\s*\)", "", text)
    text = " ".join(text.split()).strip(" .")
    return text[:max_len]


def _compact_job_posting_for_ai(text: str, max_chars: int = 10_000) -> str:
    """Keep posting facts useful for matching while dropping repeated page chrome."""
    lines = [" ".join(line.split()) for line in text.splitlines()]
    unique_lines: list[str] = []
    seen: set[str] = set()
    for line in lines:
        key = line.casefold()
        if not line or key in seen:
            continue
        seen.add(key)
        unique_lines.append(line)

    compact = "\n".join(unique_lines)
    if len(compact) <= max_chars:
        return compact

    priority = re.compile(
        r"담당\s*업무|주요\s*업무|자격\s*요건|지원\s*자격|필수\s*요건|우대\s*사항|"
        r"기술\s*스택|보유\s*기술|근무\s*조건|근무지|연봉|급여|복리\s*후생|고용\s*형태|"
        r"경력|학력|채용\s*분야|모집\s*직무|모집\s*분야|회사명|기업명|직무명|포지션",
        re.IGNORECASE,
    )
    selected = set(range(min(12, len(unique_lines))))
    for index, line in enumerate(unique_lines):
        if priority.search(line):
            selected.add(index)
            if index + 1 < len(unique_lines):
                selected.add(index + 1)

    result: list[str] = []
    size = 0
    for index in sorted(selected):
        line = unique_lines[index]
        added = len(line) + (1 if result else 0)
        if size + added > max_chars:
            continue
        result.append(line)
        size += added
    return "\n".join(result) or compact[:max_chars]


class JobUrlParseRequest(BaseModel):
    url: HttpUrl
    resume_skills: list[str] = Field(default_factory=list)
    resume_summary: str = Field(default="")
    posting_text: str = Field(default="", max_length=20_000)

    @field_validator("url", mode="before")
    @classmethod
    def normalize_url(cls, value: object) -> object:
        return _normalize_job_url_input(value)


class ParsedJobPosting(BaseModel):
    company: str = Field(description="공고에 적힌 기업명")
    title: str = Field(description="모집 직무명")
    company_profile: str = Field(default="자료 없음", max_length=300, description="원문에 명시된 기업 소개 또는 사업 분야")
    salary_and_bonus: str = Field(default="자료 없음", max_length=300, description="원문에 명시된 연봉 및 성과급")
    external_benefits: str = Field(default="자료 없음", max_length=300, description="원문에 명시된 복지 정보")
    financials: str = Field(default="자료 없음", max_length=300, description="원문에 명시된 매출액 및 영업이익")
    employee_growth_and_tenure: str = Field(default="자료 없음", max_length=300, description="원문에 명시된 인원 및 근속 정보")
    work_life_balance: str = Field(default="자료 없음", max_length=300, description="원문에 명시된 워라밸 정보")
    hiring_frequency: str = Field(default="자료 없음", max_length=300, description="원문에 명시된 채용 동향")
    recent_news: list[str] = Field(default_factory=list, max_length=2, description="원문에 명시된 기업 소식")
    job_field: str = Field(default="공고 미기재", description="모집 분야")
    location: str = Field(
        default="공고 미기재",
        description="일반적인 근무 지역을 시/군/구 단위까지만 기재. 도로명, 번지, 건물명, 층·호수, 우편번호 등 상세 주소는 제외",
    )
    required_experience: str = Field(default="공고 미기재", description="필요 경력")
    required_certifications: list[str] = Field(default_factory=list, max_length=10, description="자격증")
    job_field_confirmed: bool = Field(
        default=False,
        description="공고 제목이나 주요 업무에서 모집 분야가 직접적이고 명확하게 드러나면 true",
    )
    location_confirmed: bool = Field(
        default=False,
        description="실제 공고에서 시/군/구 단위의 근무 지역을 확인할 수 있으면 true",
    )
    required_experience_confirmed: bool = Field(
        default=False,
        description="실제 공고에 경력 조건이 명확히 제시되면 true",
    )
    required_certifications_confirmed: bool = Field(
        default=False,
        description="실제 공고에서 필수 자격증이 하나 이상 명시되면 true",
    )
    required_skills: list[str] = Field(
        default_factory=list,
        max_length=20,
        description="자격요건과 업무에 명시된 필수 기술·언어·프레임워크·도구. 경력이나 학력 조건만으로 기술을 추측하지 않음",
    )
    required_qualifications: list[str] = Field(
        default_factory=list,
        max_length=15,
        description="필수 경력·학력·자격증·근무조건 등 기술 스택이 아닌 자격요건",
    )
    preferred_qualifications: list[str] = Field(
        default_factory=list,
        max_length=15,
        description="우대사항에 명시된 기술과 경험. 우대사항이 비어 있으면 빈 목록",
    )
    description: str = Field(default="", max_length=2500, description="주요 업무 요약")
    official_benefits: str = Field(default="공고 원문 미기재", max_length=500, description="공고에 명시된 복지")


def _find_jobposting_jsonld(html: str) -> dict[str, object] | None:
    soup = BeautifulSoup(html, "html.parser")

    def visit(value: object) -> list[dict[str, object]]:
        if isinstance(value, list):
            return [item for child in value for item in visit(child)]
        if not isinstance(value, dict):
            return []
        raw_type = value.get("@type", [])
        types = raw_type if isinstance(raw_type, list) else [raw_type]
        found = [value] if any(str(item).casefold() == "jobposting" for item in types) else []
        for child in value.values():
            found.extend(visit(child))
        return found

    for script in soup.find_all("script", attrs={"type": re.compile(r"ld\+json", re.I)}):
        try:
            postings = visit(json.loads(script.string or script.get_text()))
        except (TypeError, ValueError):
            continue
        if postings:
            return postings[0]
    return None


def _jsonld_text(value: object) -> str:
    if value is None:
        return ""
    if isinstance(value, str):
        return BeautifulSoup(value, "html.parser").get_text(" ", strip=True)
    if isinstance(value, (int, float)):
        return str(value)
    if isinstance(value, list):
        return ", ".join(part for item in value if (part := _jsonld_text(item)))
    if isinstance(value, dict):
        for key in ("name", "value", "description", "streetAddress", "addressLocality", "addressRegion"):
            if value.get(key):
                return _jsonld_text(value[key])
    return ""


def _jsonld_list(value: object, limit: int = 20) -> list[str]:
    if isinstance(value, list):
        candidates = [_jsonld_text(item) for item in value]
    else:
        candidates = re.split(r"[\n;•|]+|,(?=\s*[A-Za-z가-힣0-9+#])", _jsonld_text(value))
    result: list[str] = []
    seen: set[str] = set()
    for candidate in candidates:
        item = " ".join(candidate.split()).strip(" -·,\t")
        if item and item.casefold() not in seen:
            result.append(item[:200])
            seen.add(item.casefold())
        if len(result) >= limit:
            break
    return result


_LOCATION_REGIONS = {
    "서울특별시": ("서울", True),
    "서울시": ("서울", True),
    "서울": ("서울", True),
    "부산광역시": ("부산", True),
    "부산시": ("부산", True),
    "부산": ("부산", True),
    "대구광역시": ("대구", True),
    "대구시": ("대구", True),
    "대구": ("대구", True),
    "인천광역시": ("인천", True),
    "인천시": ("인천", True),
    "인천": ("인천", True),
    "광주광역시": ("광주", True),
    "광주시": ("광주", True),
    "광주": ("광주", True),
    "대전광역시": ("대전", True),
    "대전시": ("대전", True),
    "대전": ("대전", True),
    "울산광역시": ("울산", True),
    "울산시": ("울산", True),
    "울산": ("울산", True),
    "세종특별자치시": ("세종", True),
    "세종시": ("세종", True),
    "세종": ("세종", True),
    "경기도": ("경기", False),
    "경기": ("경기", False),
    "강원특별자치도": ("강원", False),
    "강원도": ("강원", False),
    "강원": ("강원", False),
    "충청북도": ("충북", False),
    "충북": ("충북", False),
    "충청남도": ("충남", False),
    "충남": ("충남", False),
    "전북특별자치도": ("전북", False),
    "전라북도": ("전북", False),
    "전북": ("전북", False),
    "전라남도": ("전남", False),
    "전남": ("전남", False),
    "경상북도": ("경북", False),
    "경북": ("경북", False),
    "경상남도": ("경남", False),
    "경남": ("경남", False),
    "제주특별자치도": ("제주", True),
    "제주도": ("제주", True),
    "제주": ("제주", True),
}
_LOCATION_REGION_PATTERN = re.compile(
    r"(?<![가-힣])("
    + "|".join(re.escape(region) for region in sorted(_LOCATION_REGIONS, key=len, reverse=True))
    + r")(?![가-힣])"
)
_LOCATION_AREA_PATTERN = re.compile(r"(?<![가-힣0-9])([가-힣0-9]+(?:시|군|구))(?![가-힣])")


def _generalize_location(value: str) -> str:
    text = " ".join(value.split()).strip()
    if not text:
        return ""
    if re.fullmatch(r"(?:전국|재택|원격|하이브리드|remote|hybrid|nationwide)", text, re.IGNORECASE):
        return text

    locations: list[str] = []
    for candidate in re.split(r"\s*[,;|/·]\s*", text):
        region_match = _LOCATION_REGION_PATTERN.search(candidate)
        if region_match:
            region = _LOCATION_REGIONS[region_match.group(1)]
            areas = _LOCATION_AREA_PATTERN.findall(candidate[region_match.end():])
            location = " ".join((region[0], *areas[:1 if region[1] else 2]))
        else:
            areas = _LOCATION_AREA_PATTERN.findall(candidate)
            if not areas:
                continue
            location = " ".join(areas[:2] if areas[0].endswith("시") and len(areas) > 1 else areas[:1])
        if location and location not in locations:
            locations.append(location)
    return ", ".join(locations)[:150]


def _jsonld_location_text(value: object) -> str:
    locations = value if isinstance(value, list) else [value]
    extracted: list[str] = []
    for item in locations:
        address = item.get("address") if isinstance(item, dict) else item
        if address is None:
            address = item
        if isinstance(address, dict):
            region = _jsonld_text(address.get("addressRegion"))
            locality = _jsonld_text(address.get("addressLocality"))
            location = " ".join(part for part in (region, locality) if part)
            if not location:
                location = _jsonld_text(address)
        else:
            location = _jsonld_text(address)
        if location:
            extracted.append(location)
    return ", ".join(extracted)


def _posting_from_jsonld(raw: dict[str, object] | None) -> ParsedJobPosting | None:
    if raw is None:
        return None

    organization = raw.get("hiringOrganization")
    company = _jsonld_text(organization)
    if isinstance(organization, dict):
        company = _jsonld_text(organization.get("name")) or company

    description = _jsonld_text(raw.get("description"))
    responsibilities = _jsonld_text(raw.get("responsibilities"))
    if responsibilities and responsibilities not in description:
        description = f"{description}\n주요 업무: {responsibilities}".strip()
    description = "\n".join(line.strip() for line in description.splitlines() if line.strip())[:2500]

    qualifications = _jsonld_list(raw.get("qualifications"), limit=30)
    preferred_terms = re.compile(r"우대|선호|preferred|nice.to.have", re.I)
    preferred = [item for item in qualifications if preferred_terms.search(item)][:15]
    required = [item for item in qualifications if item not in preferred][:15]
    skills = _jsonld_list(raw.get("skills"), limit=20)

    location = _generalize_location(_jsonld_location_text(raw.get("jobLocation")))

    organization_profile = _jsonld_text(organization.get("description")) if isinstance(organization, dict) else ""
    salary = _jsonld_text(raw.get("baseSalary"))
    benefits = _jsonld_text(raw.get("jobBenefits"))
    job_field = _jsonld_text(raw.get("occupationalCategory"))[:150]
    required_experience = _jsonld_text(raw.get("experienceRequirements"))[:150]
    required_certifications = [
        item
        for item in required
        if re.search(r"자격증|면허|certification|license", item, re.I)
    ]
    if (
        not company
        or not _jsonld_text(raw.get("title"))
        or len(description) < 80
        or not qualifications
        or not skills
    ):
        return None

    return ParsedJobPosting(
        company=company[:150],
        title=_jsonld_text(raw.get("title"))[:150],
        company_profile=organization_profile[:300] or "자료 없음",
        salary_and_bonus=salary[:300] or "자료 없음",
        location=location or "공고 미기재",
        required_experience=required_experience or "공고 미기재",
        required_skills=skills,
        required_certifications=required_certifications,
        job_field_confirmed=bool(job_field),
        location_confirmed=bool(location),
        required_experience_confirmed=bool(required_experience),
        required_certifications_confirmed=bool(required_certifications),
        required_qualifications=required,
        preferred_qualifications=preferred,
        description=description,
        official_benefits=benefits[:500] or "공고 원문 미기재",
        external_benefits=benefits[:300] or "자료 없음",
        job_field=job_field or "공고 미기재",
    )


def _cached_job_posting(text: str) -> ParsedJobPosting | None:
    key = sha256(text.encode("utf-8")).hexdigest()
    with _JOB_PARSE_CACHE_LOCK:
        value = _JOB_PARSE_CACHE.get(key)
        if value is None:
            return None
        _JOB_PARSE_CACHE.move_to_end(key)
    return ParsedJobPosting.model_validate(value)


def _cache_job_posting(text: str, posting: ParsedJobPosting) -> None:
    key = sha256(text.encode("utf-8")).hexdigest()
    with _JOB_PARSE_CACHE_LOCK:
        _JOB_PARSE_CACHE[key] = posting.model_dump()
        _JOB_PARSE_CACHE.move_to_end(key)
        while len(_JOB_PARSE_CACHE) > _JOB_PARSE_CACHE_SIZE:
            _JOB_PARSE_CACHE.popitem(last=False)


class ParsedJobAnalysis(BaseModel):
    # 1. 실제 채용 공고 원문 기준 정보
    company: str = Field(max_length=150, description="순수 회사명만 간결하게 기재")
    title: str = Field(max_length=150, description="모집 직무명만 간결하게 기재")
    job_field: str = Field(
        default="공고 미기재",
        description="모집 분야 또는 부서/직군. 공고 제목이나 주요 업무에서 명확히 드러나는 분야도 작성 가능 (예: 백엔드 개발, AI 엔지니어링, 산업자동화·구동장치 기술영업)",
    )
    location: str = Field(
        default="공고 미기재",
        description="일반적인 근무 지역을 시/군/구 단위까지만 기재 (예: 서울 강남구, 경기 성남시 분당구). 도로명, 번지, 건물명, 층·호수, 우편번호 등 상세 주소는 제외",
    )
    required_experience: str = Field(
        default="경력 무관 / 공고 미기재",
        description="필요 경력 요약 (예: 신입, 경력 2년 이상, 신입/경력 무관 등)",
    )
    required_certifications: list[str] = Field(
        default_factory=list,
        description="필수 또는 우대 자격증 목록 (없으면 빈 리스트)",
    )
    job_field_confirmed: bool = Field(
        default=False,
        description="UI 표시용 확인 상태. 공고 제목이나 주요 업무에 모집 분야가 직접적이고 명확하게 드러나면 true. 단순 추측만 가능한 경우에만 false",
    )
    location_confirmed: bool = Field(
        default=False,
        description="UI 표시용 확인 상태. 실제 공고에서 시/군/구 단위의 근무 지역을 확인할 수 있으면 true, 없거나 모호하면 false",
    )
    required_experience_confirmed: bool = Field(
        default=False,
        description="UI 표시용 확인 상태. 실제 공고에 경력 조건이 명확히 제시되면 true, 경력직 여부만 있고 세부 연차를 확인할 수 없는 경우를 포함해 불충분하면 false",
    )
    required_certifications_confirmed: bool = Field(
        default=False,
        description="UI 표시용 확인 상태. 실제 공고에서 필수 자격증이 하나 이상 명시되면 true, 필수 자격증이 명시되지 않았거나 확인할 수 없으면 false",
    )
    required_skills: list[str] = Field(
        default_factory=list,
        description="자격요건이나 업무에 명시된 필수 기술·언어·프레임워크·도구",
    )
    required_qualifications: list[str] = Field(
        default_factory=list, description="기타 필수 자격요건 (학력, 전공, 병역 등)"
    )
    preferred_qualifications: list[str] = Field(
        default_factory=list,
        description="우대사항에 명시된 기술과 경험. 공고에 우대사항이 없으면 빈 목록",
    )
    description: str = Field(description="실제 채용 공고 본문에 명시된 주요 업무 및 세부 내용 요약")
    official_benefits: str = Field(
        default="공고 원문 미기재",
        description="실제 채용 공고 본문에 직접 적혀 있는 복지 및 처우 조건",
    )

    # 2. 입력한 URL에서 직접 확인한 기업 정보
    company_profile: str = Field(default="자료 없음", max_length=300, description="입력 URL 본문에 적힌 회사 소개 또는 사업 분야")
    salary_and_bonus: str = Field(default="자료 없음", description="입력 URL 본문에 적힌 연봉 및 성과급")
    external_benefits: str = Field(default="자료 없음", description="입력 URL 본문에 적힌 복지 정보")
    financials: str = Field(default="자료 없음", description="입력 URL 본문에 적힌 매출액 및 영업이익")
    employee_growth_and_tenure: str = Field(default="자료 없음", description="입력 URL 본문에 적힌 인원 및 근속 정보")
    work_life_balance: str = Field(default="자료 없음", description="입력 URL 본문에 적힌 워라밸 정보")
    hiring_frequency: str = Field(default="자료 없음", description="입력 URL 본문에 적힌 채용 동향")
    recent_news: list[str] = Field(default_factory=list, description="입력 URL 본문에 적힌 기업 소식")

    # 3. 출처·신뢰도 및 차이 안내
    company_info_sources: list[str] = Field(
        default_factory=list,
        description="본문에서 기업 정보를 확인한 입력 URL 목록",
    )
    company_info_status: Literal["verified", "unknown", "mismatch"] = Field(
        default="unknown",
        description="외부 자료가 일관되게 확인되면 verified, 자료가 부족하면 unknown, 사이트 간 수치나 공고 내용이 서로 다르면 mismatch",
    )
    data_discrepancy_note: str = Field(
        default="",
        description="자료가 없거나 사이트 간 연봉·인원·복지 정보가 서로 다른 경우 그 차이를 명확히 설명하는 안내 문구",
    )

    # 4. 조건 일치도 기반 보완 전략
    ai_strategy: str = Field(
        description="공고 요구 조건 대비 지원자 이력서의 부족한 경험·역량을 보완하는 구체적 전략 (확정적 합격 확률 표현 금지)"
    )


class JobUrlParseResponse(BaseModel):
    job: JobResponse
    analysis: ParsedJobAnalysis
    source_checked_at: str
    company_info_checked_at: str


@router.post(
    "/parse-url",
    response_model=JobUrlParseResponse,
    status_code=status.HTTP_201_CREATED,
    summary="채용 공고 URL AI 분석 및 등록",
)
def parse_and_create_job(
    payload: JobUrlParseRequest,
    request: Request,
    user: dict[str, str] | None = Depends(get_optional_user),
) -> JobUrlParseResponse:
    api_key = get_openai_api_key()
    posting_source_text = payload.posting_text.strip()
    posting_html = ""
    if not posting_source_text:
        try:
            posting_html, _ = asyncio.run(_fetch_job_page_with_fallback(str(payload.url)))
            _, _, posting_source_text = _extract_job_page_fields(posting_html)
        except HTTPException:
            raise
        except httpx.HTTPError as exc:
            raise HTTPException(
                status_code=422,
                detail="공고 페이지를 직접 읽을 수 없습니다. 공개된 공고 URL인지 확인하거나 공고 내용을 붙여 넣어 주세요.",
            ) from exc
        if len(posting_source_text) < 100:
            raise HTTPException(
                status_code=422,
                detail="공고 페이지에서 본문을 충분히 읽지 못했습니다. 공개된 HTML 공고 URL인지 확인하거나 공고 내용을 붙여 넣어 주세요.",
            )

    compact_posting = _compact_job_posting_for_ai(posting_source_text)
    posting_context = f"\n[채용 공고 원문]\n{compact_posting}"
    posting = (
        _posting_from_jsonld(_find_jobposting_jsonld(posting_html))
        if posting_html
        else None
    )
    if posting is None:
        posting = _cached_job_posting(compact_posting)

    try:
        if posting is None:
            if not api_key:
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="이 공고는 자동 구조화가 없어 분석에 OPENAI_API_KEY가 필요합니다. backend/.env를 확인해 주세요.",
                )
            client = OpenAI(api_key=api_key, timeout=45.0, max_retries=1)
            response = client.responses.parse(
                model="gpt-6-luna",
                reasoning={"effort": "none"},
                max_output_tokens=1800,
                input=(
                    "공고 본문을 끝까지 확인하고 회사명, 직무, 근무지, 경력, 필수·우대요건, 기술, 업무, 공고에 적힌 처우를 추출하세요. "
                    "근무지는 시/군/구 단위까지만 기재하고 도로명, 번지, 건물명, 층·호수, 우편번호 등 상세 주소는 제외하세요. "
                    "required_skills에는 '자격요건'과 주요 업무를 포함한 공고 전체에서 명시된 필수 프로그래밍 언어, 기술, 프레임워크, 도구를 분류하세요. "
                    "경력·학력·자격증·근무 가능 여부 같은 비기술 조건은 required_qualifications에 넣고 기술 역량을 이곳에 중복하지 마세요. "
                    "preferred_qualifications에는 '우대사항'이나 '이런 분이면 더 좋아요'에 명시된 기술과 경험을 분류하세요. "
                    "공고의 우대사항에 항목이 없으면 preferred_qualifications는 빈 배열로 두세요. "
                    "본문에 해당 항목이 명시되어 있다면 해당 배열을 비우지 말고, 원문에 없는 항목은 만들어내지 마세요. "
                    "원문에 없는 기업 정보는 추측하지 말고 자료 없음으로 두세요. "
                    "확인 플래그는 제목·주요 업무에서 모집 분야가 명확하면 job_field_confirmed=true, "
                    "시/군/구 근무지가 확인되면 location_confirmed=true, 경력 조건이 명확하면 "
                    "required_experience_confirmed=true, 필수 자격증이 명시되면 "
                    "required_certifications_confirmed=true로 설정하세요. 확인할 근거가 없으면 false로 두세요.\n"
                    + posting_context
                ),
                text_format=ParsedJobPosting,
            )
            posting = response.output_parsed
            if posting is None:
                raise ValueError("OpenAI returned no structured job analysis")
            _cache_job_posting(compact_posting, posting)
        required = [skill.strip() for skill in posting.required_skills if skill.strip()]
        candidate_skills = [skill.strip() for skill in payload.resume_skills if skill.strip()]
        normalized_candidates = {skill.casefold() for skill in candidate_skills}
        missing_skills = [skill for skill in required if skill.casefold() not in normalized_candidates]
        if candidate_skills and missing_skills:
            strategy = "공고의 필수 기술 중 이력서 기술 목록에서 확인되지 않은 항목: " + ", ".join(missing_skills[:8]) + ". 실제 경험이 있다면 해당 프로젝트와 본인의 역할·결과를 이력서에 구체적으로 연결해 주세요."
        elif candidate_skills and required:
            strategy = "등록된 이력서 기술 목록과 공고 필수 기술은 일치합니다. 관련 기술을 사용한 프로젝트와 본인의 기여·성과 근거를 함께 제시해 주세요."
        elif required:
            strategy = "공고의 필수 기술(" + ", ".join(required[:8]) + ")을 실제로 사용한 경험이 있는지 확인하고, 프로젝트의 역할과 결과를 근거와 함께 정리해 보세요."
        else:
            strategy = "공고에 구체적인 필수 기술이 적혀 있지 않습니다. 주요 업무와 자격요건을 기준으로 관련 경험과 본인의 기여를 연결해 정리해 보세요."
        parsed = ParsedJobAnalysis(
            **posting.model_dump(),
            company_info_sources=[str(payload.url)] if any(
                value and value != "자료 없음"
                for value in (
                    posting.company_profile,
                    posting.salary_and_bonus,
                    posting.external_benefits,
                    posting.financials,
                    posting.employee_growth_and_tenure,
                    posting.work_life_balance,
                    posting.hiring_frequency,
                ) or posting.recent_news
            ) else [],
            company_info_status="unknown",
            data_discrepancy_note="",
            ai_strategy=strategy,
        )
    except Exception as exc:
        if isinstance(exc, HTTPException):
            raise
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"AI 공고 분석 중 오류가 발생했습니다: {exc}",
        ) from exc


    parsed.company = _clean_text(parsed.company, 150) or "기업명 미확인"
    parsed.title = _clean_text(parsed.title, 150) or "직무명 미확인"
    parsed.job_field = _clean_text(parsed.job_field, 150) or "공고 미기재"
    parsed.location = _generalize_location(_clean_text(parsed.location, 150)) or "공고 미기재"
    if parsed.location == "공고 미기재":
        parsed.location_confirmed = False
    parsed.required_experience = _clean_text(parsed.required_experience, 150) or "공고 미기재"
    parsed.company_profile = _clean_text(parsed.company_profile, 300) or "자료 없음"
    parsed.required_certifications = [_clean_text(c, 100) for c in parsed.required_certifications if c.strip()]
    parsed.description = _clean_text(parsed.description, 5000)
    parsed.official_benefits = _clean_text(parsed.official_benefits, 1000)
    parsed.salary_and_bonus = _clean_text(parsed.salary_and_bonus, 500) or "자료 없음"
    parsed.external_benefits = _clean_text(parsed.external_benefits, 500) or "자료 없음"
    parsed.financials = _clean_text(parsed.financials, 500) or "자료 없음"
    parsed.employee_growth_and_tenure = _clean_text(parsed.employee_growth_and_tenure, 500) or "자료 없음"
    parsed.work_life_balance = _clean_text(parsed.work_life_balance, 500) or "자료 없음"
    parsed.hiring_frequency = _clean_text(parsed.hiring_frequency, 500) or "자료 없음"
    parsed.recent_news = [_clean_text(n, 300) for n in parsed.recent_news if n.strip()]
    parsed.data_discrepancy_note = _clean_text(parsed.data_discrepancy_note, 1000)
    parsed.ai_strategy = _clean_text(parsed.ai_strategy, 3000)


    sources_text = ", ".join(
        urlparse(source).hostname.removeprefix("www.")
        for source in parsed.company_info_sources
        if urlparse(source).hostname
    ) or "출처 미확인"
    company_info_summary = _clean_text(
        f"[출처: {sources_text}] "
        f"[기업 소개] {parsed.company_profile} / "
        f"[연봉/성과급] {parsed.salary_and_bonus} / "
        f"[외부 복지] {parsed.external_benefits} / "
        f"[재무] {parsed.financials} / "
        f"[인원/근속] {parsed.employee_growth_and_tenure} / "
        f"[워라밸] {parsed.work_life_balance} / "
        f"[채용빈도] {parsed.hiring_frequency}"
        + (f" / [안내] {parsed.data_discrepancy_note}" if parsed.data_discrepancy_note else ""),
        5000,
    )

    now = datetime.now(timezone.utc)
    checked_date_str = now.astimezone().strftime("%Y.%m.%d")

    job_create = JobCreate(
        company=parsed.company,
        title=parsed.title,
        description=parsed.description,
        content=f"[공고 원문 요약]\n{parsed.description}\n[공고 내 복지] {parsed.official_benefits}\n\n[URL에서 확인한 기업 정보]\n{company_info_summary}"[:20000],
        required_skills=[_clean_text(s, 100) for s in parsed.required_skills if s.strip()],
        required_qualifications=[_clean_text(q, 200) for q in parsed.required_qualifications if q.strip()],
        preferred_qualifications=[_clean_text(p, 200) for p in parsed.preferred_qualifications if p.strip()],
        source_url=payload.url,
        source_checked_at=now,
        company_info=company_info_summary,
        company_info_checked_at=now,
        company_info_status=parsed.company_info_status,
    )

    job = JobResponse(id=str(uuid4()), **job_create.model_dump())
    if user:
        database.insert_job(job.model_dump(mode="json"), user["id"])
    else:
        guest_store.insert("jobs", request.state.guest_id, job.model_dump(mode="json"))

    return JobUrlParseResponse(
        job=job,
        analysis=parsed,
        source_checked_at=checked_date_str,
        company_info_checked_at=checked_date_str,
    )


@router.post(
    "/extract-url",
    response_model=JobUrlExtractResponse,
    summary="공고 URL에서 본문 추출",
)
async def extract_job_from_url(payload: JobUrlExtractRequest) -> JobUrlExtractResponse:
    html, final_url = await _fetch_job_page_with_fallback(str(payload.url))
    company, title, description = _extract_job_page_fields(html)
    notice = (
        "공고 본문은 가져왔지만 모집 직무명을 자동으로 확인하지 못했습니다. 직무명을 직접 입력해 주세요."
        if not title
        else "공개된 공고에서 회사명·모집 직무·본문을 가져왔습니다. 입력된 정보를 확인해 주세요."
    )
    return JobUrlExtractResponse(
        company=company,
        title=title,
        description=description,
        source_url=final_url,
        notice=notice,
    )


@router.post(
    "/parse-attachment",
    response_model=JobAttachmentPreview,
    summary="공고 파일에서 입력 정보 자동 추출",
)
async def parse_job_attachment(file: UploadFile = File(...)) -> JobAttachmentPreview:
    text = await _read_job_attachment(file)
    company, title = _suggest_job_fields(text)
    source_url = next(iter(re.findall(r"https?://[^\s<>]+", text)), "").rstrip(").,;]")
    missing = [name for name, value in (("회사명", company), ("직무명", title)) if not value]
    notice = "공고 본문을 입력란에 채웠습니다. 내용을 확인한 뒤 저장해 주세요."
    if missing:
        notice = f"공고 본문을 입력란에 채웠습니다. {', '.join(missing)}은 자동 확인하지 못해 직접 입력해 주세요."
    return JobAttachmentPreview(
        company=company,
        title=title,
        description=text[:5_000],
        source_url=source_url,
        filename=file.filename or "첨부 공고",
        notice=notice,
    )


@router.post(
    "/attach",
    response_model=JobResponse,
    status_code=status.HTTP_201_CREATED,
    summary="공고 파일 또는 입력 내용 저장",
)
async def attach_job(
    request: Request,
    company: str = Form(min_length=1, max_length=150),
    title: str = Form(min_length=1, max_length=150),
    description: str = Form(default="", max_length=5_000),
    source_url: str = Form(default="", max_length=2_000),
    file: UploadFile | None = File(default=None),
    user: dict[str, str] | None = Depends(get_optional_user),
) -> JobResponse:
    attached_text = await _read_job_attachment(file) if file else ""
    combined_description = "\n\n".join(part.strip() for part in (description, attached_text) if part.strip())
    if not combined_description:
        raise HTTPException(status_code=422, detail="공고 URL 설명 또는 공고 파일을 첨부해 주세요.")
    if source_url:
        try:
            source_url = str(HttpUrl(source_url))
        except Exception as exc:
            raise HTTPException(status_code=422, detail="공고 URL 형식을 확인해 주세요.") from exc
    payload = JobCreate(
        company=company.strip(),
        title=title.strip(),
        description=combined_description[:5_000],
        content=combined_description[:20_000],
        source_url=source_url or None,
    )
    job = JobResponse(id=str(uuid4()), **payload.model_dump())
    if user:
        database.insert_job(job.model_dump(mode="json"), user["id"])
    else:
        guest_store.insert("jobs", request.state.guest_id, job.model_dump(mode="json"))
    return job


@router.post(
    "",
    response_model=JobResponse,
    status_code=status.HTTP_201_CREATED,
    summary="채용 공고 등록",
    description="채용 공고를 등록하고 생성된 공고 ID와 정리된 입력 데이터를 반환합니다.",
)
def create_job(
    payload: JobCreate,
    request: Request,
    user: dict[str, str] | None = Depends(get_optional_user),
) -> JobResponse:
    job = JobResponse(id=str(uuid4()), **payload.model_dump())
    if user:
        database.insert_job(job.model_dump(mode="json"), user["id"])
    else:
        guest_store.insert("jobs", request.state.guest_id, job.model_dump(mode="json"))
    return job


@router.get("", response_model=list[JobResponse], summary="채용 공고 목록 조회")
def list_jobs(
    user: dict[str, str] | None = Depends(get_optional_user),
) -> list[JobResponse]:
    # Guests may create short-lived records for one analysis/interview, but
    # the saved-posting list belongs to authenticated accounts only.
    records = database.list_jobs(user["id"]) if user else []
    return [_job_response(record) for record in records]


@router.get("/{job_id}", response_model=JobResponse, summary="채용 공고 단건 조회")
def get_job(
    job_id: str,
    request: Request,
    user: dict[str, str] | None = Depends(get_optional_user),
) -> JobResponse:
    record = (
        database.get_job(job_id, user["id"])
        if user
        else guest_store.get("jobs", request.state.guest_id, job_id)
    )
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="채용 공고를 찾을 수 없습니다.",
        )
    return _job_response(record)


@router.delete("/{job_id}", status_code=status.HTTP_204_NO_CONTENT, summary="채용 공고 삭제")
def delete_job(
    job_id: str,
    request: Request,
    user: dict[str, str] | None = Depends(get_optional_user),
) -> Response:
    deleted = (
        database.delete_job(job_id, user["id"])
        if user
        else guest_store.delete("jobs", request.state.guest_id, job_id)
    )
    if not deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="채용 공고를 찾을 수 없습니다.")
    return Response(status_code=status.HTTP_204_NO_CONTENT)
