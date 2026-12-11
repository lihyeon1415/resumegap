import os
import io
import uuid
import json
import base64
import shutil
import zipfile
import subprocess
import xml.etree.ElementTree as ET
from pathlib import Path
from fastapi import APIRouter, UploadFile, File, Form, HTTPException
from fastapi.responses import Response
import docx
from docx.shared import Mm
from docx.oxml.ns import qn
from docx.text.paragraph import Paragraph
import openpyxl
import fitz  # PyMuPDF

try:
    from openai import OpenAI
except ImportError:
    OpenAI = None

router = APIRouter(prefix="/api/resume", tags=["Resume Template"])

TEMP_DIR = Path("temp_templates")
TEMP_DIR.mkdir(parents=True, exist_ok=True)


def get_soffice_path() -> str:
    soffice_cmd = shutil.which("soffice")
    if soffice_cmd:
        return soffice_cmd

    win_paths = [
        r"C:\Program Files\LibreOffice\program\soffice.exe",
        r"C:\Program Files (x86)\LibreOffice\program\soffice.exe",
    ]
    for path in win_paths:
        if os.path.exists(path):
            return path

    raise FileNotFoundError("LibreOffice가 설치되어 있지 않습니다.")


def convert_file_via_soffice(raw_bytes: bytes, src_ext: str, target_ext: str) -> bytes:
    """LibreOffice를 이용해 파일 포맷을 변환합니다 (.doc->.docx, .docx->.pdf 등)."""
    uid = uuid.uuid4().hex
    src_path = TEMP_DIR / f"{uid}{src_ext}"
    out_path = TEMP_DIR / f"{uid}.{target_ext}"
    src_path.write_bytes(raw_bytes)

    try:
        soffice_exe = get_soffice_path()
        subprocess.run(
            [
                soffice_exe,
                "--headless",
                "--convert-to",
                target_ext,
                "--outdir",
                str(TEMP_DIR),
                str(src_path),
            ],
            check=True,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
        )
        if not out_path.exists():
            raise FileNotFoundError(f"{target_ext} 변환 실패")
        return out_path.read_bytes()
    finally:
        if src_path.exists():
            src_path.unlink(missing_ok=True)
        if out_path.exists():
            out_path.unlink(missing_ok=True)


def get_all_xml_roots(doc) -> list:
    roots = [(doc.element.body, doc.part)]
    for section in doc.sections:
        for hdr in [section.header, section.first_page_header, section.even_page_header]:
            if hdr and hdr._element is not None:
                roots.append((hdr._element, hdr.part))
        for ftr in [section.footer, section.first_page_footer, section.even_page_footer]:
            if ftr and ftr._element is not None:
                roots.append((ftr._element, ftr.part))
    return roots


def insert_or_replace_docx_photo(doc, photo_data_url: str):
    """하단 아이콘(3KB 미만)은 건드리지 않고 상단 프로필 사진 1개만 교체/삽입합니다."""
    if not photo_data_url or not photo_data_url.startswith("data:image"):
        return
    try:
        _, b64_data = photo_data_url.split(",", 1)
        img_bytes = base64.b64decode(b64_data)

        for blip in doc.element.body.iter(qn("a:blip")):
            r_id = blip.get(qn("r:embed"))
            if r_id and r_id in doc.part.related_parts:
                part = doc.part.related_parts[r_id]
                if len(part._blob) > 3000:
                    part._blob = img_bytes
                    return

        for root_el, _ in get_all_xml_roots(doc):
            for p_el in root_el.iter(qn("w:p")):
                full_txt = "".join(t.text or "" for t in p_el.iter(qn("w:t"))).strip().replace(" ", "")
                if full_txt in ["사진", "사진3X4", "사진3x4", "3X4", "3x4", "증명사진"]:
                    p_obj = Paragraph(p_el, doc)
                    for r in p_obj.runs:
                        r.text = ""
                    run = p_obj.add_run()
                    run.add_picture(io.BytesIO(img_bytes), width=Mm(27), height=Mm(35))
                    return
    except Exception as e:
        print(f"[Photo Insert Skipped] {e}")


def clear_sdt_placeholder_flags(doc):
    for root_el, _ in get_all_xml_roots(doc):
        for sdt_pr in root_el.iter(qn("w:sdtPr")):
            plc = sdt_pr.find(qn("w:showingPlcHdr"))
            if plc is not None:
                sdt_pr.remove(plc)


