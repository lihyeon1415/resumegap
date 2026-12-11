from datetime import date, datetime
from enum import Enum
from typing import Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    HttpUrl,
    field_validator,
    model_validator,
)


def _normalize_http_url_input(value: object) -> object:
    if not isinstance(value, str):
        return value
    cleaned = value.strip().strip("<>").rstrip(".,;)")
    if cleaned.startswith("//"):
        return f"https:{cleaned}"
    if cleaned and not cleaned.lower().startswith(("http://", "https://")):
        return f"https://{cleaned}"
    return cleaned


class RequestModel(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")


class ResumeCreate(RequestModel):
    name: str = Field(min_length=1, max_length=100, description="지원자 이름")
    headline: str = Field(default="", max_length=200, description="이력서 제목 또는 희망 직무")
    summary: str = Field(default="", max_length=2_000, description="이력서 요약")
    content: str = Field(default="", max_length=20_000, description="원본 이력서 내용")
    skills: list[str] = Field(
        default_factory=list, max_length=50, description="보유 역량 목록"
    )
    sections: "ResumeSections" = Field(default_factory=lambda: ResumeSections())

    @field_validator("skills")
    @classmethod
    def clean_skills(cls, skills: list[str]) -> list[str]:
        cleaned: list[str] = []
        seen: set[str] = set()
        for skill in skills:
            skill = skill.strip()
            key = skill.casefold()
            if skill and key not in seen:
                cleaned.append(skill)
                seen.add(key)
        return cleaned


class EducationEntry(RequestModel):
    school: str = Field(min_length=1, max_length=150)
    degree: str = Field(default="", max_length=100)
    field_of_study: str = Field(default="", max_length=150)
    start_date: str | None = Field(default=None, max_length=40)
    end_date: str | None = Field(default=None, max_length=40)
    description: str = Field(default="", max_length=2_000)


class ExperienceEntry(RequestModel):
    company: str = Field(min_length=1, max_length=150)
    role: str = Field(min_length=1, max_length=150)
    start_date: str | None = Field(default=None, max_length=40)
    end_date: str | None = Field(default=None, max_length=40)
    description: str = Field(default="", max_length=3_000)
    achievements: list[str] = Field(default_factory=list, max_length=30)
    personal_contributions: list[str] = Field(default_factory=list, max_length=30)


class ProjectEntry(RequestModel):
    name: str = Field(min_length=1, max_length=150)
    organization: str = Field(default="", max_length=150)
    start_date: str | None = Field(default=None, max_length=40)
    end_date: str | None = Field(default=None, max_length=40)
    description: str = Field(default="", max_length=3_000)
    team_result: str = Field(default="", max_length=1_000)
    personal_contribution: str = Field(default="", max_length=1_000)
    skills: list[str] = Field(default_factory=list, max_length=50)


class CertificationEntry(RequestModel):
    name: str = Field(min_length=1, max_length=150)
    issuer: str = Field(default="", max_length=150)
    issued_at: str | None = Field(default=None, max_length=40)
    expires_at: str | None = Field(default=None, max_length=40)


class TrainingEntry(RequestModel):
    name: str = Field(min_length=1, max_length=150)
    institution: str = Field(default="", max_length=150)
    start_date: str | None = Field(default=None, max_length=40)
    end_date: str | None = Field(default=None, max_length=40)
    description: str = Field(default="", max_length=2_000)


class ActivityEntry(RequestModel):
    name: str = Field(min_length=1, max_length=150)
    organization: str = Field(default="", max_length=150)
    role: str = Field(default="", max_length=150)
    start_date: str | None = Field(default=None, max_length=40)
    end_date: str | None = Field(default=None, max_length=40)
    description: str = Field(default="", max_length=2_000)


class ResumeSections(RequestModel):
    education: list[EducationEntry] = Field(default_factory=list, max_length=30)
    experience: list[ExperienceEntry] = Field(default_factory=list, max_length=30)
    projects: list[ProjectEntry] = Field(default_factory=list, max_length=50)
    certifications: list[CertificationEntry] = Field(default_factory=list, max_length=50)
    training: list[TrainingEntry] = Field(default_factory=list, max_length=50)
    activities: list[ActivityEntry] = Field(default_factory=list, max_length=50)


ResumeCreate.model_rebuild()


class ResumeResponse(ResumeCreate):
    id: str


class ResumeUpdate(RequestModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    headline: str | None = Field(default=None, max_length=200)
    summary: str | None = Field(default=None, max_length=2_000)
    content: str | None = Field(default=None, max_length=20_000)
    skills: list[str] | None = Field(default=None, max_length=50)
    sections: "ResumeSections | None" = None

    @model_validator(mode="after")
    def validate_changes(self) -> "ResumeUpdate":
        if not self.model_fields_set:
            raise ValueError("수정할 항목을 하나 이상 입력해 주세요.")
        for field in self.model_fields_set:
            if getattr(self, field) is None:
                raise ValueError(f"{field} 필드에는 null을 사용할 수 없습니다.")
        return self

    @field_validator("skills")
    @classmethod
    def clean_skills(cls, skills: list[str] | None) -> list[str] | None:
        if skills is None:
            return None
        cleaned: list[str] = []
        seen: set[str] = set()
        for skill in skills:
            skill = skill.strip()
            if skill and skill.casefold() not in seen:
                cleaned.append(skill)
                seen.add(skill.casefold())
        return cleaned


class JobCreate(RequestModel):
    company: str = Field(min_length=1, max_length=150, description="회사명")
    title: str = Field(min_length=1, max_length=150, description="채용 직무")
    description: str = Field(
        default="", max_length=5_000, description="채용 공고 설명"
    )
    content: str = Field(default="", max_length=20_000, description="원본 공고 내용")
    required_skills: list[str] = Field(
        default_factory=list, max_length=50, description="요구 역량 목록"
    )
    required_qualifications: list[str] = Field(default_factory=list, max_length=100)
    preferred_qualifications: list[str] = Field(default_factory=list, max_length=100)
    source_url: HttpUrl | None = None
    source_checked_at: datetime | None = None
    company_info: str = Field(default="", max_length=5_000)
    company_info_source_url: HttpUrl | None = None
    company_info_checked_at: datetime | None = None
    company_info_status: Literal["verified", "unknown", "mismatch"] = "unknown"

    @field_validator("source_url", "company_info_source_url", mode="before")
    @classmethod
    def normalize_job_urls(cls, value: object) -> object:
        return _normalize_http_url_input(value)

    @field_validator("required_skills")
    @classmethod
    def clean_required_skills(cls, skills: list[str]) -> list[str]:
        cleaned: list[str] = []
        seen: set[str] = set()
        for skill in skills:
            skill = skill.strip()
            key = skill.casefold()
            if skill and key not in seen:
                cleaned.append(skill)
                seen.add(key)
        return cleaned

    @field_validator("required_qualifications", "preferred_qualifications")
    @classmethod
    def clean_qualifications(cls, qualifications: list[str]) -> list[str]:
        cleaned: list[str] = []
        seen: set[str] = set()
        for qualification in qualifications:
            qualification = qualification.strip()
            key = qualification.casefold()
            if qualification and key not in seen:
                cleaned.append(qualification)
                seen.add(key)
        return cleaned


class JobResponse(JobCreate):
    id: str


class AnalysisRequest(RequestModel):
    resume_id: str = Field(min_length=1, description="분석할 이력서 ID")
    job_id: str = Field(min_length=1, description="분석할 채용 공고 ID")


class AnalysisResponse(BaseModel):
    id: str
    resume_id: str
    job_id: str
    match_score: int = Field(ge=0, le=100, description="요구 역량 기준 매칭 점수")
    matched_skills: list[str]
    missing_skills: list[str]
    evidence: list["AnalysisEvidence"] = Field(default_factory=list)
    requirement_matches: list["RequirementMatch"] = Field(default_factory=list)
    recommendations: list[str]


class GapSeverity(str, Enum):
    MISSING = "missing"
    PARTIAL = "partial"


class FitDecision(str, Enum):
    STRONG_FIT = "strong_fit"
    CONDITIONAL_FIT = "conditional_fit"
    LOW_FIT = "low_fit"


class PassCriteria(BaseModel):
    required_skill_match_rate: float = Field(..., ge=0.0, le=100.0)
    minimum_passing_score: float = Field(..., ge=0.0, le=100.0)
    decision: FitDecision
    rationale: str = Field(..., min_length=1)


class StrengthItem(BaseModel):
    requirement: str = Field(..., min_length=1)
    resume_evidence: str = Field(..., min_length=1)
    alignment_reason: str = Field(..., min_length=1)


class SkillGapItem(BaseModel):
    gap_id: str = Field(..., pattern=r"^gap_[0-9]+$")
    skill_or_requirement: str = Field(..., min_length=1)
    severity: GapSeverity
    gap_detail: str = Field(..., min_length=1)


class ImprovementSuggestion(BaseModel):
    target_gap_id: str = Field(..., pattern=r"^gap_[0-9]+$")
    action_type: Literal["project", "resume_framing", "skill_acquisition", "proof_metric"]
    action_title: str = Field(..., min_length=1)
    concrete_guide: str = Field(..., min_length=1)


class InterviewSeed(BaseModel):
    focus_area: str = Field(..., min_length=1)
    question_angle: Literal["strength_verification", "gap_probe", "experience_depth"]
    intent: str = Field(..., min_length=1)


class MatchingAnalyzeRequest(RequestModel):
    job_url: str | None = None
    job_posting_text: str | None = None
    resume_text: str = Field(..., min_length=20)

    @model_validator(mode="after")
    def validate_job_source(self) -> "MatchingAnalyzeRequest":
        has_url = bool(self.job_url and self.job_url.strip())
        has_text = bool(self.job_posting_text and self.job_posting_text.strip())
        if not has_url and not has_text:
            raise ValueError("Either job_url or job_posting_text must be provided")
        return self


class CoverLetterAnalyzeRequest(RequestModel):
    job_text: str = Field(..., min_length=1, max_length=20_000)
    cover_letter_text: str = Field(..., min_length=1, max_length=20_000)


class CoverLetterImprovement(BaseModel):
    section_title: str = Field(..., min_length=1)
    job_requirement: str = Field(..., min_length=1)
    feedback: str = Field(..., min_length=1)
    suggested_revision: str = Field(..., min_length=1)


class CoverLetterAnalysisResult(BaseModel):
    overall_feedback: str = Field(..., min_length=1)
    strengths: list[str] = Field(default_factory=list)
    improvements: list[CoverLetterImprovement] = Field(default_factory=list)


class MatchingAnalysisResult(BaseModel):
    job_title: str = Field(..., min_length=1)
    overall_fit_score: float = Field(..., ge=0.0, le=100.0)
    pass_criteria: PassCriteria
    summary: str = Field(..., min_length=1)
    strengths: list[StrengthItem] = Field(default_factory=list)
    skill_gaps: list[SkillGapItem] = Field(default_factory=list)
    improvement_suggestions: list[ImprovementSuggestion] = Field(default_factory=list)
    interview_seeds: list[InterviewSeed] = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_gap_references(self) -> "MatchingAnalysisResult":
        valid_gap_ids = {gap.gap_id for gap in self.skill_gaps}
        for suggestion in self.improvement_suggestions:
            if suggestion.target_gap_id not in valid_gap_ids:
                raise ValueError(
                    f"Unknown target_gap_id '{suggestion.target_gap_id}' in improvement_suggestions"
                )
        return self


class AnalysisEvidence(BaseModel):
    skill: str
    source_section: str
    resume_evidence: str
    job_requirement: str


class RequirementMatch(BaseModel):
    criterion: str
    category: Literal[
        "required_skill", "required_qualification", "preferred_qualification"
    ]
    status: Literal["matched", "partial", "missing", "review"]
    evidence: list[str] = Field(default_factory=list)


AnalysisResponse.model_rebuild()


class UserCreate(RequestModel):
    email: str = Field(min_length=3, max_length=254)
    name: str = Field(min_length=1, max_length=100)
    username: str | None = Field(default=None, min_length=4, max_length=30)
    password: str = Field(min_length=10, max_length=200)

    @field_validator("email")
    @classmethod
    def validate_email(cls, email: str) -> str:
        if email.count("@") != 1 or any(char.isspace() for char in email):
            raise ValueError("올바른 이메일 주소를 입력해 주세요.")
        local, domain = email.rsplit("@", 1)
        if not local or "." not in domain or domain.startswith(".") or domain.endswith("."):
            raise ValueError("올바른 이메일 주소를 입력해 주세요.")
        return email.casefold()

    @field_validator("username")
    @classmethod
    def validate_username(cls, username: str | None) -> str | None:
        if username is None:
            return None
        username = username.strip()
        if not username:
            raise ValueError("아이디를 입력해 주세요.")
        if not all(char.isascii() and (char.isalnum() or char in "._-") for char in username):
            raise ValueError("아이디는 영문, 숫자, 점, 밑줄, 하이픈만 사용할 수 있습니다.")
        return username.casefold()


class LoginRequest(RequestModel):
    identifier: str | None = Field(default=None, min_length=1, max_length=254)
    email: str | None = Field(default=None, min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=200)

    @model_validator(mode="after")
    def require_identifier(self) -> "LoginRequest":
        if not (self.identifier or self.email):
            raise ValueError("아이디 또는 이메일을 입력해 주세요.")
        if self.identifier:
            self.identifier = self.identifier.casefold()
        if self.email:
            self.email = self.email.casefold()
        return self

    @property
    def login_identifier(self) -> str:
        return self.identifier or self.email or ""


class RecoveryByEmailRequest(RequestModel):
    email: str = Field(min_length=3, max_length=254)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, email: str) -> str:
        return UserCreate.validate_email(email)


class PasswordResetRequest(RequestModel):
    identifier: str = Field(min_length=1, max_length=254)

    @field_validator("identifier")
    @classmethod
    def normalize_identifier(cls, identifier: str) -> str:
        return identifier.casefold()


class PasswordResetConfirm(RequestModel):
    token: str = Field(min_length=32, max_length=200)
    new_password: str = Field(min_length=10, max_length=200)


class RecoveryResponse(BaseModel):
    message: str


class UserResponse(BaseModel):
    id: str
    email: str
    name: str
    username: str | None = None
    phone: str | None = None
    location: str | None = None
    birth_date: date | None = None
    photo_url: HttpUrl | None = None


class UserProfileUpdate(RequestModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    phone: str | None = Field(default=None, max_length=40)
    location: str | None = Field(default=None, max_length=150)
    birth_date: date | None = None
    photo_url: HttpUrl | None = None

    @model_validator(mode="after")
    def validate_changes(self) -> "UserProfileUpdate":
        if not self.model_fields_set:
            raise ValueError("수정할 프로필 항목을 하나 이상 입력해 주세요.")
        if "name" in self.model_fields_set and self.name is None:
            raise ValueError("이름에는 null을 사용할 수 없습니다.")
        return self


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_at: datetime
    user: UserResponse


ApplicationStage = Literal[
    "saved", "applied", "document_passed", "interview", "offer", "rejected", "withdrawn"
]
CompanyInfoStatus = Literal["verified", "unknown", "mismatch"]


class ApplicationCreate(RequestModel):
    job_id: str | None = Field(default=None, min_length=1, max_length=100)
    company: str = Field(min_length=1, max_length=150)
    title: str = Field(min_length=1, max_length=150)
    source_url: HttpUrl | None = None
    source_checked_at: datetime | None = None
    company_info_status: CompanyInfoStatus = "unknown"
    stage: ApplicationStage = "saved"
    applied_at: date | None = None
    deadline_at: date | None = None
    next_action: str | None = Field(default=None, max_length=500)
    next_action_at: date | None = None
    notes: str = Field(default="", max_length=5_000)


class ApplicationUpdate(RequestModel):
    job_id: str | None = Field(default=None, min_length=1, max_length=100)
    company: str | None = Field(default=None, min_length=1, max_length=150)
    title: str | None = Field(default=None, min_length=1, max_length=150)
    source_url: HttpUrl | None = None
    source_checked_at: datetime | None = None
    company_info_status: CompanyInfoStatus | None = None
    stage: ApplicationStage | None = None
    applied_at: date | None = None
    deadline_at: date | None = None
    next_action: str | None = Field(default=None, max_length=500)
    next_action_at: date | None = None
    notes: str | None = Field(default=None, max_length=5_000)

    @model_validator(mode="after")
    def require_non_nullable_fields(self) -> "ApplicationUpdate":
        for field in ("company", "title", "company_info_status", "stage", "notes"):
            if field in self.model_fields_set and getattr(self, field) is None:
                raise ValueError(f"{field} 필드에는 null을 사용할 수 없습니다.")
        return self


class ApplicationResponse(BaseModel):
    id: str
    user_id: str
    job_id: str | None
    company: str
    title: str
    source_url: str | None
    source_checked_at: datetime | None
    company_info_status: CompanyInfoStatus
    stage: ApplicationStage
    applied_at: date | None
    deadline_at: date | None
    next_action: str | None
    next_action_at: date | None
    notes: str
    created_at: datetime
    updated_at: datetime


class DocumentCreate(RequestModel):
    title: str = Field(min_length=1, max_length=200)
    content: str = Field(min_length=1, max_length=20_000)
    original_content: str | None = Field(default=None, max_length=20_000)
    revision_reason: str = Field(default="", max_length=2_000)


class DocumentUpdate(RequestModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    content: str | None = Field(default=None, min_length=1, max_length=20_000)
    revision_reason: str | None = Field(default=None, max_length=2_000)

    @model_validator(mode="after")
    def require_non_nullable_fields(self) -> "DocumentUpdate":
        for field in ("title", "content", "revision_reason"):
            if field in self.model_fields_set and getattr(self, field) is None:
                raise ValueError(f"{field} 필드에는 null을 사용할 수 없습니다.")
        return self


class DocumentResponse(BaseModel):
    id: str
    user_id: str
    title: str
    original_content: str
    content: str
    revision_reason: str
    created_at: datetime
    updated_at: datetime


class DocumentRevisionResponse(BaseModel):
    id: str
    document_id: str
    previous_content: str
    content: str
    reason: str
    created_at: datetime


InterviewMode = Literal["star", "competency", "follow_up"]


class InterviewQuestion(BaseModel):
    id: str
    prompt: str
    focus_skill: str | None = None
    follow_up_prompt: str


class InterviewAnswerFeedback(BaseModel):
    star_coverage: dict[str, bool] = Field(default_factory=dict)
    role_contribution_present: bool = False
    measurable_result_present: bool = False
    job_relevance: str = "unclear"
    clarity: str = "concise"
    suggestions: list[str] = Field(default_factory=list, max_length=8)
    notice: str = ""


class InterviewAnswer(RequestModel):
    question_id: str = Field(min_length=1, max_length=100)
    answer: str = Field(default="", max_length=5_000)
    follow_up_answer: str = Field(default="", max_length=5_000)
    follow_up_prompt: str | None = Field(default=None, max_length=500)
    feedback: InterviewAnswerFeedback | None = None


class InterviewCreate(RequestModel):
    job_id: str = Field(min_length=1, max_length=100)
    resume_id: str = Field(min_length=1, max_length=100)
    application_id: str | None = Field(default=None, min_length=1, max_length=100)
    mode: InterviewMode = "competency"


class InterviewUpdate(RequestModel):
    answers: list[InterviewAnswer] = Field(max_length=30)


class InterviewResponse(BaseModel):
    id: str
    user_id: str
    job_id: str | None
    resume_id: str | None
    application_id: str | None
    mode: InterviewMode
    questions: list[InterviewQuestion]
    answers: list[InterviewAnswer]
    created_at: datetime
    updated_at: datetime


class DashboardResponse(BaseModel):
    application_count: int
    stage_counts: dict[str, int]
    deadline_alerts: list[ApplicationResponse]
    upcoming_actions: list[ApplicationResponse]


class ComparisonRequest(RequestModel):
    resume_id: str = Field(min_length=1, max_length=100)
    job_ids: list[str] = Field(min_length=2, max_length=5)

    @field_validator("job_ids")
    @classmethod
    def validate_job_ids(cls, job_ids: list[str]) -> list[str]:
        if len(set(job_ids)) != len(job_ids):
            raise ValueError("비교할 공고 ID는 중복될 수 없습니다.")
        return job_ids


class JobComparison(BaseModel):
    job_id: str
    company: str
    title: str
    match_score: int
    matched_skills: list[str]
    missing_skills: list[str]
    recommendations: list[str]


class ComparisonResponse(BaseModel):
    resume_id: str
    comparisons: list[JobComparison]


class CoverLetterExtraSection(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    content: str = Field(default="", max_length=20_000)


class CoverLetterParseResponse(BaseModel):
    motivation: str = Field(default="", max_length=20_000, description="지원 동기")
    experience: str = Field(default="", max_length=20_000, description="직무 경험 및 역량")
    growth: str = Field(default="", max_length=20_000, description="성장과정")
    extra_sections: list[CoverLetterExtraSection] = Field(default_factory=list, max_length=30)


class CoverLetterProofreadRequest(RequestModel):
    section_key: str = Field(min_length=1, max_length=100)
    section_title: str = Field(min_length=1, max_length=200)
    content: str = Field(min_length=1, max_length=20_000)
    max_length: int | None = Field(default=None, ge=1, le=20_000)


class CoverLetterCorrectionItem(BaseModel):
    category: Literal["맞춤법", "띄어쓰기", "문장 표현"]
    original: str = Field(min_length=1)
    suggestion: str = Field(min_length=1)
    reason: str = Field(min_length=1)


class CoverLetterProofreadResponse(BaseModel):
    section_key: str
    section_title: str
    corrections: list[CoverLetterCorrectionItem] = Field(default_factory=list)
    polished_text: str
    char_count_with_spaces: int = Field(ge=0)
    char_count_without_spaces: int = Field(ge=0)
    is_within_limit: bool | None = None
