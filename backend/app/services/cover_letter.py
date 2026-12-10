import io
import json
import os
import re
from typing import Any, Literal

from docx import Document
from fastapi import HTTPException
from openai import OpenAI
from openpyxl import load_workbook
from pydantic import BaseModel

from app.schemas import CoverLetterParseResponse, CoverLetterProofreadResponse

ALLOWED_EXTENSIONS = (".xlsx", ".docx", ".txt")
MAX_FILE_BYTES = 10 * 1024 * 1024  # 10MB


class ProofreadCorrection(BaseModel):
    category: Literal["맞춤법", "띄어쓰기", "문장 표현"]
    original: str
    suggestion: str
    reason: str


class LLMProofreadPayload(BaseModel):
    corrections: list[ProofreadCorrection]
    polished_text: str


def extract_text_from_file(filename: str, raw_bytes: bytes) -> str:
    lower_name = filename.lower()
    if not lower_name.endswith(ALLOWED_EXTENSIONS):
        raise HTTPException(
            status_code=400,
            detail="지원하지 않는 파일 형식입니다. (.xlsx, .docx, .txt만 가능)",
        )
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="빈 파일입니다.")
    if len(raw_bytes) > MAX_FILE_BYTES:
        raise HTTPException(status_code=400, detail="파일 크기가 제한(10MB)을 초과했습니다.")

    if lower_name.endswith(".txt"):
        for encoding in ("utf-8", "utf-8-sig", "cp949"):
            try:
                return raw_bytes.decode(encoding).strip()
            except UnicodeDecodeError:
                continue
        raise HTTPException(status_code=400, detail="TXT 파일 인코딩을 해석할 수 없습니다.")

    if lower_name.endswith(".docx"):
        doc = Document(io.BytesIO(raw_bytes))
        parts: list[str] = [p.text.strip() for p in doc.paragraphs if p.text.strip()]
        for table in doc.tables:
            for row in table.rows:
                cells = [c.text.strip().replace("\n", " ") for c in row.cells if c.text.strip()]
                if cells:
                    parts.append(" | ".join(cells))
        return "\n".join(parts).strip()

    if lower_name.endswith(".xlsx"):
        wb = load_workbook(io.BytesIO(raw_bytes), data_only=True)
        parts: list[str] = []
        for sheet in wb.worksheets:
            sheet_lines: list[str] = []
            for row in sheet.iter_rows(values_only=True):
                row_vals = [str(v).strip() for v in row if v is not None and str(v).strip()]
                if row_vals:
                    sheet_lines.append(" | ".join(row_vals))
            if sheet_lines:
                parts.append(f"[{sheet.title}]\n" + "\n".join(sheet_lines))
        return "\n\n".join(parts).strip()

    raise HTTPException(status_code=400, detail="처리할 수 없는 파일입니다.")


def _get_openai_client() -> OpenAI:
    api_key = os.getenv("OPENAI_API_KEY")
    if not api_key:
        raise HTTPException(status_code=500, detail="OPENAI_API_KEY 환경변수가 설정되지 않았습니다.")
    # Keep coaching requests responsive when the provider stalls, while retaining
    # one retry for transient network failures.
    return OpenAI(
        api_key=api_key,
        timeout=float(os.getenv("OPENAI_COACHING_TIMEOUT_SECONDS", "35")),
        max_retries=1,
    )


def _generate_structured_json(prompt: str, response_schema: Any) -> dict[str, Any]:
    client = _get_openai_client()
    model_name = "gpt-6-luna"
    response = client.responses.parse(
        model=model_name,
        reasoning={"effort": "low"},
        input=prompt,
        text_format=response_schema,
    )
    parsed_obj = response.output_parsed
    if parsed_obj is None:
        if not response.output_text:
            raise HTTPException(status_code=502, detail="LLM 응답이 비어 있습니다.")
        return json.loads(response.output_text)
    if isinstance(parsed_obj, BaseModel):
        return parsed_obj.model_dump()
    if isinstance(parsed_obj, dict):
        return parsed_obj
    return dict(parsed_obj)


