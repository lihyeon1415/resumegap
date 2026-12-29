from contextlib import asynccontextmanager
from pathlib import Path
import os
from uuid import UUID, uuid4

from dotenv import load_dotenv
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException as StarletteHTTPException

ROOT_DIR = Path(__file__).resolve().parents[2]
APP_DIR = Path(__file__).resolve().parent
BACKEND_DIR = APP_DIR.parent
PROJECT_DIR = BACKEND_DIR.parent
configured_frontend_dist = os.getenv("FRONTEND_DIST_DIR", "").strip()
frontend_dist_candidates = [
    Path(configured_frontend_dist) if configured_frontend_dist else None,
    PROJECT_DIR / "frontend-dist",
    PROJECT_DIR / "frontend" / "dist",
    BACKEND_DIR / "frontend-dist",
]
FRONTEND_DIST_DIR = next(
    (candidate for candidate in frontend_dist_candidates if candidate and candidate.is_dir()),
    PROJECT_DIR / "frontend-dist",
)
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
    template,
    trash,
    template,
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    initialize_database()
    yield


app = FastAPI(
    title="ResumeGap API",
    description="이력서와 공고 분석, 회원 데이터, 지원 현황, 자소서 및 면접 연습을 관리하는 API입니다.",
    version="0.1.0",
    lifespan=lifespan,
)

@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request, exc: RequestValidationError):
    safe_errors = []
    for err in exc.errors():
        cleaned = {
            k: (v.decode("utf-8", errors="replace") if isinstance(v, bytes) else v)
            for k, v in err.items()
        }
        safe_errors.append(cleaned)
    return JSONResponse(status_code=422, content={"detail": safe_errors})


default_cors_origins = ",".join(
    [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost",
        "http://localhost:80",
        "https://goodvibe-frontend.vercel.app",
    ]
)
cors_origins = [
    origin.strip()
    for origin in os.getenv("CORS_ORIGINS", default_cors_origins).split(",")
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
        is_https = request.url.scheme == "https"
        response.set_cookie(
            "resumegap_guest",
            session_id,
            max_age=24 * 60 * 60,
            httponly=True,
            samesite="none" if is_https else "lax",
            secure=is_https,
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
app.include_router(template.router)
app.include_router(cover_letter.router)


@app.get("/", tags=["root"])
def read_root():
    index_file = FRONTEND_DIST_DIR / "index.html"
    if index_file.is_file():
        return FileResponse(index_file)
    return {
        "name": "ResumeGap API",
        "status": "ok",
        "docs": "/docs",
        "health": "/health",
    }
app.include_router(stats.router, prefix="/api")
app.include_router(chat.router, prefix="/api")
app.include_router(trash.router, prefix="/api")

from fastapi import UploadFile, File, Form
from fastapi.responses import Response
from urllib.parse import quote
import json, base64
try:
    import fitz
except ImportError:
    fitz = None
from app.routers.template import build_filled_native_file, convert_file_via_soffice

@app.post("/api/resume/fill-native-template", tags=["Resume Template"])
async def direct_fill_native_template(
    file: UploadFile = File(...),
    resume_data: str = Form(...)
):
    parsed_data = json.loads(resume_data)
    raw_bytes = await file.read()
    output_bytes, out_filename, media_type = build_filled_native_file(
        file.filename or "resume_template.docx", raw_bytes, parsed_data
    )
    encoded_filename = quote(out_filename)
    suffix = Path(out_filename).suffix
    return Response(
        content=output_bytes,
        media_type=media_type,
        headers={
            "Content-Disposition": f"attachment; filename=\"filled_resume{suffix}\"; filename*=UTF-8''{encoded_filename}"
        },
    )

@app.post("/api/resume/parse-custom-template", tags=["Resume Template"])
async def direct_parse_custom_template(
    file: UploadFile = File(...),
    resume_data: str = Form(...)
):
    parsed_data = json.loads(resume_data)
    raw_bytes = await file.read()
    filename = file.filename or "resume_template.docx"

    filled_bytes, out_filename, _ = build_filled_native_file(filename, raw_bytes, parsed_data)
    filled_ext = Path(out_filename).suffix.lower()

    if filled_ext == ".pdf":
        pdf_bytes = filled_bytes
    else:
        pdf_bytes = convert_file_via_soffice(filled_bytes, filled_ext, "pdf")

    if fitz is None:
        raise HTTPException(status_code=503, detail="PDF 미리보기에 PyMuPDF 패키지(pymupdf)가 필요합니다.")
    pdf_doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    pages_b64 = []
    for page in pdf_doc:
        pix = page.get_pixmap(dpi=150)
        pages_b64.append(base64.b64encode(pix.tobytes("png")).decode("utf-8"))
    pdf_doc.close()

    return {"pages": pages_b64}


@app.get("/health", tags=["health"])
def health_check() -> dict[str, str]:
    return {"status": "ok"}


class SpaStaticFiles(StaticFiles):
    """Serve index.html for client-side routes while preserving real 404s."""

    async def get_response(self, path: str, scope):
        try:
            return await super().get_response(path, scope)
        except StarletteHTTPException as exc:
            # Unknown API endpoints and missing assets must remain 404s.
            if exc.status_code != 404 or path.startswith(("api/", "docs", "redoc")) or path.endswith((".js", ".css", ".png", ".jpg", ".jpeg", ".svg", ".ico", ".woff", ".woff2")):
                raise
            return await super().get_response("index.html", scope)


# When the frontend is bundled into the backend image, serve the Vite build
# from the same origin while keeping all API routes above this mount intact.
if FRONTEND_DIST_DIR.is_dir():
    app.mount(
        "/",
        SpaStaticFiles(directory=FRONTEND_DIST_DIR, html=True),
        name="frontend",
    )