def iter_runs_in_paragraph_excluding_nested_txbx(p_el):
    def _walk(node):
        for child in node:
            if child.tag == qn("w:txbxContent"):
                continue
            if child.tag == qn("w:r"):
                yield child
            else:
                yield from _walk(child)

    yield from _walk(p_el)


def get_visual_style_key(r_el) -> tuple:
    """언어 태그 차이는 무시하고, 실제 눈에 보이는 글자 크기(sz)·굵기(b)·색상(color)만 추출합니다."""
    rPr = r_el.find(qn("w:rPr"))
    if rPr is None:
        return (None, False, None)
    sz_el = rPr.find(qn("w:sz"))
    sz = sz_el.get(qn("w:val")) if sz_el is not None else None
    b_el = rPr.find(qn("w:b"))
    is_bold = b_el is not None and b_el.get(qn("w:val")) != "0"
    color_el = rPr.find(qn("w:color"))
    color = color_el.get(qn("w:val")) if color_el is not None else None
    return (sz, is_bold, color)


def extract_line_segments(doc) -> list[dict]:
    """
    단어가 한 글자씩 쪼개지지 않으면서도,
    제목 라벨(굵고 큰 글씨)과 작성 예시(작은 본문 글씨)는 별도 슬롯으로 분리합니다.
    """
    segments = []
    for root_el, _ in get_all_xml_roots(doc):
        for p_el in root_el.iter(qn("w:p")):
            current_runs = []
            current_style = None

            for r_el in iter_runs_in_paragraph_excluding_nested_txbx(p_el):
                has_break = (
                    r_el.find(qn("w:br")) is not None
                    or r_el.find(qn("w:tab")) is not None
                    or r_el.find(qn("w:drawing")) is not None
                    or r_el.find(qn("w:pict")) is not None
                )
                t_els = r_el.findall(qn("w:t"))
                text_val = "".join(t.text or "" for t in t_els)

                if has_break:
                    if text_val:
                        current_runs.append({"r_el": r_el, "t_els": t_els, "text": text_val})
                    if current_runs:
                        segments.append({"runs": current_runs, "text": "".join(x["text"] for x in current_runs)})
                        current_runs = []
                        current_style = None
                    continue

                if t_els:
                    style_key = get_visual_style_key(r_el)
                    if current_style is not None and style_key != current_style and current_runs:
                        segments.append({"runs": current_runs, "text": "".join(x["text"] for x in current_runs)})
                        current_runs = []
                    current_runs.append({"r_el": r_el, "t_els": t_els, "text": text_val})
                    current_style = style_key

            if current_runs:
                segments.append({"runs": current_runs, "text": "".join(x["text"] for x in current_runs)})

    return segments


def apply_text_to_segment(seg: dict, new_text: str):
    runs = seg["runs"]
    if not runs:
        return

    target_run = runs[0]
    for r in runs:
        if r["text"].strip():
            target_run = r
            break

    for r in runs:
        t_els = r["t_els"]
        if not t_els:
            continue
        if r is target_run:
            t_els[0].text = new_text
            for extra_t in t_els[1:]:
                extra_t.text = ""
        else:
            for t in t_els:
                t.text = ""


