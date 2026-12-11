from fastapi import APIRouter, HTTPException

from app.schemas import (
    AnalysisRequest,
    AnalysisResponse,
    CoverLetterAnalysisResult,
    CoverLetterAnalyzeRequest,
    MatchingAnalysisResult,
    MatchingAnalyzeRequest,
)
from app.services.matching import MatchingService, analyze_match
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from openai import OpenAI
from typing import Literal
from pydantic import BaseModel, Field, field_validator

from app import database
from app.config import get_openai_api_key
from app.auth import get_optional_user
from app import guest_store
from app.schemas import AnalysisRequest, AnalysisResponse
from app.services.matching import analyze_match, analyze_requirements, build_evidence

router = APIRouter(prefix="/analyses", tags=["analyses"])
matching_service = MatchingService()


@router.post("/match", response_model=AnalysisResponse)
def analyze_resume_match(payload: AnalysisRequest) -> AnalysisResponse:
    result = analyze_match(payload.resume.skills, payload.job.required_skills)
    return AnalysisResponse(**result)


@router.post("/matching", response_model=MatchingAnalysisResult)
async def analyze_matching(payload: MatchingAnalyzeRequest) -> MatchingAnalysisResult:
    try:
        return await matching_service.analyze(payload)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Matching analysis failed: {exc}") from exc


@router.post("/cover-letter", response_model=CoverLetterAnalysisResult)
def analyze_cover_letter(
    payload: CoverLetterAnalyzeRequest,
) -> CoverLetterAnalysisResult:
    try:
        return matching_service.analyze_cover_letter(payload)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=502, detail=f"Cover letter analysis failed: {exc}"
        ) from exc


def _analysis_response(record: dict) -> AnalysisResponse:
    fields = AnalysisResponse.model_fields
    return AnalysisResponse.model_validate({key: record[key] for key in fields if key in record})


def _create_analysis(
    payload: AnalysisRequest,
    owner_id: str | None,
    guest_id: str | None,
) -> AnalysisResponse:
    resume = (
        database.get_resume(payload.resume_id, owner_id)
        if owner_id
        else guest_store.get("resumes", guest_id or "", payload.resume_id)
    )
    if resume is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="이력서를 찾을 수 없습니다.",
        )

    job = (
        database.get_job(payload.job_id, owner_id)
        if owner_id
        else guest_store.get("jobs", guest_id or "", payload.job_id)
    )
    if job is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="채용 공고를 찾을 수 없습니다.",
        )

    result = analyze_match(resume["skills"], job["required_skills"])
    requirement_matches, qualification_recommendations = analyze_requirements(
        resume, job
    )
    result["recommendations"].extend(qualification_recommendations)
    analysis = AnalysisResponse(
        id=str(uuid4()),
        resume_id=payload.resume_id,
        job_id=payload.job_id,
        evidence=build_evidence(resume, job, result["matched_skills"]),
        requirement_matches=requirement_matches,
        **result,
    )
    if owner_id:
        database.insert_analysis(analysis.model_dump(), owner_id)
    else:
        guest_store.insert(
            "analyses", guest_id or "", analysis.model_dump()
        )
    return analysis


@router.post(
    "",
    response_model=AnalysisResponse,
    status_code=status.HTTP_201_CREATED,
    summary="이력서와 채용 공고 분석",
)
def create_analysis(
    payload: AnalysisRequest,
    request: Request,
    user: dict[str, str] | None = Depends(get_optional_user),
) -> AnalysisResponse:
    return _create_analysis(
        payload,
        user["id"] if user else None,
        request.state.guest_id,
    )


@router.post("/match", response_model=AnalysisResponse, include_in_schema=False)
def analyze_resume_match(
    payload: AnalysisRequest,
    request: Request,
    user: dict[str, str] | None = Depends(get_optional_user),
) -> AnalysisResponse:
    """Backward-compatible alias for the original analysis endpoint."""
    return _create_analysis(
        payload,
        user["id"] if user else None,
        request.state.guest_id,
    )


