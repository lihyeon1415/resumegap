# 등록 API

기본 주소는 `http://localhost:8000/api`입니다. 회원 데이터는 SQLite 데이터베이스(`backend/resumegap.sqlite3`)에 저장되어 서버를 재시작해도 유지됩니다. 다른 파일을 사용하려면 서버 실행 환경에 `RESUMEGAP_DB_PATH`를 설정할 수 있습니다.

## 비회원과 회원 데이터

로그인하지 않은 요청도 이력서, 공고, 분석, 지원 현황, 자소서 초안, 면접 연습 API를 사용할 수 있습니다. 서버가 `resumegap_guest` 쿠키로 브라우저 세션을 구분하고 데이터는 메모리에만 보관하므로, 브라우저 세션이 바뀌거나 서버가 재시작되면 사라집니다. 브라우저에서는 `credentials: "include"`로 쿠키를 포함해 요청해야 합니다.

회원 데이터는 Bearer 토큰으로 인증하며 SQLite에 저장됩니다. 이력서, 공고, 분석 결과, 지원 현황, 자소서 초안과 면접 기록은 계정별로 분리됩니다.

## 회원 가입과 인증

- `POST /auth/register`: `{ "email", "name", "password" }`를 받아 계정을 만들고 Bearer 토큰을 반환합니다. 비밀번호는 10자 이상이어야 합니다.
- `POST /auth/login`: 이메일과 비밀번호로 로그인하고 Bearer 토큰을 반환합니다.
- `GET /auth/me`: 현재 계정을 조회합니다.
- `POST /auth/logout`: 현재 토큰을 폐기합니다.
- `POST /auth/recovery/username`: 가입 이메일로 아이디를 안내합니다.
- `POST /auth/password-reset/request`: 아이디 또는 이메일로 30분 유효 재설정 링크를 발송합니다.
- `POST /auth/password-reset/confirm`: 링크 토큰으로 비밀번호를 변경하고 기존 세션을 모두 폐기합니다.

아이디 안내와 비밀번호 재설정 메일은 `backend/.env`의 `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM`, `APP_PUBLIC_URL` 설정이 필요합니다. 재설정 토큰은 해시로만 저장하고 한 번 사용하거나 30분이 지나면 사용할 수 없습니다. 복구 응답은 계정 존재 여부를 화면에서 구분하지 않습니다.

인증이 필요한 요청에는 다음 헤더를 추가합니다.

```text
Authorization: Bearer <access_token>
```

토큰 유효 기간은 30일입니다. 이미 사용 중인 이메일로 가입하면 `409 Conflict`를 반환합니다.

## 이력서 등록

`POST /resumes`는 이력서를 등록하고 `201 Created`와 등록된 리소스를 반환합니다.

요청 본문:

```json
{
  "name": "홍길동",
  "summary": "백엔드 개발자",
  "content": "Python과 FastAPI를 사용해 서비스 API를 개발했습니다.",
  "skills": ["Python", "FastAPI", "SQL"],
  "sections": {
    "education": [],
    "experience": [],
    "projects": [
      {
        "name": "구직 서비스",
        "organization": "팀 프로젝트",
        "description": "채용 공고 매칭 기능 개발",
        "team_result": "팀으로 공고 매칭 기능을 완성",
        "personal_contribution": "FastAPI 매칭 API 구현",
        "skills": ["Python", "FastAPI"]
      }
    ],
    "certifications": [],
    "training": [],
    "activities": []
  }
}
```

응답 본문:

```json
{
  "id": "생성된 UUID",
  "name": "홍길동",
  "summary": "백엔드 개발자",
  "content": "Python과 FastAPI를 사용해 서비스 API를 개발했습니다.",
  "skills": ["Python", "FastAPI", "SQL"],
  "sections": {
    "education": [],
    "experience": [],
    "projects": [],
    "certifications": [],
    "training": [],
    "activities": []
  }
}
```

## 채용 공고 등록

`POST /jobs`는 채용 공고를 등록하고 `201 Created`와 등록된 리소스를 반환합니다.

요청 본문:

