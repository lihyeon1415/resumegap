import base64
import io
import re
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path
from uuid import uuid4

from dotenv import load_dotenv
from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, Response, UploadFile, status
from fastapi.responses import FileResponse
from openai import OpenAI
from pydantic import BaseModel, Field
from pypdf import PdfReader

from app import database, guest_store
from app.auth import get_optional_user
from app.config import get_openai_api_key
from app.schemas import ResumeCreate, ResumeResponse, ResumeUpdate

load_dotenv()

router = APIRouter(prefix="/resumes", tags=["resumes"])

UPLOAD_DIR = Path(__file__).resolve().parents[2] / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
MAX_RESUME_FILE_BYTES = 10 * 1024 * 1024


class PdfTextAnchor(BaseModel):
    page: int
    x_pct: float
    y_pct: float
    text: str


def _resume_response(record: dict) -> ResumeResponse:
    fields = ResumeResponse.model_fields
    return ResumeResponse.model_validate({key: record[key] for key in fields if key in record})


class ExtractedEducation(BaseModel):
    school: str = ""
    major: str = ""
    period: str = ""
    status: str = "졸업"


class ExtractedCareer(BaseModel):
    company: str = ""
    role: str = ""
    period: str = ""
    duties: str = ""


class ExtractedActivity(BaseModel):
    period: str = ""
    title: str = ""
    content: str = ""
    org: str = ""


class ExtractedCertificate(BaseModel):
    name: str = ""
    date: str = ""
    number: str = ""
    issuer: str = ""


class ResumeExtractResponse(BaseModel):
    extracted_text: str = Field(default="")
    pdf_file_id: str = Field(default="")
    pdf_anchors: list[PdfTextAnchor] = Field(default_factory=list)
    name: str = Field(default="")
    birth: str = Field(default="")
    phone: str = Field(default="")
    email: str = Field(default="")
    address: str = Field(default="")
    target_role: str = Field(default="")
    photo: str = Field(default="")
    educations: list[ExtractedEducation] = Field(default_factory=list)
    careers: list[ExtractedCareer] = Field(default_factory=list)
    activities: list[ExtractedActivity] = Field(default_factory=list)
    certificates: list[ExtractedCertificate] = Field(default_factory=list)
    summary: str = Field(default="")
    skills: list[str] = Field(default_factory=list)
    strengths: list[str] = Field(default_factory=list)
    weaknesses: list[str] = Field(default_factory=list)


class ResumeTitleRequest(BaseModel):
    name: str = Field(default="지원자", max_length=100)
    company: str = Field(default="", max_length=150)
    headline: str = Field(default="", max_length=200)
    summary: str = Field(default="", max_length=2_000)
    position: str = Field(default="", max_length=150)
    skills: list[str] = Field(default_factory=list, max_length=50)
    experiences: list[str] = Field(default_factory=list, max_length=30)


class ResumeTitleResponse(BaseModel):
    suggestions: list[str]
    recommended_filename: str = ""


class ResumeDiagnosisRequest(BaseModel):
    name: str = Field(default="지원자", max_length=100)
    headline: str = Field(default="", max_length=200)
    summary: str = Field(default="", max_length=2_000)
    content: str = Field(default="", max_length=20_000)
    skills: list[str] = Field(default_factory=list, max_length=50)
    sections: dict = Field(default_factory=dict)


class ResumeImprovement(BaseModel):
    title: str
    desc: str
    patchText: str = ""
    actionType: str = "summary_patch"


class ResumeDiagnosisResponse(BaseModel):
    score: int
    strengths: list[str]
    improvements: list[ResumeImprovement]
@router.post("/suggest-title", response_model=ResumeTitleResponse, summary="이력서 타이틀 & 파일명 추천")
def suggest_resume_titles(payload: ResumeTitleRequest) -> ResumeTitleResponse:
    position = payload.position.strip() or payload.headline.strip() or "지원 직무"
    candidate = payload.name.strip() or "지원자"
    company = payload.company.strip() or "지원기업"
    skills = [s.strip() for s in payload.skills if s.strip()]

    tech_pair = " · ".join(skills[:2]) if len(skills) >= 2 else (skills[0] if skills else f"{position} 핵심 툴")
    main_skill = skills[0] if skills else position
    exp_snippet = next((e.strip() for e in payload.experiences if e.strip()), f"{position} 프로젝트")

    suggestions = [
        f"{tech_pair} 기반 {exp_snippet} 구현, 업무 효율 00% 개선",
        f"{main_skill} 역량과 데이터 기반 문제 해결 능력을 갖춘 {candidate}입니다.",
        f"{position} 실무 역량과 협업 실행력으로 성과를 만드는 {candidate}",
    ]
    recommended_filename = f"{company}_{position}_입사지원서_{candidate}.pdf".replace(" ", "_")
    return ResumeTitleResponse(
        suggestions=list(dict.fromkeys(suggestions))[:3],
        recommended_filename=recommended_filename,
    )