def ai_map_segments(slots: dict, resume_data: dict) -> dict:
    """제목 라벨 슬롯은 절대 건드리지 않고, 작성 예시 슬롯 위치에만 지원자 정보를 입력합니다."""
    api_key = os.getenv("OPENAI_API_KEY")
    if not api_key or not OpenAI or not slots:
        return {}

    clean_resume = json.loads(json.dumps(resume_data))
    if clean_resume.get("profile", {}).get("photo"):
        clean_resume["profile"]["photo"] = "(첨부됨)"

    client = OpenAI(api_key=api_key)
    prompt = (
        "너는 기업 입사지원서 원본 양식에서 '작성 예시'가 적힌 슬롯 위치에 [지원자 이력서 데이터]를 정확히 기입하는 전문가다.\n"
        "아래 [원본 양식 슬롯 목록]에는 '제목/라벨 슬롯'과 '작성 예시 슬롯'이 순서대로 나열되어 있다.\n\n"
        "절대 규칙:\n"
        "1. [제목/라벨 슬롯 절대 수정 금지]:\n"
        "   - 'Date of birth', 'Phone', 'Email', 'Address', 'Language', 'Link', 'Experience', 'Education', 'Skills', 'Certificate', '프로필', '학력사항', '경력사항', '보유스킬', '주요 프로젝트', '자격사항', '이름', '주소', '이메일', '연락처', '웹사이트', '[연봉]', '[주요 수행 프로젝트]' 같은 제목/라벨 슬롯 ID는 절대 반환 JSON에 포함하지 마라.\n"
        "   - 절대 제목 슬롯 뒤에 내용을 이어 붙이지 마라(예: 'Date of birth1997.07.14' 금지). 반드시 그 다음 슬롯인 작성 예시 슬롯('1990.03.20')의 ID에 '1997.07.14'만 넣어라.\n\n"
        "2. [작성 예시 슬롯 위치에 실제 데이터 기입]:\n"
        "   - 'YOUR NAME' / '홍길동' -> 성명('조형래')\n"
        "   - 'Write something about yourself' -> 희망직무 또는 1줄 소개('설계 직무 지원자 조형래입니다.')\n"
        "   - '1990.03.20' -> 생년월일('1997.07.14')\n"
        "   - '+82 10-0000-0000' / '010-0000-0000' -> 연락처('010-7159-8148')\n"
        "   - 'email@address.com' / 'jobkorea@jobkorea.co.kr' -> 이메일('jj8148@naver.com')\n"
        "   - '43, Digital-ro 34-gil...' / '서울특별시 서초구...' -> 주소('경기도 수원시 권선구 탑동')\n"
        "   - 직위 예시('Web Designer') -> 직위('사원'), 회사/기간 예시('| Saramin HR | 2018.11 ~ 2020.05') -> ' | 에이테크솔루션 | 2020.01 ~ 2022.07'\n"
        "   - 세부 업무 예시('Web/Mobile Service UI Design') -> 담당업무('금형 설계')\n"
        "   - 학력 예시 슬롯들 -> 지원자 학력(educations) 순서대로 기입\n\n"
        "3. [남는 가짜 작성 예시 문구 삭제]:\n"
        "   - 지원자 데이터에 해당 내용이 없는 나머지 작성 예시 문구('Producing major tasks and performance.', 'Developing a back office...', 'Shopping mall operation...', 'Job Title, Company Name', 'https://-.com', 'Korean' 등)는 빈 문자열(\"\")로 비워라. 단, '1)', '2)', '3)' 같은 번호 틀만 단독 슬롯이면 유지해라.\n\n"
        "수정할 '작성 예시 슬롯 ID'와 새 텍스트만 JSON 객체({\"슬롯ID\": \"새 텍스트\"})로 반환해라.\n\n"
        f"[지원자 이력서 데이터]\n{json.dumps(clean_resume, ensure_ascii=False)}\n\n"
        f"[원본 양식 슬롯 목록]\n{json.dumps(slots, ensure_ascii=False)}"
    )

    res = client.chat.completions.create(
        model="gpt-6-luna",
        messages=[{"role": "user", "content": prompt}],
        response_format={"type": "json_object"},
        temperature=0.05,
    )
    return json.loads(res.choices[0].message.content or "{}")

def fill_native_docx(file_bytes: bytes, resume_data: dict) -> bytes:
    doc = docx.Document(io.BytesIO(file_bytes))

    photo = resume_data.get("profile", {}).get("photo", "")
    insert_or_replace_docx_photo(doc, photo)

    segments = extract_line_segments(doc)
    slots = {}
    seg_map = {}

    for idx, seg in enumerate(segments):
        txt = seg["text"].strip()
        if txt and txt not in ["사진", "사진 3X4", "3X4"]:
            slot_id = f"s_{idx}"
            slots[slot_id] = seg["text"]
            seg_map[slot_id] = seg

    mapped = ai_map_segments(slots, resume_data)
    for slot_id, new_val in mapped.items():
        if slot_id in seg_map:
            apply_text_to_segment(seg_map[slot_id], str(new_val))

    clear_sdt_placeholder_flags(doc)

    out_stream = io.BytesIO()
    doc.save(out_stream)
    return out_stream.getvalue()


def fill_native_xlsx(file_bytes: bytes, resume_data: dict) -> bytes:
    wb = openpyxl.load_workbook(io.BytesIO(file_bytes))
    sheet = wb.active

    slots = {}
    for row in sheet.iter_rows(max_row=80, max_col=25):
        for cell in row:
            if cell.value is not None and str(cell.value).strip():
                slots[cell.coordinate] = str(cell.value).strip()

    mapped = ai_map_segments(slots, resume_data)
    for coord, new_val in mapped.items():
        try:
            sheet[coord].value = new_val
        except Exception:
            pass

    out_stream = io.BytesIO()
    wb.save(out_stream)
    return out_stream.getvalue()