```json
{
  "company": "좋은회사",
  "title": "백엔드 개발자",
  "description": "서비스 API 개발 및 운영",
  "content": "원본 채용 공고 전문",
  "required_skills": ["Python", "FastAPI", "PostgreSQL"],
  "required_qualifications": ["Python 기반 API 개발 경험"],
  "preferred_qualifications": ["클라우드 운영 경험"],
  "source_url": null,
  "source_checked_at": null,
  "company_info": "",
  "company_info_source_url": null,
  "company_info_checked_at": null,
  "company_info_status": "unknown"
}
```

공고에는 공고 원문용 `source_url`, `source_checked_at`과 별도로 외부 기업 정보용 `company_info`, `company_info_source_url`, `company_info_checked_at`을 저장합니다. `company_info_status`는 `verified`, `unknown`, `mismatch` 중 하나이며 기본값은 `unknown`입니다.

응답 본문:

```json
{
  "id": "생성된 UUID",
  "company": "좋은회사",
  "title": "백엔드 개발자",
  "description": "서비스 API 개발 및 운영",
  "content": "원본 채용 공고 전문",
  "required_skills": ["Python", "FastAPI", "PostgreSQL"],
  "required_qualifications": ["Python 기반 API 개발 경험"],
  "preferred_qualifications": ["클라우드 운영 경험"],
  "source_url": null,
  "source_checked_at": null,
  "company_info": "",
  "company_info_source_url": null,
  "company_info_checked_at": null,
  "company_info_status": "unknown"
}
```

## 입력 규칙

- `name`, `company`, `title`은 공백만 입력할 수 없습니다.
- 문자열 앞뒤 공백은 제거됩니다.
- `skills`와 `required_skills`의 빈 값은 제거하고, 대소문자 기준 중복 항목은 첫 항목만 남깁니다.
- 정의되지 않은 요청 필드는 `422 Unprocessable Entity`로 거부합니다.
- ID 조회 경로는 `GET /resumes/{resume_id}`, `GET /jobs/{job_id}`입니다. 등록 목록은 각각 `GET /resumes`, `GET /jobs`에서 조회합니다.

## 매칭 분석 등록

`POST /analyses`는 저장된 이력서와 공고의 ID를 받아 매칭 결과를 계산하고 저장합니다. 응답은 `201 Created`이며, 생성된 분석 ID를 포함합니다.

요청 본문:

```json
{
  "resume_id": "등록된 이력서 UUID",
  "job_id": "등록된 공고 UUID"
}
```

이력서 또는 공고 ID를 찾을 수 없으면 `404 Not Found`를 반환합니다.

응답에는 적합도 점수(`match_score`), 매칭·부족 역량, 이력서에서 발췌한 근거(`evidence`), 보완 제안(`recommendations`)이 포함됩니다. 회원 분석 결과는 SQLite에 저장되고 비회원 분석은 브라우저 세션 메모리에 보관됩니다.

`match_score`는 공고의 `required_skills` 중 이력서 기술 목록과 일치한 비율입니다. 채용 합격 확률이 아닙니다. `requirement_matches`는 기술과 자격 요건별 상태(`matched`, `partial`, `missing`, `review`) 및 찾은 근거를 반환합니다. 숫자·자격·학위처럼 증빙 확인이 필요한 조건은 이력서에 문구가 있어도 `review`로 표시합니다.

응답 본문 예시:

```json
{
  "id": "생성된 분석 UUID",
  "resume_id": "등록된 이력서 UUID",
  "job_id": "등록된 공고 UUID",
  "match_score": 67,
  "matched_skills": ["Python", "FastAPI"],
  "missing_skills": ["PostgreSQL"],
  "evidence": [
    {
      "skill": "Python",
      "source_section": "content",
      "resume_evidence": "Python과 FastAPI를 사용해 서비스 API를 개발했습니다.",
      "job_requirement": "Python 기반 API 개발 경험"
    }
  ],
  "recommendations": ["PostgreSQL 역량을 보완하고 관련 경험을 이력서에 추가해 보세요."]
}
```

## 분석 결과 조회

`GET /analyses/{analysis_id}`는 저장된 분석 결과를 조회합니다. 해당 ID가 없으면 `404 Not Found`를 반환합니다.