@router.post("/diagnose", response_model=ResumeDiagnosisResponse, summary="이력서 정밀 교정 진단")
def diagnose_resume(payload: ResumeDiagnosisRequest) -> ResumeDiagnosisResponse:
    sections = payload.sections or {}
    education = [item for item in sections.get("education", []) if (item.get("school") or "").strip()]
    experience = [item for item in sections.get("experience", []) if (item.get("company") or "").strip()]
    projects = [item for item in sections.get("projects", []) if (item.get("name") or "").strip()]
    certs = [item for item in sections.get("certifications", []) if (item.get("name") or "").strip()]
    skills = [skill.strip() for skill in payload.skills if skill.strip()]

    content = payload.content or ""
    has_birth = "[생년월일]" in content
    has_address = "[주소]" in content
    has_role = "[희망직무]" in content
    profile_pts = (
        (5 if payload.name.strip() and payload.name.strip() != "지원자" else 0)
        + (4 if has_birth else 0)
        + (3 if has_address else 0)
        + (3 if has_role else 0)
    )

    full_text = " ".join((payload.headline, payload.summary, content, *skills)).strip()
    metric_source = " ".join(
        [payload.summary, *(c.get("description") or "" for c in experience), *(p.get("description") or "" for p in projects)]
    )
    has_metrics = bool(re.search(r"\d+\s*(?:%|건|명|개|시간|일|배|원|만|억)", metric_source))
    has_rrn = bool(re.search(r"\d{6}\s*-\s*[1-4]\d{6}", full_text))
    has_typo = bool(re.search(r"(?:고등학(?!교)|대학(?!교|원)|산업기(?!사))", full_text))

    all_dates = []
    for item in [*education, *experience, *certs]:
        for k in ("start_date", "end_date", "issued_at", "period", "date"):
            val = str(item.get(k) or "").strip()
            if val:
                all_dates.append(val)
    formats_found = set()
    for d in all_dates:
        if re.search(r"\d{4}\.\d{2}", d):
            formats_found.add("YYYY.MM")
        if re.search(r"\d{2}년\s*\d{1,2}월", d):
            formats_found.add("YY년MM월")
        if re.search(r"(?<!\d)\d{2}\.\d{2}(?!\.\d{2})", d):
            formats_found.add("YY.MM")
        if re.search(r"\d{2}\.\d{2}\.\d{2}", d):
            formats_found.add("YY.MM.DD")
    date_inconsistent = len(formats_found) >= 2

    vague_title = any(w in payload.headline for w in ("항상 배우는", "성실함과 책임감", "열심히", "최선을 다하는"))
    default_title = payload.headline.strip() in ("", "표준 이력서", "직무 역량과 성과 중심의 표준 이력서")

    score = (
        10
        + profile_pts
        + (10 if payload.headline.strip() and not default_title and not vague_title else 3)
        + (10 if len(payload.summary.strip()) >= 35 and "추출했습니다" not in payload.summary else 2)
        + (15 if education else 0)
        + (15 if (experience or projects) else 0)
        + (10 if certs else 0)
        + min(10, len(skills) * 2)
        + (5 if has_metrics else 0)
        - (15 if has_rrn else 0)
        - (10 if has_typo else 0)
        - (8 if date_inconsistent else 0)
    )
    score = max(15, min(100, score))

    strengths = []
    if education:
        strengths.append(f"학력사항 {len(education)}건이 기재되어 있습니다.")
    if experience or projects:
        strengths.append(f"경력 및 대외활동 {len(experience) + len(projects)}건이 정리되어 있습니다.")
    if certs:
        strengths.append(f"자격증 {len(certs)}건이 직무 역량 근거로 등록되었습니다.")
    if skills:
        strengths.append(f"프로그램 활용 능력 {len(skills)}개가 명시되어 있습니다.")
    if has_metrics:
        strengths.append("정량적 수치 근거가 포함되어 설득력이 높습니다.")
    if not strengths:
        strengths.append("기본 인적사항 틀이 준비되었습니다. 아래 보완 항목을 클릭해 빈 항목을 채워보세요.")

    improvements: list[ResumeImprovement] = []
    if has_rrn:
        improvements.append(
            ResumeImprovement(
                title="[개인정보 삭제] 주민등록번호 제거",
                desc="주민등록번호 뒷자리를 삭제하고 생년월일(YYYY.MM.DD)만 남깁니다.",
                patchText="",
                actionType="remove_rrn",
            )
        )
    if has_typo:
        improvements.append(
            ResumeImprovement(
                title="[오탈자 교정] 학교명·자격명 오탈자 자동 수정",
                desc="'고등학' 등 누락된 글자를 '고등학교' 정식 명칭으로 교정합니다.",
                patchText="",
                actionType="fix_typos",
            )
        )
    if date_inconsistent:
        improvements.append(
            ResumeImprovement(
                title="[날짜 통일] 모든 기간 표기를 'YYYY.MM' 형식으로 통일",
                desc="학력·경력·자격증의 날짜 표기를 YYYY.MM 표준 형식으로 일괄 변환합니다.",
                patchText="",
                actionType="normalize_dates",
            )
        )
    if not has_role or not has_birth or not has_address:
        improvements.append(
            ResumeImprovement(
                title="[인적사항 보완] 누락된 지원 직무·생년월일·주소 입력칸 채우기",
                desc="비어 있는 지원 직무와 인적사항 기본 형식을 입력란에 세팅합니다.",
                patchText="서비스 기획 / 백엔드 개발",
                actionType="fill_profile",
            )
        )
    if not education:
        improvements.append(
            ResumeImprovement(
                title="[학력사항 추가] 최종 학력 기본 양식 삽입",
                desc="최종 학력(학교명·전공·재학기간·졸업구분) 입력 템플릿을 추가합니다.",
                patchText="",
                actionType="add_education",
            )
        )
    if not experience and not projects:
        improvements.append(
            ResumeImprovement(
                title="[경력/활동 추가] 인턴·프로젝트 경험 양식 삽입",
                desc="신입/경력 직무 역량을 보여줄 프로젝트·경력 템플릿을 추가합니다.",
                patchText="",
                actionType="add_career",
            )
        )
    if not certs:
        improvements.append(
            ResumeImprovement(
                title="[자격증 추가] 직무 관련 자격증 입력칸 활성화",
                desc="자격증명·취득일·자격증 번호·발행기관 입력란을 준비합니다.",
                patchText="",
                actionType="add_cert",
            )
        )
    if not has_metrics or "추출했습니다" in payload.summary:
        skill_hint = ", ".join(skills[:3]) if skills else "핵심 실무 툴"
        improvements.append(
            ResumeImprovement(
                title="[핵심요약 고도화] 보유 기술 + 정량적 성과 문구로 교체",
                desc=f"'{skill_hint}' 역량과 구체적인 수치 성과(00% 개선)가 드러나는 핵심 요약으로 바꿉니다.",
                patchText=f"{skill_hint} 역량을 바탕으로 핵심 프로젝트를 수행하여 업무 처리 효율을 20% 개선했습니다.",
                actionType="replace_summary",
            )
        )

    return ResumeDiagnosisResponse(score=score, strengths=strengths, improvements=improvements[:6])
