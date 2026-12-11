from collections.abc import Iterable
import os
import re
from bs4 import BeautifulSoup
import httpx
from openai import OpenAI
from app.schemas import (
    CoverLetterAnalysisResult,
    CoverLetterAnalyzeRequest,
    MatchingAnalysisResult,
    MatchingAnalyzeRequest,
)

MATCHING_SYSTEM_PROMPT = """
당신은 채용공고 요구사항과 지원자 이력서를 비교해 직무 적합도를 평가하는 백엔드 분석 엔진입니다.
단순 키워드 일치 수만 세지 말고, 요구 수준과 실제 경험의 깊이·근거를 비교하세요.

규칙:
1. strengths의 resume_evidence는 이력서 원문에서 확인된 사실만 인용하세요.
2. skill_gaps의 gap_id는 "gap_1", "gap_2" 형식으로 순차 부여하세요.
3. improvement_suggestions의 target_gap_id는 반드시 skill_gaps에 존재하는 gap_id와 일치시켜야 합니다.
4. improvement_suggestions에는 단순 키워드 암기 대신 이력서 보완·프로젝트 구성·성과 서술 방향을 구체적으로 적으세요.
5. interview_seeds는 면접 질문 생성기가 바로 쓸 수 있도록 강점 검증과 갭 확인 관점을 제시하세요.
""".strip()

COVER_LETTER_SYSTEM_PROMPT = """
당신은 채용공고에 맞춰 자기소개서를 개선하는 전문 코치입니다.

규칙:
1. 채용공고의 실제 요구사항과 자기소개서의 구체적인 경험·근거를 연결해 평가하세요.
2. overall_feedback에는 지원 직무 적합도와 가장 중요한 개선 방향을 간결하게 작성하세요.
3. strengths에는 자기소개서에서 확인되는 강점만 작성하세요.
4. improvements에는 section_title, 연결되는 job_requirement, 구체적인 feedback, suggested_revision을 작성하세요.
5. suggested_revision은 원문의 사실과 의미를 유지해야 합니다. 수치·성과·경험을 지어내거나 과장하지 마세요.
6. 근거가 부족하면 사실을 만들지 말고 어떤 사실이나 수치를 보강해야 하는지 안내하세요.
7. 모든 피드백은 한국어로 작성하세요.
""".strip()
import re


def _normalize(skill: str) -> str:
    return " ".join(skill.casefold().split())


def analyze_match(
    candidate_skills: Iterable[str], required_skills: Iterable[str]
) -> dict[str, int | list[str]]:
    """Compare candidate skills with job requirements and suggest skill gaps."""
    candidate_by_key = {
        _normalize(skill): skill.strip()
        for skill in candidate_skills
        if skill.strip()
    }
    required_by_key = {
        _normalize(skill): skill.strip()
        for skill in required_skills
        if skill.strip()
    }

    matched = [
        required_by_key[key]
        for key in required_by_key
        if key in candidate_by_key
    ]
    missing = [
        required_by_key[key]
        for key in required_by_key
        if key not in candidate_by_key
    ]
    score = round(len(matched) / len(required_by_key) * 100) if required_by_key else 0
    recommendations = [f"'{skill}' 역량을 보완하고 관련 경험을 이력서에 추가해 보세요." for skill in missing]

    if not required_by_key:
        recommendations.append("채용 공고에 요구 역량이 등록되면 매칭을 분석할 수 있습니다.")

    return {
        "match_score": score,
        "matched_skills": matched,
        "missing_skills": missing,
        "recommendations": recommendations,
    }


def clean_text(raw: str) -> str:
    text = re.sub(r"\r\n", "\n", raw)
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


async def fetch_job_posting_from_url(url: str, timeout: float = 10.0) -> str:
    headers = {"User-Agent": "Mozilla/5.0 (compatible; JobMatcherBot/1.0)"}
    async with httpx.AsyncClient(timeout=timeout, follow_redirects=True) as client:
        response = await client.get(url, headers=headers)
        response.raise_for_status()
    soup = BeautifulSoup(response.text, "html.parser")
    for tag in soup(["script", "style", "noscript", "svg", "header", "footer", "nav"]):
        tag.decompose()
    extracted = clean_text(soup.get_text(separator="\n"))
    if len(extracted) < 100:
        raise ValueError("Extracted job posting content is too short or JS-rendered")
    return extracted