def _classify_cover_letter_locally(extracted_text: str) -> CoverLetterParseResponse:
    buckets = {"motivation": [], "experience": [], "growth": []}
    extra_sections: list[dict[str, str]] = []
    active: str | None = None
    preamble: list[str] = []
    recognized_headings = 0

    def category_for(line: str) -> str | None:
        heading = re.sub(r"^\s*(?:\d+[.)、]?\s*)", "", line).strip(" #[]【】(){}:：-•·")
        if len(heading) > 70 or re.search(r"[.!?。]$", heading):
            return None
        if re.search(r"지원\s*(?:동기|이유)|입사\s*후\s*포부", heading):
            return "motivation"
        if re.search(r"직무\s*경험|역량|프로젝트|문제\s*해결|성과|협업|경력", heading):
            return "experience"
        if re.search(r"성장\s*(?:과정|배경)|장단점|성격|가치관", heading):
            return "growth"
        return None

    for line in (part.strip() for part in extracted_text.splitlines()):
        if not line:
            continue
        category = category_for(line)
        if category:
            active = category
            recognized_headings += 1
            inline_heading = re.match(r"^\s*(?:\d+[.)、]?\s*)?[^:：]{1,80}[:：]\s*(.+)$", line)
            if inline_heading:
                buckets[category].append(inline_heading.group(1).strip())
            continue
        if active:
            buckets[active].append(line)
        else:
            preamble.append(line)

    if not recognized_headings:
        # Preserve unlabelled text exactly rather than guessing which prompt it answers.
        extra_sections.append({"title": "첨부 원문 · 문항 확인 필요", "content": extracted_text.strip()[:20_000]})
    else:
        if preamble:
            extra_sections.append({"title": "문항 미분류", "content": "\n".join(preamble)[:20_000]})

    return CoverLetterParseResponse(
        motivation="\n".join(buckets["motivation"])[:20_000],
        experience="\n".join(buckets["experience"])[:20_000],
        growth="\n".join(buckets["growth"])[:20_000],
        extra_sections=extra_sections,
    )


def classify_cover_letter_text(
    extracted_text: str, use_ai: bool = False
) -> CoverLetterParseResponse:
    if not extracted_text.strip():
        raise HTTPException(status_code=422, detail="파일에서 추출된 본문 텍스트가 없습니다.")

    if not use_ai:
        return _classify_cover_letter_locally(extracted_text)

    prompt = f"""
다음은 자기소개서 파일에서 추출한 텍스트입니다.
원문의 사실관계나 문장을 임의로 창작·왜곡하지 말고, 내용을 다음 세 필수 항목으로 분류하세요.
1. motivation: 지원 동기
2. experience: 직무 경험 및 역량
3. growth: 성장과정

세 항목에 명확히 속하지 않거나 별도 문항인 내용은 extra_sections에 (title, content) 형태로 담으세요.
해당 항목에 맞는 내용이 없으면 빈 문자열("")로 두세요.

[추출된 원문]
{extracted_text}
""".strip()

    data = _generate_structured_json(prompt, CoverLetterParseResponse)
    return CoverLetterParseResponse(**data)


def proofread_cover_letter_section(
    section_key: str,
    section_title: str,
    content: str,
    max_length: int | None = None,
) -> CoverLetterProofreadResponse:
    limit_note = f"목표 글자 수 제한(공백 포함): {max_length}자 이내" if max_length else "별도 글자 수 제한 없음"
    prompt = f"""
당신은 한국어 자기소개서 교정 전문가입니다.
문항 [{section_title}]의 본문을 분석하여 '맞춤법', '띄어쓰기', '문장 표현' 관점에서 수정할 항목을 찾고,
원문의 경험·수치·사실관계를 유지하면서 자연스럽게 다듬은 polished_text를 작성하세요.
({limit_note})

각 correction 항목에는 category("맞춤법" | "띄어쓰기" | "문장 표현"), original, suggestion, reason을 포함하세요.

[원문]
{content}
""".strip()

    raw = _generate_structured_json(prompt, LLMProofreadPayload)
    polished = str(raw.get("polished_text") or content).strip()
    with_spaces = len(polished)
    without_spaces = len("".join(polished.split()))
    within_limit = (with_spaces <= max_length) if max_length is not None else None

    return CoverLetterProofreadResponse(
        section_key=section_key,
        section_title=section_title,
        corrections=raw.get("corrections", []),
        polished_text=polished,
        char_count_with_spaces=with_spaces,
        char_count_without_spaces=without_spaces,
        is_within_limit=within_limit,
    )