def _extract_pdf_text_and_anchors(file_bytes: bytes) -> tuple[str, list[PdfTextAnchor]]:
    reader = PdfReader(io.BytesIO(file_bytes))
    pages_text: list[str] = []
    anchors: list[PdfTextAnchor] = []

    for page_idx, page in enumerate(reader.pages, start=1):
        width = float(page.mediabox.width) or 595.0
        height = float(page.mediabox.height) or 842.0
        page_lines: list[str] = []

        def visitor(text: str, cm, tm, font_dict, font_size):
            cleaned = " ".join(text.split()).strip()
            if not cleaned:
                return
            page_lines.append(cleaned)
            x = float(tm[4])
            y = float(tm[5])
            x_pct = round(max(4.0, min(92.0, (x / width) * 100.0)), 1)
            y_pct = round(max(4.0, min(95.0, ((height - y) / height) * 100.0)), 1)
            if len(cleaned) >= 2 and len(anchors) < 250:
                anchors.append(PdfTextAnchor(page=page_idx, x_pct=x_pct, y_pct=y_pct, text=cleaned[:120]))

        page.extract_text(visitor_text=visitor)
        pages_text.append("\n".join(page_lines))

    return "\n\n".join(pages_text).strip(), anchors


def _get_image_dimensions(raw: bytes) -> tuple[int, int]:
    if raw.startswith(b"\x89PNG\r\n\x1a\n") and len(raw) >= 24:
        return int.from_bytes(raw[16:20], "big"), int.from_bytes(raw[20:24], "big")
    if raw.startswith(b"\xff\xd8"):
        idx = 2
        while idx + 9 < len(raw):
            if raw[idx] != 0xFF:
                idx += 1
                continue
            marker = raw[idx + 1]
            if marker in (0xC0, 0xC1, 0xC2):
                return int.from_bytes(raw[idx + 7 : idx + 9], "big"), int.from_bytes(raw[idx + 5 : idx + 7], "big")
            if marker in (0xD8, 0xD9):
                idx += 2
            else:
                seg_len = int.from_bytes(raw[idx + 2 : idx + 4], "big")
                idx += 2 + max(2, seg_len)
    return 0, 0