class MatchingService:
    def __init__(self) -> None:
        self.model = os.getenv("OPENAI_MODEL", "gpt-6-luna")
        self.timeout = float(os.getenv("REQUEST_TIMEOUT_SECONDS", "45"))

    def _get_client(self) -> OpenAI:
        api_key = os.getenv("OPENAI_API_KEY", "").strip()
        if not api_key:
            raise ValueError("OPENAI_API_KEY is not configured in environment variables")
        return OpenAI(api_key=api_key, timeout=self.timeout)

    async def prepare_job_text(self, payload: MatchingAnalyzeRequest) -> str:
        if payload.job_posting_text and payload.job_posting_text.strip():
            return clean_text(payload.job_posting_text)
        if payload.job_url and payload.job_url.strip():
            return await fetch_job_posting_from_url(payload.job_url.strip())
        raise ValueError("No valid job posting input found")

    async def analyze(self, payload: MatchingAnalyzeRequest) -> MatchingAnalysisResult:
        client = self._get_client()
        job_text = await self.prepare_job_text(payload)
        resume_text = clean_text(payload.resume_text)

        user_prompt = (
            f"[채용공고]\n{job_text[:12000]}\n\n"
            f"[이력서]\n{resume_text[:12000]}"
        )

        response = client.responses.parse(
            model=self.model,
            reasoning={"effort": "low"},
            instructions=MATCHING_SYSTEM_PROMPT,
            input=user_prompt,
            text_format=MatchingAnalysisResult,
        )

        parsed = response.output_parsed
        if parsed is None:
            raise RuntimeError("OpenAI returned an empty or unparseable structured response")

        return parsed

    def analyze_cover_letter(
        self, payload: CoverLetterAnalyzeRequest
    ) -> CoverLetterAnalysisResult:
        client = self._get_client()
        job_text = clean_text(payload.job_text)
        cover_letter_text = clean_text(payload.cover_letter_text)
        if not job_text or not cover_letter_text:
            raise ValueError("채용 공고와 자소서 내용을 모두 입력해 주세요.")

        response = client.responses.parse(
            model=self.model,
            reasoning={"effort": "low"},
            instructions=COVER_LETTER_SYSTEM_PROMPT,
            input=(
                f"[채용 공고]\n{job_text[:12000]}\n\n"
                f"[자소서]\n{cover_letter_text[:12000]}"
            ),
            text_format=CoverLetterAnalysisResult,
        )

        parsed = response.output_parsed
        if parsed is None:
            raise RuntimeError("OpenAI returned an empty or unparseable structured response")

        return parsed


def build_evidence(
    resume: dict,
    job: dict,
    matched_skills: Iterable[str],
) -> list[dict[str, str]]:
    """Attach each matched skill to text in the resume and the related requirement."""

    sections = resume.get("sections") or {}
    evidence: list[dict[str, str]] = []

    def contains_skill(text: str, skill: str) -> bool:
        return re.search(
            rf"(?<!\w){re.escape(skill.casefold())}(?!\w)", text.casefold()
        ) is not None

    def snippet(text: str, skill: str) -> str:
        match = re.search(re.escape(skill), text, flags=re.IGNORECASE)
        if match is None:
            return text[:240]
        start = max(0, match.start() - 100)
        end = min(len(text), match.end() + 140)
        return ("…" if start else "") + text[start:end] + ("…" if end < len(text) else "")

    def strings(value: object) -> Iterable[str]:
        if isinstance(value, str):
            yield value
        elif isinstance(value, dict):
            for child in value.values():
                yield from strings(child)
        elif isinstance(value, list):
            for child in value:
                yield from strings(child)

    qualifications = [
        *job.get("required_qualifications", []),
        *job.get("preferred_qualifications", []),
    ]
    for skill in matched_skills:
        source_section = "skills"
        resume_evidence = f"이력서 추출 기술 목록에 '{skill}'이 등록되어 있습니다."
        for section_name, entries in sections.items():
            found = next(
                (text for entry in entries for text in strings(entry) if contains_skill(text, skill)),
                None,
            )
            if found:
                source_section = section_name
                resume_evidence = snippet(found, skill)
                break

        if source_section == "skills":
            content = resume.get("content", "")
            if isinstance(content, str) and contains_skill(content, skill):
                source_section = "content"
                resume_evidence = snippet(content, skill)

        requirement = next(
            (item for item in qualifications if contains_skill(item, skill)),
            skill,
        )
        evidence.append(
            {
                "skill": skill,
                "source_section": source_section,
                "resume_evidence": resume_evidence,
                "job_requirement": requirement,
            }
        )
    return evidence