## 자소서 채용 공고 맞춤 코칭

`POST /analyses/cover-letter`는 채용 공고 내용과 자소서 본문을 받아 공고 적합도, 강점, 문항별 개선 제안과 수정 예시를 반환합니다. 수정 예시는 원문에 없는 성과나 사실을 만들어내지 않도록 안내합니다.

요청 본문:

```json
{
  "job_text": "채용 공고 내용과 요구사항",
  "cover_letter_text": "분석할 자소서 본문"
}
```

## 지원 현황 관리

`POST /applications`로 지원 현황을 만들고, `GET /applications`와 `GET /applications/{application_id}`로 조회합니다. `PATCH /applications/{application_id}`로 지원 단계, 지원일, 마감일, 다음 할 일과 날짜, 메모를 수정하고 `DELETE /applications/{application_id}`로 삭제합니다.

지원 단계 값은 `saved`, `applied`, `document_passed`, `interview`, `offer`, `rejected`, `withdrawn`입니다. `company_info_status`는 공고 출처 확인에 `verified`, `unknown`, `mismatch`를 사용합니다. 예시:

```json
{
  "job_id": "등록한 공고 UUID 또는 null",
  "company": "좋은회사",
  "title": "백엔드 개발자",
  "source_url": "https://example.com/jobs/123",
  "source_checked_at": "2026-12-01T09:00:00Z",
  "company_info_status": "verified",
  "stage": "applied",
  "applied_at": "2026-12-01",
  "deadline_at": "2026-12-20",
  "next_action": "기술 면접 준비",
  "next_action_at": "2026-12-10",
  "notes": "채용 공고 원문과 회사 정보를 확인함"
}
```

## 이력서 조회

`GET /resumes/{resume_id}`는 등록된 이력서를 조회합니다. 해당 ID가 없으면 `404 Not Found`를 반환합니다.

## 이력서 제목 추천과 일반 진단

- `POST /resumes/suggest-title`: 작성 중인 직무·요약·기술·경력 정보를 바탕으로 이력서 제목 후보 3개를 반환합니다.
- `POST /resumes/diagnose`: 이력서의 입력 항목과 성과 근거를 확인해 구성 점수, 강점, 보완 제안을 반환합니다.
- `POST /resumes/extract`: PDF 또는 텍스트를 추출합니다. `OPENAI_API_KEY`가 설정되면 상세 추출을 요청하고, 키가 없으면 PDF 원문과 알려진 기술 키워드만 반환합니다. 스캔 이미지뿐인 PDF는 텍스트 추출되지 않습니다.

## 자소서 초안

- `POST /documents/coach`: 자소서 문항과 본문을 보내면 기본 맞춤법 규칙으로 확인한 교정 항목을 반환합니다. 문서 저장은 아래 CRUD API를 사용합니다.

- `POST /documents`: 초안을 저장합니다. `title`, `content`를 받고, 선택적으로 `original_content`, `revision_reason`을 받습니다. 원본을 생략하면 최초 `content`를 원본으로 보관합니다.
- `GET /documents`, `GET /documents/{document_id}`: 초안 목록 또는 한 건을 조회합니다.
- `PATCH /documents/{document_id}`: 제목, 수정 본문, 수정 이유를 갱신합니다. `original_content`는 보존됩니다.
- `GET /documents/{document_id}/revisions`: 원문과 각 수정본, 수정 이유의 이력을 조회합니다.
- `DELETE /documents/{document_id}`: 초안을 삭제합니다.

## 면접 연습

- `POST /interviews/{id}/feedback`: 질문 ID와 답변을 받아 STAR 구성·역할·수치 근거 피드백을 반환합니다. `OPENAI_API_KEY`가 있으면 AI 코칭을 사용하며, 키가 없으면 기본 기준 피드백을 반환합니다. 답변 저장은 `PATCH /interviews/{id}`로 합니다.
- `POST /interviews/question-preview`: 저장된 공고·이력서 ID가 있을 때 면접 세션을 만들지 않고 질문 미리보기를 반환합니다. 자료 없는 일반 질문 목록은 프론트엔드의 `/interview/questions`에서 볼 수 있습니다.