def _extract_portrait_photo(zf: zipfile.ZipFile) -> str:
    img_exts = {".png", ".jpg", ".jpeg", ".webp"}
    candidates = [
        name for name in zf.namelist()
        if any(name.lower().endswith(ext) for ext in img_exts)
        and ("media/" in name.lower() or "bindata/" in name.lower())
    ]
    if not candidates:
        return ""

    best_name = ""
    best_score = -999
    for name in sorted(candidates):
        raw = zf.read(name)
        if len(raw) > 3_500_000 or len(raw) < 1500:
            continue
        w, h = _get_image_dimensions(raw)
        score = 0
        if h > 0 and w > 0:
            ratio = h / w
            if 1.05 <= ratio <= 1.65:
                score += 50
            elif h >= w:
                score += 20
            else:
                score -= 30
        if name.lower().endswith((".jpg", ".jpeg")):
            score += 15
        if score > best_score:
            best_score = score
            best_name = name

    if not best_name:
        best_name = candidates[-1]

    raw_img = zf.read(best_name)
    ext = Path(best_name).suffix.lower().lstrip(".")
    mime = "image/jpeg" if ext in {"jpg", "jpeg"} else f"image/{ext}"
    return f"data:{mime};base64,{base64.b64encode(raw_img).decode('ascii')}"


def _extract_xlsx_rows(zf: zipfile.ZipFile) -> list[list[str]]:
    shared_strings = []
    if "xl/sharedStrings.xml" in zf.namelist():
        root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
        for si in root.iter():
            if si.tag.endswith("}si"):
                text_parts = [t.text for t in si.iter() if t.tag.endswith("}t") and t.text]
                shared_strings.append(" ".join("".join(text_parts).split()))

    rows_data: list[list[str]] = []
    for name in sorted(zf.namelist()):
        if name.startswith("xl/worksheets/sheet") and name.endswith(".xml"):
            sheet_root = ET.fromstring(zf.read(name))
            for row in sheet_root.iter():
                if row.tag.endswith("}row"):
                    row_vals = []
                    for cell in row:
                        c_type = cell.attrib.get("t")
                        v_node = next((c for c in cell if c.tag.endswith("}v")), None)
                        is_node = next((c for c in cell if c.tag.endswith("}is")), None)
                        val = ""
                        if v_node is not None and v_node.text:
                            if c_type == "s" and v_node.text.isdigit():
                                idx = int(v_node.text)
                                if idx < len(shared_strings):
                                    val = shared_strings[idx]
                            else:
                                val = v_node.text.strip()
                        elif is_node is not None:
                            val = "".join(t.text for t in is_node.iter() if t.tag.endswith("}t") and t.text).strip()
                        val = " ".join(val.split())
                        if val:
                            row_vals.append(val)
                    if row_vals:
                        rows_data.append(row_vals)
    return rows_data


def _extract_office_and_hwp(filename: str, file_bytes: bytes) -> tuple[str, str, list[list[str]]]:
    ext = Path(filename).suffix.lower()

    if ext == ".xls":
        try:
            import xlrd
        except ImportError as exc:
            raise RuntimeError("구형 Excel(.xls) 파일을 읽는 모듈이 없습니다. 백엔드 requirements.txt를 설치해 주세요.") from exc
        workbook = xlrd.open_workbook(file_contents=file_bytes, on_demand=True)
        rows = []
        for sheet in workbook.sheets():
            for row_index in range(sheet.nrows):
                values = [str(value).strip() for value in sheet.row_values(row_index) if str(value).strip()]
                if values:
                    rows.append(values)
        workbook.release_resources()
        return "\n".join(" | ".join(row) for row in rows), "", rows

    if ext == ".xlsx":
        with zipfile.ZipFile(io.BytesIO(file_bytes)) as zf:
            photo_url = _extract_portrait_photo(zf)
            rows = _extract_xlsx_rows(zf)
            return "\n".join(" | ".join(r) for r in rows), photo_url, rows

    if ext == ".docx":
        with zipfile.ZipFile(io.BytesIO(file_bytes)) as zf:
            photo_url = _extract_portrait_photo(zf)
            root = ET.fromstring(zf.read("word/document.xml"))
            paragraphs = []
            for p in root.iter():
                if p.tag.endswith("}p"):
                    line = "".join(t.text for t in p.iter() if t.tag.endswith("}t") and t.text)
                    if line.strip():
                        paragraphs.append(line.strip())
            return "\n".join(paragraphs).strip(), photo_url, []

    if ext == ".hwpx":
        paragraphs = []
        with zipfile.ZipFile(io.BytesIO(file_bytes)) as zf:
            photo_url = _extract_portrait_photo(zf)
            for name in sorted(zf.namelist()):
                if name.startswith("Contents/section") and name.endswith(".xml"):
                    root = ET.fromstring(zf.read(name))
                    for p in root.iter():
                        if p.tag.endswith("}p"):
                            line = "".join(t.text for t in p.iter() if t.tag.endswith("}t") and t.text)
                            if line.strip():
                                paragraphs.append(line.strip())
        return "\n".join(paragraphs).strip(), photo_url, []

    if ext == ".hwp":
        try:
            import olefile
            with olefile.OleFileIO(io.BytesIO(file_bytes)) as ole:
                if ole.exists("PrvText"):
                    return ole.openstream("PrvText").read().decode("utf-16le", errors="ignore").strip(), "", []
        except Exception:
            pass
        decoded = file_bytes.decode("utf-16le", errors="ignore")
        lines = ["".join(ch for ch in line if ch.isprintable()).strip() for line in decoded.splitlines()]
        meaningful = [l for l in lines if len(l) >= 2 and any("가" <= c <= "힣" for c in l)]
        return "\n".join(meaningful[:300]).strip(), "", []

    raise ValueError("지원하지 않는 파일 형식입니다.")