def fill_native_hwpx(file_bytes: bytes, resume_data: dict) -> bytes:
    in_zip = zipfile.ZipFile(io.BytesIO(file_bytes), "r")
    out_buf = io.BytesIO()
    out_zip = zipfile.ZipFile(out_buf, "w", zipfile.ZIP_DEFLATED)

    for item in in_zip.infolist():
        data = in_zip.read(item.filename)
        if item.filename.startswith("Contents/section") and item.filename.endswith(".xml"):
            root = ET.fromstring(data)
            slots = {}
            t_nodes = {}
            for idx, el in enumerate(root.iter()):
                if el.tag.endswith("}t") and el.text and el.text.strip():
                    sid = f"h_{idx}"
                    slots[sid] = el.text
                    t_nodes[sid] = el

            mapped = ai_map_segments(slots, resume_data)
            for sid, new_val in mapped.items():
                if sid in t_nodes:
                    t_nodes[sid].text = str(new_val)

            data = ET.tostring(root, encoding="utf-8", xml_declaration=True)
        out_zip.writestr(item, data)

    in_zip.close()
    out_zip.close()
    return out_buf.getvalue()


def build_filled_native_file(filename: str, raw_bytes: bytes, parsed_data: dict) -> tuple[bytes, str, str]:
    """모든 확장자의 기업 양식을 실제 작성된 바이트 데이터, 출력 파일명, MIME 타입으로 반환합니다."""
    stem = Path(filename or "resume").stem
    ext = Path(filename or ".docx").suffix.lower()

    if ext in [".doc", ".rtf", ".odt"]:
        modern_bytes = convert_file_via_soffice(raw_bytes, ext, "docx")
        output_bytes = fill_native_docx(modern_bytes, parsed_data)
        return output_bytes, f"filled_{stem}.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"

    if ext == ".docx":
        output_bytes = fill_native_docx(raw_bytes, parsed_data)
        return output_bytes, f"filled_{filename}", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"

    if ext == ".xls":
        modern_bytes = convert_file_via_soffice(raw_bytes, ext, "xlsx")
        output_bytes = fill_native_xlsx(modern_bytes, parsed_data)
        return output_bytes, f"filled_{stem}.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

    if ext == ".xlsx":
        output_bytes = fill_native_xlsx(raw_bytes, parsed_data)
        return output_bytes, f"filled_{filename}", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

    if ext == ".hwpx":
        output_bytes = fill_native_hwpx(raw_bytes, parsed_data)
        return output_bytes, f"filled_{filename}", "application/haansofthwpx"

    return raw_bytes, f"filled_{filename}", "application/octet-stream"


@router.post("/fill-native-template")
async def fill_native_template(
    file: UploadFile = File(...),
    resume_data: str = Form(...)
):
    """작성된 기업 양식 원본 확장자 파일을 그대로 다운로드합니다."""
    try:
        parsed_data = json.loads(resume_data)
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="유효하지 않은 이력서 데이터입니다.")

    raw_bytes = await file.read()
    try:
        output_bytes, out_filename, media_type = build_filled_native_file(
            file.filename or "resume_template.docx", raw_bytes, parsed_data
        )
        return Response(
            content=output_bytes,
            media_type=media_type,
            headers={"Content-Disposition": f'attachment; filename="{out_filename}"'},
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"원본 양식 작성 중 오류 발생: {str(e)}")


@router.post("/parse-custom-template")
async def parse_custom_template(
    file: UploadFile = File(...),
    resume_data: str = Form(...)
):
    """
    미리보기와 실제 다운로드 파일이 100% 일치하도록,
    실제로 작성된 원본 양식 파일을 렌더링한 페이지 이미지를 반환합니다.
    """
    try:
        parsed_data = json.loads(resume_data)
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="유효하지 않은 이력서 데이터입니다.")

    raw_bytes = await file.read()
    filename = file.filename or "resume_template.docx"

    try:
        filled_bytes, out_filename, _ = build_filled_native_file(filename, raw_bytes, parsed_data)
        filled_ext = Path(out_filename).suffix.lower()

        if filled_ext == ".pdf":
            pdf_bytes = filled_bytes
        else:
            pdf_bytes = convert_file_via_soffice(filled_bytes, filled_ext, "pdf")

        pdf_doc = fitz.open(stream=pdf_bytes, filetype="pdf")
        pages_b64 = []
        for page in pdf_doc:
            pix = page.get_pixmap(dpi=150)
            pages_b64.append(base64.b64encode(pix.tobytes("png")).decode("utf-8"))
        pdf_doc.close()

        return {"pages": pages_b64}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"실제 양식 미리보기 생성 중 오류 발생: {str(e)}")