def analyze_requirements(resume: dict, job: dict) -> tuple[list[dict], list[str]]:
    """Compare explicit skills and qualification text, and flag claims needing review."""

    matches: list[dict] = []
    recommendations: list[str] = []
    resume_skills = {
        _normalize(skill) for skill in resume.get("skills", []) if skill.strip()
    }
    skill_evidence = {
        item["skill"].casefold(): item["resume_evidence"]
        for item in build_evidence(
            resume,
            job,
            [
                skill
                for skill in job.get("required_skills", [])
                if _normalize(skill) in resume_skills
            ],
        )
    }

    for skill in job.get("required_skills", []):
        matched = _normalize(skill) in resume_skills
        matches.append(
            {
                "criterion": skill,
                "category": "required_skill",
                "status": "matched" if matched else "missing",
                "evidence": [skill_evidence[skill.casefold()]] if matched else [],
            }
        )

    def collect_text(value: object) -> list[str]:
        if isinstance(value, str):
            return [value] if value else []
        if isinstance(value, dict):
            return [text for child in value.values() for text in collect_text(child)]
        if isinstance(value, list):
            return [text for child in value for text in collect_text(child)]
        return []

    def labeled_text(value: object, label: str) -> list[tuple[str, str]]:
        if isinstance(value, str):
            return [(label, value)] if value else []
        if isinstance(value, dict):
            return [
                item
                for key, child in value.items()
                for item in labeled_text(child, f"{label}.{key}")
            ]
        if isinstance(value, list):
            return [
                item
                for index, child in enumerate(value)
                for item in labeled_text(child, f"{label}[{index}]")
            ]
        return []

    source_text = [
        ("content", resume.get("content", "")),
        ("summary", resume.get("summary", "")),
        *labeled_text(resume.get("sections", {}), "sections"),
        ("skills", ", ".join(resume.get("skills", []))),
    ]

    def cite_sources(terms: set[str]) -> list[str]:
        citations: list[str] = []
        for label, text in source_text:
            for term in terms:
                match = re.search(re.escape(term), text, flags=re.IGNORECASE)
                if match:
                    start = max(0, match.start() - 80)
                    end = min(len(text), match.end() + 120)
                    excerpt = text[start:end]
                    if start:
                        excerpt = "…" + excerpt
                    if end < len(text):
                        excerpt += "…"
                    citations.append(f"{label}: {excerpt}")
                    break
            if len(citations) == 2:
                break
        return citations

    text_parts = [resume.get("content", ""), resume.get("summary", "")]
    text_parts.extend(collect_text(resume.get("sections", {})))
    text_parts.extend(resume.get("skills", []))
    resume_text = " ".join(text_parts).casefold()
    tokens_in_resume = set(re.findall(r"[a-z0-9+#.]+|[\uac00-\ud7a3]{2,}", resume_text))
    stop_words = {
        "and", "or", "with", "the", "for", "from", "using", "experience",
        "knowledge", "ability", "skills", "경험", "경력", "관련", "보유",
        "능력", "역량", "자격", "필수", "우대", "이상", "이하", "이하의",
    }

    for category, field in (
        ("required_qualification", "required_qualifications"),
        ("preferred_qualification", "preferred_qualifications"),
    ):
        for criterion in job.get(field, []):
            tokens = {
                token
                for token in re.findall(
                    r"[a-z0-9+#.]+|[\uac00-\ud7a3]{2,}", criterion.casefold()
                )
                if token not in stop_words and not token.isdigit()
            }
            overlap = tokens & tokens_in_resume
            coverage = len(overlap) / len(tokens) if tokens else 0
            exact = _normalize(criterion) in _normalize(resume_text)
            review_required = bool(
                re.search(r"\d|자격증|면허|학위|졸업|인증", criterion)
            )

            if review_required:
                state = "review"
                found_evidence = (
                    cite_sources(overlap or tokens or {criterion.casefold()})
                    if overlap or exact
                    else []
                )
            elif not overlap and not exact:
                state = "missing"
                found_evidence = []
            elif exact or coverage >= 0.8:
                state = "matched"
                found_evidence = cite_sources(tokens or {criterion.casefold()})
            else:
                state = "partial"
                found_evidence = cite_sources(overlap)

            matches.append(
                {
                    "criterion": criterion,
                    "category": category,
                    "status": state,
                    "evidence": found_evidence,
                }
            )
            if category == "required_qualification" and state in {"missing", "partial"}:
                recommendations.append(
                    f"필수 요건 '{criterion}'에 맞는 구체적인 경험이나 결과를 이력서에 보완해 보세요."
                )
            elif category == "required_qualification" and state == "review":
                recommendations.append(
                    f"필수 요건 '{criterion}'은 기간·자격 등 객관적인 증빙을 확인해 주세요."
                )

    return matches, recommendations