def _parse_structured_fields(raw_text: str, filename: str = "", rows: list[list[str]] | None = None) -> dict:
    lines = [line.strip() for line in raw_text.splitlines() if line.strip()]
    joined = "\n".join(lines)
    rows = rows or []

    email_m = re.search(r"[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}", joined)
    phone_m = re.search(r"01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}", joined)
    birth_m = re.search(r"(?:19|20)\d{2}[-./년]\s*\d{1,2}[-./월]\s*\d{1,2}일?", joined)

    invalid_names = {
        "한글", "영문", "한자", "성명", "이름", "이력서", "자사양식", "자기소개서",
        "지원서", "남자", "여자", "신입", "경력", "구분", "지원분야", "주소", "연락처",
        "학력", "교육", "자격증", "보유기술", "프로젝트",
    }
    name = ""
    target_role = ""
    address = ""

    for r in rows:
        for i, cell in enumerate(r):
            c_clean = cell.replace(" ", "")
            if any(k in c_clean for k in ("지원자성명", "성명", "한글")) and i + 1 < len(r):
                cand = r[i + 1].strip()
                if re.fullmatch(r"[가-힣]{2,4}", cand) and cand not in invalid_names:
                    name = cand
            if "지원분야" in c_clean and i + 1 < len(r):
                cand_role = r[i + 1].strip()
                if cand_role and len(cand_role) <= 25:
                    target_role = cand_role
            if any(k in c_clean for k in ("주소", "현거주지")) and i + 1 < len(r):
                cand_addr = r[i + 1].strip()
                if len(cand_addr) >= 5:
                    address = cand_addr

    if not name:
        for line in lines[:8]:
            m = re.match(r"^([가-힣]{2,4})(?:\s|\||$)", line)
            if m and m.group(1) not in invalid_names:
                name = m.group(1)
                break

    if not name and filename:
        for tok in re.findall(r"[가-힣]{2,4}", Path(filename).stem):
            if tok not in invalid_names:
                name = tok
                break

    if not address:
        addr_m = re.search(
            r"((?:서울|경기|인천|부산|대구|광주|대전|울산|세종|강원|충북|충남|전북|전남|경북|경남|제주)[시도특별광역자치\s]+[가-힣0-9\s()-]{4,45})",
            joined,
        )
        if addr_m:
            address = re.sub(r"\(현거주지\).*", "", addr_m.group(1)).strip()

    educations = []
    careers = []
    activities = []
    certificates = []

    section_mode = ""
    for r in rows:
        row_join = " ".join(r)
        if "학교명" in row_join and "전공" in row_join:
            section_mode = "edu"
            continue
        if "회사명" in row_join and ("근무기간" in row_join or "담당업무" in row_join):
            section_mode = "career"
            continue
        if "자격종목" in row_join or "관련자격증" in row_join:
            section_mode = "cert"
            continue
        if any(k in row_join for k in ("활동 사항", "주요경력사항", "자격증 및 특기사항", "자기소개서")):
            if "주요경력" in row_join:
                section_mode = "career"
            elif "자격증" in row_join:
                section_mode = "cert"
            elif "활동" in row_join:
                section_mode = "activity"
            continue

        filtered = [c for c in r if c not in {"학력사항", "주요", "경력사항", "자격증", "및", "특기사항", "관련자격증"}]
        if not filtered:
            continue

        if section_mode == "edu" and len(filtered) >= 2:
            school = filtered[0]
            if any(k in school for k in ("학교", "대학", "고등")):
                major = filtered[1] if len(filtered) > 1 and not re.match(r"20\d{2}", filtered[1]) else ""
                dates = [c for c in filtered if re.search(r"(?:19|20)\d{2}[./-]\d{1,2}", c)]
                period = " ~ ".join(dates[:2]) if dates else ""
                status = "졸업예정" if "☑예정" in row_join else ("재학" if "☑재학" in row_join else "졸업")
                educations.append({"school": school, "major": major, "period": period, "status": status})

        elif section_mode == "career" and len(filtered) >= 2:
            if "년 월" in row_join and len(re.sub(r"[년월~\s]", "", row_join)) == 0:
                continue
            company = filtered[0]
            if company and company not in {"년 월~", "년 월"}:
                period = next((c for c in filtered if re.search(r"20\d{2}", c)), "")
                role = filtered[2] if len(filtered) > 2 else "사원"
                duties = filtered[3] if len(filtered) > 3 else (filtered[-1] if len(filtered) > 1 else "")
                careers.append({"company": company, "role": role, "period": period, "duties": duties})

        elif section_mode == "cert" and len(filtered) >= 2:
            cert_name = filtered[0]
            if cert_name and not cert_name.isdigit():
                cert_date = next(
                    (
                        c for c in filtered[1:]
                        if ("년" in c or "취득" in c or re.fullmatch(r"\d{4}[./-]\d{1,2}(?:[./-]\d{1,2})?", c))
                    ),
                    "",
                )
                cert_no = next(
                    (
                        c for c in filtered[1:]
                        if c != cert_date and re.search(r"[0-9A-Za-z-]{6,}", c) and "년" not in c and "취득" not in c
                    ),
                    "",
                )
                cert_issuer = next((c for c in filtered[1:] if c not in {cert_date, cert_no}), "")
                certificates.append({"name": cert_name, "date": cert_date, "number": cert_no, "issuer": cert_issuer})

    period_re = re.compile(r"((?:19|20)\d{2}[./-]\d{1,2}\s*[~-]\s*(?:(?:19|20)\d{2}[./-]\d{1,2}|현재|재직중|재학|졸업))")
    text_section = ""

    for idx, line in enumerate(lines):
        clean = line.lstrip("•·-▪■▶ ").strip()
        if any(h in clean for h in ("학력 및 교육", "학력사항", "Education")):
            text_section = "edu"
            continue
        if any(h in clean for h in ("자격증", "수상경력", "Certifications")):
            text_section = "cert"
            continue
        if any(h in clean for h in ("경력사항", "프로젝트", "Experience", "Projects")) and len(clean) < 35:
            text_section = "career"
            continue

        if not rows and any(k in clean for k in ("대학교", "대학원", "고등학교")) and len(clean) < 60:
            school_m = re.search(r"([가-힣A-Za-z0-9]+(?:대학교|대학원|고등학교))", clean)
            major_m = re.search(r"([가-힣A-Za-z0-9]+(?:학과|학부|전공))", clean)
            next_line = lines[idx + 1] if idx + 1 < len(lines) else ""
            p_m = period_re.search(clean) or period_re.search(next_line)
            status = "졸업예정" if "예정" in clean else ("재학" if "재학" in clean else ("수료" if "수료" in clean else "졸업"))
            educations.append({
                "school": school_m.group(1) if school_m else clean,
                "major": major_m.group(1) if major_m else "",
                "period": p_m.group(1) if p_m else "",
                "status": status,
            })

        elif not rows and any(k in clean for k in ("양성 과정", "양성과정", "부트캠프", "교육 수료", "아카데미")) and len(clean) < 70:
            next_line = lines[idx + 1] if idx + 1 < len(lines) else ""
            p_m = period_re.search(clean) or period_re.search(next_line)
            content_part = next_line.split("|", 1)[1].strip() if "|" in next_line else next_line
            activities.append({
                "period": p_m.group(1) if p_m else "",
                "title": clean,
                "content": content_part[:150],
                "org": "",
            })

        elif not rows and (
            text_section == "cert"
            or any(k in clean for k in ("기사", "산업기사", "기능사", "SQLD", "SQL 개발자", "자격증", "TOEIC", "토익", "오픽", "운전면허", "컴퓨터활용능력"))
        ) and len(clean) < 80:
            paren_m = re.match(r"^(.+?)\s*\(([^)]+)\)$", clean)
            if paren_m:
                c_name = paren_m.group(1).strip()
                inner = paren_m.group(2).strip()
                parts = [p.strip() for p in inner.split(",")]
                c_date = next((p for p in parts if re.search(r"(?:19|20)\d{2}", p)), "")
                c_issuer = next((p for p in parts if p != c_date), "")
                certificates.append({"name": c_name, "date": c_date, "number": "", "issuer": c_issuer})
            elif any(k in clean for k in ("기사", "산업기사", "기능사", "SQLD", "SQL 개발자", "자격증", "운전면허")):
                d_m = re.search(r"(?:19|20)\d{2}[./-]\d{1,2}(?:[./-]\d{1,2})?", clean)
                certificates.append({
                    "name": re.sub(r"\(.*", "", clean).strip()[:35],
                    "date": d_m.group(0) if d_m else "",
                    "number": "",
                    "issuer": "",
                })

    return {
        "name": name,
        "birth": birth_m.group(0) if birth_m else "",
        "phone": phone_m.group(0) if phone_m else "",
        "email": email_m.group(0) if email_m else "",
        "address": address,
        "target_role": target_role,
        "educations": educations,
        "careers": careers,
        "activities": activities,
        "certificates": certificates,
    }