@router.get("", response_model=list[AnalysisResponse], summary="저장된 분석 결과 목록 조회")
def list_analyses(
    request: Request,
    user: dict[str, str] | None = Depends(get_optional_user),
) -> list[AnalysisResponse]:
    records = (
        database.list_analyses(user["id"])
        if user
        else guest_store.list_records("analyses", request.state.guest_id)
    )
    return [_analysis_response(record) for record in records]


@router.get(
    "/{analysis_id}",
    response_model=AnalysisResponse,
    summary="분석 결과 조회",
)
def get_analysis(
    analysis_id: str,
    request: Request,
    user: dict[str, str] | None = Depends(get_optional_user),
) -> AnalysisResponse:
    record = (
        database.get_analysis(analysis_id, user["id"])
        if user
        else guest_store.get("analyses", request.state.guest_id, analysis_id)
    )
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="분석 결과를 찾을 수 없습니다.",
        )
    return _analysis_response(record)


@router.delete("/{analysis_id}", status_code=status.HTTP_204_NO_CONTENT, summary="분석 결과 삭제")
def delete_analysis(
    analysis_id: str,
    request: Request,
    user: dict[str, str] | None = Depends(get_optional_user),
) -> Response:
    deleted = (
        database.delete_analysis(analysis_id, user["id"])
        if user
        else guest_store.delete("analyses", request.state.guest_id, analysis_id)
    )
    if not deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="분석 결과를 찾을 수 없습니다.")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


class PdfAnchorInput(BaseModel):
    anchor_id: int
    page: int
    x_pct: float
    y_pct: float
    text: str = Field(..., max_length=1200)

    @field_validator("text", mode="before")
    @classmethod
    def compact_anchor_text(cls, value: object) -> str:
        return str(value or "")[:1200]


class AnnotateResumeRequest(BaseModel):
    pdf_anchors: list[PdfAnchorInput] = Field(default_factory=list)


class PdfCommentPin(BaseModel):
    anchor_id: int = Field(
        default=-1,
        description="PDF 텍스트 목록에서 코멘트 대상 문장이 포함된 항목의 anchor_id 번호",
    )
    page: int = Field(default=1, description="코멘트가 표시될 PDF 페이지 번호 (1부터 시작)")
    x_pct: float = Field(default=12.0, description="PDF 페이지 내 가로 위치 백분율")
    y_pct: float = Field(default=20.0, description="PDF 페이지 내 세로 위치 백분율")
    target_quote: str = Field(default="", description="코멘트가 가리키는 이력서 원문 구절")
    note_type: Literal["add", "improve", "good"] = Field(
        default="improve",
        description="add: 공고 필수/우대 기술·경험 추가 권장, improve: 수치·구체성 보완 권장, good: 공고 요구사항과 잘 부합하는 강점",
    )
    korean_note: str = Field(
        description="한국어 첨삭 코멘트 (예: '여기에 Node.js 및 비동기 처리 경험을 추가하세요', '단축된 응답 시간(%)을 수치로 명시하세요')",
    )
    suggested_revision: str = Field(
        default="",
        description="바로 복사해 이력서에 반영할 수 있는 개선 문장 예시",
    )


class AnnotatedResumeResponse(BaseModel):
    analysis_id: str
    pins: list[PdfCommentPin]