- `POST /interviews`: 저장된 `job_id`, `resume_id`를 모두 요구하고 연습 모드(`star`, `competency`, `follow_up`)를 받아 면접 세션과 첫 질문을 만듭니다. 소유하지 않거나 저장되지 않은 데이터 ID는 거부합니다.
- `POST /interviews/{id}/follow-up`: 답변을 바탕으로 다음 꼬리 질문을 만들고 사용된 방식(`ai` 또는 `rules`)을 반환합니다.
- `POST /interviews/{id}/next-question`: 저장된 공고·이력서·기존 대화를 바탕으로 질문 하나를 이어서 생성하고 세션에 저장합니다. 사용자가 면접을 끝낼 때까지 반복해서 호출할 수 있습니다.
- `POST /jobs/parse-attachment`: 공고 PDF/DOCX/TXT를 읽어 본문과 확인 가능한 회사명·직무명·URL을 자동 추출해 입력란 초안을 반환합니다. 추출한 정보는 사용자가 확인·수정한 뒤 저장합니다.
- `POST /jobs/attach`: 회원은 공고를 계정에 저장합니다. 비회원의 면접 첨부는 현재 면접에서만 임시 사용되며 회원 공고 목록에는 저장되지 않습니다. 파일 텍스트 추출 한도는 10MB입니다.
- `GET /jobs`: 회원은 저장 공고 목록을 받고, 비회원은 빈 목록을 받습니다. 비회원 임시 공고는 현재 작업에서 ID로만 사용합니다.
- `POST /jobs`: 회원은 공고를 계정에 저장합니다. 비회원은 분석 등 현재 요청 흐름에 필요한 임시 레코드로만 사용할 수 있습니다.
- `GET /resumes`: 회원은 저장 이력서 목록을 받고, 비회원은 빈 목록을 받습니다. 비회원 이력서 첨부는 현재 작업용으로만 임시 사용됩니다.
- `POST /resumes`: 회원은 이력서를 계정에 저장합니다. 비회원 생성 데이터는 현재 분석·면접 작업에서만 사용하고 저장 목록에 노출하지 않습니다.
- `GET /interviews`, `GET /interviews/{interview_id}`: 세션 목록 또는 한 건을 조회합니다. `?application_id=...`를 지정하면 같은 지원 건의 연습 기록을 모아 비교할 수 있습니다.
- `PATCH /interviews/{interview_id}`: 질문 ID에 연결된 답변, 생성된 꼬리 질문, 후속 답변과 피드백을 저장합니다.
- `DELETE /interviews/{interview_id}`: 연습 기록을 삭제합니다.

답변 본문 예시:

```json
{
  "answers": [
    {
      "question_id": "질문 UUID",
      "answer": "문제를 해결한 상황과 결과",
      "follow_up_answer": "제가 맡은 역할과 기여 내용"
    }
  ]
}
```

## 마이페이지 요약

`GET /dashboard?within_days=7`은 지원 건수와 단계별 건수, 마감 임박 공고, 예정된 다음 할 일을 반환합니다. 기간은 1~30일로 지정할 수 있고, 이미 지난 마감일과 할 일도 알림 목록에 포함됩니다. 로그인 후 마이페이지를 열 때 이 API를 호출해 임박한 일정을 표시할 수 있습니다.

## 홈 사용 기록 집계

`GET /stats`는 이력서·공고·분석·자소서·면접의 저장 건수와 등록 기업 수만 반환합니다. 문서나 계정 정보는 노출하지 않습니다. 회원 데이터와 현재 브라우저의 게스트 세션 기록을 합산합니다.

## 채용 공고 비교

`POST /comparisons`에 이력서 ID와 비교할 공고 ID 2~5개를 보내면 공고별 적합도, 매칭 역량, 부족한 역량, 보완 제안을 한 번에 반환합니다. 비교 결과는 요청 시 계산하며 별도 저장하지 않습니다.

개발 서버 실행은 `backend` 디렉터리에서 `uvicorn app.main:app --reload`를 사용합니다. Swagger UI는 `/docs`에서 확인할 수 있습니다.