@router.get("/files/{file_id}", summary="업로드된 원본 PDF 이력서 조회")
def get_uploaded_pdf(file_id: str) -> FileResponse:
    safe_id = Path(file_id).name
    if not safe_id.endswith(".pdf"):
        safe_id = f"{safe_id}.pdf"
    file_path = UPLOAD_DIR / safe_id
    if not file_path.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="PDF 파일을 찾을 수 없습니다.")
    return FileResponse(path=file_path, media_type="application/pdf", filename=safe_id)


@router.post("/extract", response_model=ResumeExtractResponse, summary="이력서 다중 문서 추출")
async def extract_resume_info(
    file: UploadFile | None = File(default=None),
    text: str = Form(default=""),
    use_ai: bool = Form(default=False),
) -> ResumeExtractResponse:
    raw_text = text.strip()
    pdf_file_id = ""
    pdf_anchors: list[PdfTextAnchor] = []
    extracted_photo = ""
    xlsx_rows: list[list[str]] = []
    filename = file.filename if file and file.filename else ""

    if file is not None and filename:
        ext = Path(filename).suffix.lower()
        allowed_exts = {".pdf", ".hwp", ".hwpx", ".xlsx", ".xls", ".docx"}
        if ext not in allowed_exts:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="PDF, 한글(hwp/hwpx), 엑셀(xlsx), 워드(docx) 파일만 업로드할 수 있습니다.",
            )
        file_bytes = await file.read(MAX_RESUME_FILE_BYTES + 1)
        if len(file_bytes) > MAX_RESUME_FILE_BYTES:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail="이력서 파일은 10MB 이하로 첨부해 주세요.",
            )
        try:
            if ext == ".pdf":
                raw_text, pdf_anchors = _extract_pdf_text_and_anchors(file_bytes)
                pdf_file_id = f"{uuid4()}.pdf"
                (UPLOAD_DIR / pdf_file_id).write_bytes(file_bytes)
            else:
                raw_text, extracted_photo, xlsx_rows = _extract_office_and_hwp(filename, file_bytes)
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"문서 텍스트 추출에 실패했습니다: {exc}",
            ) from exc

    if not raw_text:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="이력서 파일을 입력해 주세요.")

    structured = _parse_structured_fields(raw_text, filename, xlsx_rows)
    known_skills = (
        "Python", "FastAPI", "Django", "Java", "Spring", "JavaScript", "TypeScript",
        "React", "Vue", "Node.js", "MySQL", "PostgreSQL", "MongoDB", "AWS", "Azure",
        "Docker", "Kubernetes", "Git", "Figma", "Excel", "PowerPoint", "SQL", "CAD", "CATIA", "Auto", "PLC",
    )
    lowered_text = raw_text.casefold()
    extracted_skills = [skill for skill in known_skills if skill.casefold() in lowered_text]

    summary_parts = []
    if structured["name"] and structured["target_role"]:
        summary_parts.append(f"{structured['target_role']} 직무 지원자 {structured['name']}의 이력서입니다.")
    if structured["careers"]:
        c0 = structured["careers"][0]
        summary_parts.append(f"{c0['company']}에서 {c0['duties']} 업무를 수행했습니다.")
    auto_summary = " ".join(summary_parts) if summary_parts else "첨부된 이력서에서 주요 학력·교육·경력·자격 사항을 추출했습니다."

    api_key = get_openai_api_key()
    # Local parsing is the fast default. AI extraction is opt-in so uploads do
    # not block on a remote model request; users can still request it explicitly.
    if not api_key or not use_ai:
        return ResumeExtractResponse(
            extracted_text=raw_text[:15000],
            pdf_file_id=pdf_file_id,
            pdf_anchors=pdf_anchors,
            photo=extracted_photo,
            summary=auto_summary,
            skills=extracted_skills,
            strengths=["첨부한 이력서에서 인적사항·학력·교육·자격증·보유기술을 자동 추출했습니다."],
            weaknesses=["상단 [AI 교정 진단]을 눌러 날짜 표기 통일 여부와 정량적 성과 보완점을 점검해 보세요."],
            **structured,
        )

    client = OpenAI(api_key=api_key)
    try:
        response = client.responses.parse(
            model="gpt-6-luna",
            reasoning={"effort": "low"},
            input=[
                {
                    "role": "system",
                    "content": (
                        "당신은 한국어 이력서 구조화 파서입니다. 주어진 이력서 원문에서 항목을 추출하세요. "
                        "학력(educations), 대외활동/교육(activities), 경력(careers), 자격증(certificates)을 빠짐없이 채우세요."
                    ),
                },
                {"role": "user", "content": f"파일명: {filename}\n\n{raw_text[:15000]}"},
            ],
            text_format=ResumeExtractResponse,
        )
        parsed: ResumeExtractResponse = response.output_parsed
        if not parsed.name or parsed.name in {"한글", "영문", "지원자"}:
            parsed.name = structured["name"]
        if not parsed.birth:
            parsed.birth = structured["birth"]
        if not parsed.phone:
            parsed.phone = structured["phone"]
        if not parsed.email:
            parsed.email = structured["email"]
        if not parsed.address:
            parsed.address = structured["address"]
        if not parsed.target_role:
            parsed.target_role = structured["target_role"]
        if not parsed.educations:
            parsed.educations = [ExtractedEducation(**e) for e in structured["educations"]]
        if not parsed.careers:
            parsed.careers = [ExtractedCareer(**c) for c in structured["careers"]]
        if not parsed.activities:
            parsed.activities = [ExtractedActivity(**a) for a in structured["activities"]]
        if not parsed.certificates:
            parsed.certificates = [ExtractedCertificate(**c) for c in structured["certificates"]]
        if not parsed.skills:
            parsed.skills = extracted_skills
        parsed.photo = extracted_photo
        parsed.extracted_text = raw_text[:15000]
        parsed.pdf_file_id = pdf_file_id
        parsed.pdf_anchors = pdf_anchors
        return parsed
    except Exception:
        return ResumeExtractResponse(
            extracted_text=raw_text[:15000],
            pdf_file_id=pdf_file_id,
            pdf_anchors=pdf_anchors,
            photo=extracted_photo,
            summary=auto_summary,
            skills=extracted_skills,
            strengths=["첨부한 이력서 문서에서 항목을 자동 추출했습니다."],
            weaknesses=["세부 내용을 확인 후 보완해 주세요."],
            **structured,
        )
