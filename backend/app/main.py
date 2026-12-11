from contextlib import asynccontextmanager
from pathlib import Path
import os
from uuid import UUID, uuid4

from dotenv import load_dotenv
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

ROOT_DIR = Path(__file__).resolve().parents[2]
BACKEND_DIR = Path(__file__).resolve().parents[1]
load_dotenv(ROOT_DIR / ".env", override=False)
load_dotenv(BACKEND_DIR / ".env", override=False)

from app import guest_store
from app.database import initialize_database
from app.routers import (
    analyses,
    applications,
    auth,
    chat,
    comparisons,
    cover_letter,
    dashboard,
    documents,
    interviews,
    jobs,
    resumes,
    stats,
    trash,
    template,
)

@asynccontextmanager
async def lifespan(_: FastAPI):
    initialize_database()
    yield


app = FastAPI(
    title="ResumeGap API",
    description="이력서와 공고 분석, 회원 데이터, 지원 현황, 자소서 및 면접 연습을 관리하는 API입니다.",
    version="0.1.0",
    lifespan=lifespan,
)
app.include_router(template.router)

cors_origins = [
    origin.strip()
    for origin in os.getenv(
        "CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173",
    ).split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def guest_session(request: Request, call_next):
    cookie_value = request.cookies.get("resumegap_guest")
    try:
        session_id = str(UUID(cookie_value)) if cookie_value else str(uuid4())
        should_set_cookie = cookie_value != session_id
    except ValueError:
        session_id = str(uuid4())
        should_set_cookie = True
    request.state.guest_id = session_id
    guest_store.touch(session_id)
    response = await call_next(request)
    if should_set_cookie:
        response.set_cookie(
            "resumegap_guest",
            session_id,
            max_age=24 * 60 * 60,
            httponly=True,
            samesite="lax",
            secure=False,
        )
    return response


app.include_router(resumes.router, prefix="/api")
app.include_router(jobs.router, prefix="/api")
app.include_router(analyses.router, prefix="/api")
app.include_router(auth.router, prefix="/api")
app.include_router(applications.router, prefix="/api")
app.include_router(documents.router, prefix="/api")
app.include_router(interviews.router, prefix="/api")
app.include_router(dashboard.router, prefix="/api")
app.include_router(comparisons.router, prefix="/api")
app.include_router(cover_letter.router)


@app.get("/", tags=["root"])
def read_root() -> dict[str, str]:
    return {
        "name": "ResumeGap API",
        "status": "ok",
        "docs": "/docs",
        "health": "/health",
    }
app.include_router(stats.router, prefix="/api")
app.include_router(chat.router, prefix="/api")
app.include_router(trash.router, prefix="/api")


@app.get("/health", tags=["health"])
def health_check() -> dict[str, str]:
    return {"status": "ok"}