@router.post(
    "/{analysis_id}/annotate-resume",
    response_model=AnnotatedResumeResponse,
    summary="PDF 이력서 좌표 기반 AI 첨삭 핀 생성",
)
def annotate_resume(
    analysis_id: str,
    request: Request,
    payload: AnnotateResumeRequest | None = None,
    user: dict[str, str] | None = Depends(get_optional_user),
) -> AnnotatedResumeResponse:
    analysis_record = (
        database.get_analysis(analysis_id, user["id"])
        if user
        else guest_store.get("analyses", request.state.guest_id, analysis_id)
    )
    if analysis_record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="분석 결과를 찾을 수 없습니다.",
        )

    resume_id = analysis_record["resume_id"]
    job_id = analysis_record["job_id"]

    resume_record = (
        database.get_resume(resume_id, user["id"])
        if user
        else guest_store.get("resumes", request.state.guest_id, resume_id)
    )
    job_record = (
        database.get_job(job_id, user["id"])
        if user
        else guest_store.get("jobs", request.state.guest_id, job_id)
    )

    if resume_record is None or job_record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="연결된 이력서 또는 채용 공고를 찾을 수 없습니다.",
        )

    api_key = get_openai_api_key()
    if not api_key:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="OPENAI_API_KEY가 없거나 올바르지 않습니다. backend/.env에 실제 API 키를 설정해 주세요.",
        )

    anchors = payload.pdf_anchors if payload else []
    anchor_map = {a.anchor_id: a for a in anchors}
    anchor_lines = "\n".join(
        f"- [anchor_id={a.anchor_id} | p.{a.page}] {a.text}"
        for a in anchors[:60]
    )

    resume_text = (
        f"[지원자명] {resume_record.get('name', '')}\n"
        f"[핵심 요약] {resume_record.get('summary', '')}\n"
        f"[보유 기술] {', '.join(resume_record.get('skills', []))}"
    )
    if not anchor_lines:
        resume_text += f"\n[이력서 본문]\n{str(resume_record.get('content', ''))[:6000]}"
    job_text = (
        f"[기업명] {job_record.get('company', '')} / [모집 직무] {job_record.get('title', '')}\n"
        f"[필수 기술] {', '.join(job_record.get('required_skills', []))}\n"
        f"[필수 자격요건] {', '.join(job_record.get('required_qualifications', []))}\n"
        f"[우대사항] {', '.join(job_record.get('preferred_qualifications', []))}\n"
        f"[공고 내용]\n{str(job_record.get('description', ''))[:4000]}"
    )

    client = OpenAI(api_key=api_key, timeout=45.0, max_retries=1)
    try:
        response = client.responses.parse(
            model="gpt-6-luna",
            reasoning={"effort": "none"},
            max_output_tokens=1800,
            input=[
                {
                    "role": "system",
                    "content": (
                        "당신은 한국 채용 전문 이력서 첨삭 코치입니다. "
                        "채용 공고의 필수 기술·자격요건·우대사항과 지원자 이력서를 비교하여, "
                        "원본 PDF 페이지 위에 핀으로 꽂아 보여줄 4~7개의 핵심 첨삭 코멘트(pins)를 생성하세요.\n"
                        "규칙:\n"
                        "1) 아래 제공된 [PDF 텍스트 좌표 목록]에서 코멘트를 달 문장이 포함된 항목의 anchor_id 번호를 정확히 선택하세요.\n"
                        "2) target_quote에는 선택한 anchor_id 항목의 원문 구절을 그대로 복사해 넣으세요.\n"
                        "3) 공고에 요구되지만 누락된 기술·경험이 들어갈 위치(예: 기술 스택 또는 프로젝트 섹션)에는 note_type='add', "
                        "korean_note='여기에 OO 기술(예: Node.js, AWS 등) 활용 경험을 추가하세요' 형태로 작성하세요.\n"
                        "4) 성과 수치가 없거나 추상적인 문장에는 note_type='improve'로 구체화 방법과 suggested_revision(수정 예시)을 제시하세요.\n"
                        "5) 공고 요구사항과 잘 맞는 강점에는 note_type='good'으로 강점을 짚어주세요.\n"
                        "6) 모든 코멘트는 자연스러운 한국어로 작성하세요."
                    ),
                },
                {
                    "role": "user",
                    "content": (
                        f"=== 채용 공고 ===\n{job_text}\n\n"
                        f"=== 지원자 이력서 ===\n{resume_text}\n\n"
                        f"=== PDF 텍스트 좌표 목록 ===\n{anchor_lines or '(좌표 없음 - 1페이지 기준 y_pct 15~85 사이로 균등 배치)'}"
                    ),
                },
            ],
            text_format=AnnotatedResumeResponse,
        )
        parsed: AnnotatedResumeResponse = response.output_parsed
        for pin in parsed.pins:
            matched = anchor_map.get(pin.anchor_id)
            if matched:
                pin.page = matched.page
                pin.x_pct = matched.x_pct
                pin.y_pct = matched.y_pct
        parsed.pins.sort(key=lambda p: (p.page, p.y_pct, p.x_pct))
        parsed.analysis_id = analysis_id
        return parsed
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"이력서 첨삭 생성 중 오류가 발생했습니다: {exc}",
        ) from exc