@router.post("", response_model=ResumeResponse, status_code=status.HTTP_201_CREATED, summary="이력서 등록")
def create_resume(
    payload: ResumeCreate,
    request: Request,
    user: dict[str, str] | None = Depends(get_optional_user),
) -> ResumeResponse:
    resume = ResumeResponse(id=str(uuid4()), **payload.model_dump())
    if user:
        database.insert_resume(resume.model_dump(), user["id"])
    else:
        guest_store.insert("resumes", request.state.guest_id, resume.model_dump())
    return resume


@router.get("", response_model=list[ResumeResponse], summary="이력서 목록 조회")
def list_resumes(
    request: Request,
    user: dict[str, str] | None = Depends(get_optional_user),
) -> list[ResumeResponse]:
    records = (
        database.list_resumes(user["id"])
        if user
        else guest_store.list_records("resumes", request.state.guest_id)
    )
    return [_resume_response(record) for record in records]


@router.get("/{resume_id}", response_model=ResumeResponse, summary="이력서 단건 조회")
def get_resume(
    resume_id: str,
    request: Request,
    user: dict[str, str] | None = Depends(get_optional_user),
) -> ResumeResponse:
    record = (
        database.get_resume(resume_id, user["id"])
        if user
        else guest_store.get("resumes", request.state.guest_id, resume_id)
    )
    if record is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="이력서를 찾을 수 없습니다.")
    return _resume_response(record)


@router.patch("/{resume_id}", response_model=ResumeResponse, summary="이력서 수정")
def update_resume(
    resume_id: str,
    payload: ResumeUpdate,
    request: Request,
    user: dict[str, str] | None = Depends(get_optional_user),
) -> ResumeResponse:
    changes = payload.model_dump(mode="json", exclude_unset=True)
    record = (
        database.update_resume(resume_id, user["id"], changes)
        if user
        else guest_store.update("resumes", request.state.guest_id, resume_id, changes)
    )
    if record is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="이력서를 찾을 수 없습니다.")
    return _resume_response(record)


@router.delete("/{resume_id}", status_code=status.HTTP_204_NO_CONTENT, summary="이력서 삭제")
def delete_resume(
    resume_id: str,
    request: Request,
    user: dict[str, str] | None = Depends(get_optional_user),
) -> Response:
    deleted = (
        database.delete_resume(resume_id, user["id"])
        if user
        else guest_store.delete("resumes", request.state.guest_id, resume_id)
    )
    if not deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="이력서를 찾을 수 없습니다.")
    return Response(status_code=status.HTTP_204_NO_CONTENT)
