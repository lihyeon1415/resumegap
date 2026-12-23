import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import PptxGenJS from "pptxgenjs";
import sharp from "sharp";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const presentationDir = path.resolve(scriptDir, "..");
const buildDir = path.join(presentationDir, ".presentation-build");
const finalPath = path.join(presentationDir, "goodvibe_al_커리어코치_프로젝트발표_웹시연.pptx");
const pptx = new PptxGenJS();
pptx.layout = "LAYOUT_WIDE";
pptx.author = "goodvibe AI 팀";
pptx.subject = "goodvibe AI 커리어 코치 프로젝트 발표";
pptx.title = "goodvibe AI 커리어 코치";
pptx.company = "goodvibe AI";
const fontFamily = "Malgun Gothic";
pptx.theme = {
  headFontFace: fontFamily,
  bodyFontFace: fontFamily,
  lang: "ko-KR",
};
const C = {
  navy: "#102D2B",
  ink: "#203A37",
  orange: "#71851F",
  orangePale: "#EEF3D8",
  bluePale: "#EDF3F2",
  paper: "#FAFBF7",
  gray: "#53635F",
  gray2: "#7A8782",
  line: "#D8E0DB",
  white: "#FFFFFF",
  green: "#0A8068",
  greenPale: "#E5F3ED",
  yellowPale: "#F3F5E8",
  purplePale: "#EEF0F4",
};

const presentation = {
  slides: {
    items: [],
    add() {
      const slide = pptx.addSlide();
      slide._previewElements = [];
      slide._previewBackground = C.paper;
      this.items.push(slide);
      return slide;
    },
  },
};

const toInches = (value) => value / 96;
const toHex = (value) => (value || "#000000").replace("#", "");
const previewColor = (value) => `#${toHex(value)}`;

function addRect(slide, name, left, top, width, height, fill, lineFill = "none", lineWidth = 0) {
  slide._previewElements.push({ type: "rect", name, left, top, width, height, fill, lineFill, lineWidth });
  return slide.addShape(pptx.ShapeType.rect, {
    x: toInches(left), y: toInches(top), w: toInches(width), h: toInches(height),
    fill: { color: toHex(fill) },
    line: { color: toHex(lineFill === "none" ? fill : lineFill), transparency: lineFill === "none" || lineWidth === 0 ? 100 : 0, width: lineWidth * 0.75 },
    objectName: name,
  });
}

function addText(slide, name, text, left, top, width, height, options = {}) {
  slide._previewElements.push({ type: "text", name, text, left, top, width, height, options: { ...options } });
  return slide.addText(text, {
    x: toInches(left), y: toInches(top), w: toInches(width), h: toInches(height),
    fontFace: fontFamily,
    fontSize: Number.parseFloat(options.fontSize || "17pt"),
    color: toHex(options.color || C.ink),
    bold: options.bold || false,
    align: options.alignment || "left",
    valign: options.verticalAlignment === "top" ? "top" : "mid",
    margin: 0,
    breakLine: false,
    fit: "shrink",
    paraSpaceAfterPt: 0,
    ...(options.hyperlink ? { hyperlink: options.hyperlink } : {}),
    objectName: name,
  });
}

function addLabel(slide, name, text, left, top, width, fill = C.orangePale, color = C.orange) {
  addRect(slide, `${name}-fill`, left, top, width, 31, fill);
  addText(slide, name, text, left + 10, top, width - 20, 31, {
    fontSize: "11.5pt",
    bold: true,
    color,
    alignment: "center",
  });
}

function addNotes(slide, cues) {
  slide.addNotes(cues.join("\n\n"));
}

function bodySlide(title, subtitle) {
  const slide = presentation.slides.add();
  slide._previewBackground = C.paper;
  slide.background = { color: toHex(C.paper) };
  addRect(slide, "header-brand-mark", 72, 22, 7, 16, C.orange);
  addText(slide, "header-brand", "GOODVIBE AI  /  CAREER COACH", 90, 18, 360, 24, { fontSize: "9.5pt", bold: true, color: C.green });
  addText(slide, "slide-title", title, 72, 54, 1136, 54, { fontSize: "28pt", bold: true, color: C.navy });
  addText(slide, "slide-subtitle", subtitle, 72, 111, 1136, 34, { fontSize: "14pt", color: C.gray });
  addRect(slide, "title-accent", 72, 157, 68, 5, C.orange);
  addRect(slide, "footer-rule", 72, 656, 1136, 1, C.line);
  addText(slide, "footer-brand", "goodvibe AI · 커리어 코치", 72, 666, 420, 22, { fontSize: "9.5pt", color: C.gray2 });
  addText(slide, "slide-number", String(presentation.slides.items.length).padStart(2, "0"), 1172, 666, 36, 22, { fontSize: "10pt", bold: true, color: C.green, alignment: "right" });
  return slide;
}

function flowStep(slide, index, title, detail, left, top, width = 190) {
  addRect(slide, `step-${index}-surface`, left, top, width, 112, C.white, C.line, 1);
  addRect(slide, `step-${index}-number`, left, top, 42, 42, C.orange);
  addText(slide, `step-${index}-number-text`, String(index), left, top, 42, 42, {
    fontSize: "17pt", bold: true, color: C.white, alignment: "center",
  });
  addText(slide, `step-${index}-title`, title, left + 16, top + 51, width - 32, 29, {
    fontSize: "17pt", bold: true, color: C.navy,
  });
  addText(slide, `step-${index}-detail`, detail, left + 16, top + 81, width - 32, 24, {
    fontSize: "11.5pt", color: C.gray,
  });
}

// Cover
{
  const slide = presentation.slides.add();
  slide._previewBackground = C.navy;
  slide.background = { color: toHex(C.navy) };
  addRect(slide, "cover-top-rule", 0, 0, 1280, 10, "#C9E548");
  addRect(slide, "cover-side-panel", 700, 0, 580, 720, "#173E39");
  addText(slide, "cover-kicker", "서비스 기획 발표", 76, 92, 310, 30, {
    fontSize: "14pt", bold: true, color: "#D5EB71",
  });
  addText(slide, "cover-title", "goodvibe AI 커리어 코치", 72, 155, 590, 84, {
    fontSize: "48pt", bold: true, color: C.white,
  });
  addText(slide, "cover-subtitle", "커리어 코치", 76, 255, 590, 55, {
    fontSize: "28pt", bold: true, color: C.white,
  });
  addText(slide, "cover-description", "이력서와 채용 공고를 연결해 지원 준비를 돕습니다", 78, 326, 560, 52, {
    fontSize: "17pt", color: "#C5D5CE",
  });
  addRect(slide, "cover-left-accent", 76, 418, 5, 108, "#C9E548");
  addText(slide, "cover-purpose", "공고의 요구와 내 경험을 연결하고\n다음 준비를 구체적으로 안내합니다", 98, 416, 500, 116, {
    fontSize: "21pt", color: C.white, bold: true,
  });

  addRect(slide, "cover-experience-box", 740, 155, 190, 76, C.white, C.line, 1);
  addText(slide, "cover-experience", "내 경험", 750, 155, 170, 76, { fontSize: "19pt", bold: true, color: C.navy, alignment: "center" });
  addRect(slide, "cover-plus-box", 947, 155, 42, 76, "#D5EB71");
  addText(slide, "cover-plus", "+", 947, 155, 42, 76, { fontSize: "26pt", bold: true, color: C.navy, alignment: "center" });
  addRect(slide, "cover-job-box", 1006, 155, 190, 76, C.white, C.line, 1);
  addText(slide, "cover-job", "채용 공고", 1016, 155, 170, 76, { fontSize: "19pt", bold: true, color: C.navy, alignment: "center" });
  addRect(slide, "cover-left-line", 835, 231, 2, 57, "#C9E548");
  addRect(slide, "cover-right-line", 1101, 231, 2, 57, "#C9E548");
  addRect(slide, "cover-join-line", 835, 286, 268, 2, "#C9E548");
  addRect(slide, "cover-down-line", 968, 288, 2, 40, "#C9E548");
  addRect(slide, "cover-match-box", 842, 328, 254, 78, "#C9E548");
  addText(slide, "cover-match", "요구 조건별 매칭", 856, 328, 226, 78, { fontSize: "19pt", bold: true, color: C.navy, alignment: "center" });
  addRect(slide, "cover-output-rule", 968, 406, 2, 49, "#C9E548");
  addText(slide, "cover-output", "문서 수정   지원 관리   면접 연습", 754, 462, 430, 44, {
    fontSize: "16pt", bold: true, color: "#D5EB71", alignment: "center",
  });
  addText(slide, "cover-access", "모든 사용자가 이용하고, 회원은 저장해 이어서 작업합니다", 741, 548, 454, 42, {
    fontSize: "12pt", color: "#C5D5CE", alignment: "center",
  });
  addNotes(slide, [
    "안녕하세요. 저희 4인 팀이 만든 goodvibe AI 커리어 코치를 소개하겠습니다. 취업 준비를 하다 보면 이력서와 채용 공고, 자기소개서, 지원 일정, 면접 준비가 서로 다른 곳에 흩어집니다. 이 서비스는 준비 과정을 한곳에서 이어가도록 만들었습니다. 특히 공고가 요구하는 조건과 지원자의 실제 경험을 연결해서, 무엇이 맞고 무엇을 더 준비해야 하는지 살펴볼 수 있게 했습니다. 오늘은 서비스 흐름과 주요 기능, 팀원별 작업과 프로젝트를 하며 느낀 점을 차례로 말씀드리겠습니다.",
  ]);
}

// Slide 2: contents following the reference PDF structure
{
  const slide = bodySlide("목차", "PDF의 발표 흐름을 따라 프로젝트를 단계별로 소개합니다");
  const sections = [
    { x: 72, n: "PART 1", title: "TEAM", lines: "팀 소개\n프로젝트 개요\n기술 스택" },
    { x: 360, n: "PART 2", title: "FRONT / BACK", lines: "화면 흐름\nAPI와 서비스\n데이터 연결" },
    { x: 648, n: "PART 3", title: "SYSTEM", lines: "핵심 기능\n저장·분석·면접\n배포와 웹 시연" },
    { x: 936, n: "PART 4", title: "TEAM WORK", lines: "담당 작업\n어려움과 배움\n발표 마무리" },
  ];
  sections.forEach((section, i) => {
    const fill = i === 0 ? C.navy : C.white;
    addRect(slide, `contents-${i}-panel`, section.x, 260, 248, 250, fill, i === 0 ? C.navy : C.line, 1);
    addText(slide, `contents-${i}-number`, section.n, section.x + 18, 284, 210, 28, { fontSize: "11pt", bold: true, color: C.orange });
    addText(slide, `contents-${i}-title`, section.title, section.x + 18, 326, 210, 40, { fontSize: "18pt", bold: true, color: i === 0 ? C.white : C.navy });
    addText(slide, `contents-${i}-lines`, section.lines, section.x + 18, 394, 210, 100, { fontSize: "13pt", color: i === 0 ? C.white : C.ink });
  });
  addNotes(slide, [
    "참고한 발표 자료처럼 팀 소개와 프로젝트 개요를 먼저 설명하고, 프론트엔드와 백엔드 구조를 이어서 보여드리겠습니다. 그 다음 핵심 기능과 시스템 흐름, 마지막으로 팀원별 작업과 웹 시연 순서로 진행하겠습니다.",
  ]);
}

// Slide 2: service flow
{
  const slide = bodySlide("지원 준비는 공고 분석에서 면접까지 이어집니다", "goodvibe AI는 문서 작성과 면접 준비를 같은 흐름 안에 둡니다");
  const steps = [
    [1, "이력서", "내 경험 정리"],
    [2, "자기소개서", "경험을 문장으로 정리"],
    [3, "공고 분석", "요구 조건 파악"],
    [4, "AI 코칭·면접", "답변을 점검하고 연습"],
  ];
  const xs = [72, 364, 656, 948];
  steps.forEach((step, i) => flowStep(slide, step[0], step[1], step[2], xs[i], 248, 220));
  [292, 584, 876].forEach((x, i) => {
    addRect(slide, `flow-link-${i}`, x, 301, 35, 3, C.orange);
    addText(slide, `flow-arrow-${i}`, "›", x + 10, 278, 24, 44, { fontSize: "24pt", bold: true, color: C.orange, alignment: "center" });
  });
  addText(slide, "flow-bottom-label", "한 공고에 맞춘 준비 과정을 기록으로 이어갑니다", 190, 430, 900, 60, {
    fontSize: "23pt", bold: true, color: C.navy, alignment: "center",
  });
  addText(slide, "flow-bottom-note", "이력서 → 자기소개서 → 공고 분석 → AI 코칭·모의 면접", 215, 502, 850, 32, {
    fontSize: "14pt", color: C.gray, alignment: "center",
  });
  addNotes(slide, [
    "먼저 서비스가 다루는 흐름을 보겠습니다. 지원자는 이력서를 정리하고 자기소개서를 다듬은 뒤 채용 공고의 요구 조건을 확인합니다. 이후 AI 코칭과 모의 면접으로 답변을 점검합니다. 중요한 점은 이 과정이 공고 하나를 중심으로 이어진다는 것입니다. 앞에서 정리한 이력서와 공고 정보가 뒤의 분석과 면접 준비에도 다시 쓰이도록 구성했습니다.",
  ]);
}

// Slide 3: guest and member
{
  const slide = bodySlide("누구나 사용하고, 회원은 작업을 이어서 합니다", "로그인 없이도 주요 기능을 이용하고, 저장은 사용자가 선택합니다");
  addRect(slide, "guest-panel", 72, 215, 536, 340, C.white, C.line, 1);
  addRect(slide, "guest-header", 72, 215, 536, 58, C.bluePale);
  addText(slide, "guest-title", "비회원", 98, 215, 470, 58, { fontSize: "21pt", bold: true, color: C.navy });
  addText(slide, "guest-all", "기본 기능 이용", 100, 302, 450, 38, { fontSize: "18pt", bold: true, color: C.ink });
  addText(slide, "guest-detail", "이력서·자소서 입력, 기업 정보 확인,\n모의 면접 연습", 100, 350, 440, 72, { fontSize: "16pt", color: C.gray });
  addText(slide, "guest-save", "AI 분석과 저장은 회원만 이용 가능", 100, 460, 450, 40, { fontSize: "14pt", color: C.gray });

  addRect(slide, "member-panel", 672, 215, 536, 340, C.white, C.line, 1);
  addRect(slide, "member-header", 672, 215, 536, 58, C.orangePale);
  addText(slide, "member-title", "회원", 698, 215, 470, 58, { fontSize: "21pt", bold: true, color: C.orange });
  addText(slide, "member-all", "전체 AI 분석 + 임시저장", 700, 302, 450, 38, { fontSize: "18pt", bold: true, color: C.ink });
  addText(slide, "member-detail", "이력서·자소서 분석, 기업 분석,\nAI 코칭과 면접 기록 이어보기", 700, 350, 450, 72, { fontSize: "16pt", color: C.gray });
  addText(slide, "member-security", "저장 자료는 회원 계정별로 분리", 700, 460, 450, 40, { fontSize: "14pt", color: C.gray });

  addText(slide, "save-prompt", "비회원이 저장을 누르면 로그인·회원가입을 안내합니다", 170, 594, 940, 30, {
    fontSize: "14pt", bold: true, color: C.navy, alignment: "center",
  });
  addNotes(slide, [
    "사용 방식은 회원과 비회원으로 나뉩니다. 비회원은 이력서와 공고를 입력하고 기업 정보 확인과 모의 면접을 이용할 수 있지만, AI 분석과 자료 저장은 제공하지 않습니다. 회원은 이력서·자소서 분석과 기업 분석, AI 코칭을 이용하면서 자료와 이전 기록을 계정에 저장할 수 있습니다. 회원 전용 기능이 필요한 시점에 로그인과 회원가입을 안내하는 구조입니다.",
  ]);
}

// Slide 4: matching
{
  const slide = bodySlide("요구 조건마다 근거와 보완할 점을 보여줍니다", "점수 하나보다 조건별 판단과 이력서 경험의 연결을 먼저 제시합니다");
  addText(slide, "match-example-label", "분석 화면 예시", 72, 196, 300, 30, { fontSize: "12pt", bold: true, color: C.orange });
  addRect(slide, "match-table-head", 72, 236, 1136, 44, C.navy);
  addText(slide, "match-th-1", "공고 요구 조건", 92, 236, 280, 44, { fontSize: "13pt", bold: true, color: C.white });
  addText(slide, "match-th-2", "상태", 410, 236, 150, 44, { fontSize: "13pt", bold: true, color: C.white, alignment: "center" });
  addText(slide, "match-th-3", "경험 근거와 보완 안내", 606, 236, 570, 44, { fontSize: "13pt", bold: true, color: C.white });

  const rows = [
    { y: 280, req: "직무 관련 기술", status: "충족", color: C.green, fill: C.greenPale, why: "연관 프로젝트와 활용 경험을 근거로 표시" },
    { y: 360, req: "성과와 기여 범위", status: "일부 충족", color: C.orange, fill: C.orangePale, why: "결과는 있으나 개인 역할이나 수치 근거를 더 확인" },
    { y: 440, req: "협업 경험", status: "확인 필요", color: C.gray, fill: C.bluePale, why: "구체적인 상황과 맡은 역할을 추가하도록 안내" },
  ];
  rows.forEach((row, i) => {
    addRect(slide, `match-row-${i}`, 72, row.y, 1136, 80, C.white, C.line, 1);
    addText(slide, `match-req-${i}`, row.req, 92, row.y, 280, 80, { fontSize: "16pt", bold: true, color: C.ink });
    addRect(slide, `match-status-bg-${i}`, 424, row.y + 23, 126, 34, row.fill);
    addText(slide, `match-status-${i}`, row.status, 424, row.y + 23, 126, 34, { fontSize: "12pt", bold: true, color: row.color, alignment: "center" });
    addText(slide, `match-why-${i}`, row.why, 606, row.y, 570, 80, { fontSize: "14pt", color: C.gray });
  });
  addText(slide, "fit-types", "직무 적합성   조직 문화 적합성   지원 동기 적합성", 90, 548, 670, 34, { fontSize: "14pt", bold: true, color: C.navy });
  addText(slide, "match-score-note", "조건 일치도 참고치   |   합격 확률 예측이 아닙니다", 736, 548, 472, 34, { fontSize: "12pt", bold: true, color: C.orange, alignment: "right" });
  addNotes(slide, [
    "이 화면은 공고와 이력서를 비교하는 방식을 보여줍니다. 결과를 숫자 하나로만 보여주면 왜 그런 결과가 나왔는지 알기 어렵습니다. 그래서 직무 기술, 성과와 기여, 협업 경험처럼 공고의 요구 조건을 나눠 보고, 이력서에서 확인한 근거를 함께 제시합니다. 근거가 충분하지 않으면 사용자가 어떤 내용을 보완하면 좋을지도 알려줍니다. 여기서 점수는 합격 가능성이 아니라 조건 일치도를 살펴보는 참고 값입니다.",
  ]);
}

// Slide 5: writing support
{
  const slide = bodySlide("수정 제안에는 바꾼 이유를 함께 담습니다", "사용자가 원문을 확인하고 자기 경험에 맞게 문장을 확정합니다");
  addText(slide, "rewrite-original-label", "원문", 72, 207, 320, 32, { fontSize: "13pt", bold: true, color: C.gray });
  addRect(slide, "rewrite-original-box", 72, 248, 330, 133, C.white, C.line, 1);
  addText(slide, "rewrite-original", "“프로젝트에\n최선을 다했습니다.”", 94, 248, 286, 133, { fontSize: "19pt", color: C.ink, bold: true });

  addText(slide, "rewrite-questions-label", "먼저 확인할 내용", 474, 207, 320, 32, { fontSize: "13pt", bold: true, color: C.gray });
  addRect(slide, "rewrite-questions-box", 474, 248, 330, 133, C.bluePale);
  addText(slide, "rewrite-questions", "내 역할은 무엇이었나?\n어떤 행동을 했나?\n결과를 뒷받침할 근거는?", 496, 248, 286, 133, { fontSize: "15pt", color: C.navy });

  addText(slide, "rewrite-result-label", "수정 제안 형식", 876, 207, 320, 32, { fontSize: "13pt", bold: true, color: C.gray });
  addRect(slide, "rewrite-result-box", 876, 248, 332, 133, C.orangePale);
  addText(slide, "rewrite-result", "[문제]에서\n[내 행동]으로\n[근거 있는 결과]를 만들었습니다", 898, 248, 288, 133, { fontSize: "15pt", bold: true, color: C.navy });

  addText(slide, "rewrite-structure-title", "문서 구성 가이드", 72, 427, 280, 32, { fontSize: "16pt", bold: true, color: C.navy });
  addText(slide, "rewrite-motivation", "지원 동기   회사 특징 → 직무 경험 → 기여", 72, 472, 550, 34, { fontSize: "14pt", color: C.ink });
  addText(slide, "rewrite-growth", "성장 배경   계기 → 노력 → 변화 → 직무 연결", 72, 514, 550, 34, { fontSize: "14pt", color: C.ink });
  addText(slide, "rewrite-strength", "장단점·입사 포부   사례와 개선 과정, 실행 계획", 72, 556, 550, 34, { fontSize: "14pt", color: C.ink });
  addRect(slide, "rewrite-rule-bg", 700, 456, 508, 111, C.white, C.line, 1);
  addText(slide, "rewrite-rule", "성과는 확인 가능한 내용만 사용\n팀 성과와 내 기여를 구분\n맞춤법·띄어쓰기·글자 수 점검", 724, 456, 460, 111, { fontSize: "13pt", color: C.gray });
  addNotes(slide, [
    "자기소개서를 다듬을 때는 문장만 대신 써주는 방식으로 끝내지 않으려 했습니다. 예를 들어 ‘프로젝트에 최선을 다했다’는 문장만으로는 실제 역할과 결과를 알기 어렵습니다. 그래서 먼저 어떤 일을 맡았는지, 어떤 행동을 했는지, 결과를 확인할 근거가 있는지를 질문합니다. 그 답을 바탕으로 수정 방향을 제안하고, 사용자가 원문과 비교해 최종 문장을 결정합니다. 실제로 하지 않은 경험이나 확인되지 않은 성과를 만들어 넣지 않는 것이 기준입니다.",
  ]);
}

// Slide 6: company facts and source
{
  const slide = bodySlide("공고 원문을 기준으로 기업 정보를 구분합니다", "공고에 직접 적힌 직무·조건을 우선하고 외부 정보는 참고용으로 표시합니다");
  addRect(slide, "job-posting-panel", 72, 220, 520, 278, C.white, C.line, 1);
  addRect(slide, "job-posting-head", 72, 220, 520, 56, C.navy);
  addText(slide, "job-posting-title", "채용 공고 원문", 96, 220, 470, 56, { fontSize: "18pt", bold: true, color: C.white });
  addText(slide, "job-posting-body", "회사에서 게시한 내용\n\n직무와 담당 업무\n요구 역량과 자격 조건\n지원 마감일과 고용 조건", 98, 298, 448, 168, { fontSize: "15pt", color: C.ink });

  addRect(slide, "company-info-panel", 688, 220, 520, 278, C.white, C.line, 1);
  addRect(slide, "company-info-head", 688, 220, 520, 56, C.orange);
  addText(slide, "company-info-title", "외부 기업 정보 (참고용)", 712, 220, 470, 56, { fontSize: "18pt", bold: true, color: C.white });
  addText(slide, "company-info-body", "공고에서 확인한 회사 소개·연봉·복지\n\n출처 URL과 확인 날짜를 표시\n자료가 없거나 다르면 ‘정보 없음’ 안내", 714, 298, 448, 168, { fontSize: "15pt", color: C.ink });

  addText(slide, "company-info-rule", "공고 원문을 우선 표시하고 외부 정보는 별도 참고 영역으로 구분합니다", 130, 553, 1020, 42, {
    fontSize: "16pt", bold: true, color: C.navy, alignment: "center",
  });
  addNotes(slide, [
    "기업 정보를 보여줄 때는 채용 공고 원문과 외부 정보를 구분해야 합니다. 공고에 직접 적힌 업무와 자격 조건은 원문으로 확인하고, 연봉이나 복지처럼 별도 자료에서 찾은 내용은 출처와 확인 시점을 붙여 보여줍니다. 자료를 찾지 못했거나 출처끼리 내용이 다르면 그 상태도 표시합니다. 이렇게 나누면 사용자가 공고에 실제로 적힌 내용과 참고 정보를 혼동하지 않고 판단할 수 있습니다.",
  ]);
}

// Slide 7: my-page saved materials
{
  const slide = bodySlide("마이페이지에서 저장 자료를 한곳에 관리합니다", "이력서·자기소개서·공고·면접 기록을 다시 확인하고 정리합니다");
  const materialCards = [
    { x: 72, y: 218, title: "이력서", detail: "작성하거나 첨부한 이력서를\n확인하고 내용을 수정합니다." },
    { x: 660, y: 218, title: "자기소개서", detail: "기업별 초안과 문항별 작성 기록을\n저장하고 다시 확인합니다." },
    { x: 72, y: 378, title: "채용공고", detail: "보관한 공고와 핵심 자격 요건을\n다시 살펴봅니다." },
    { x: 660, y: 378, title: "면접 기록", detail: "직무 질문과 STAR 답변·피드백을\n이전 기록과 함께 확인합니다." },
  ];
  materialCards.forEach((card, index) => {
    addRect(slide, `mypage-material-${index}`, card.x, card.y, 548, 136, C.white, C.line, 1);
    addRect(slide, `mypage-material-${index}-accent`, card.x, card.y, 7, 136, index % 2 === 0 ? C.green : C.orange);
    addText(slide, `mypage-material-${index}-title`, card.title, card.x + 28, card.y + 20, 492, 32, { fontSize: "17pt", bold: true, color: C.navy });
    addText(slide, `mypage-material-${index}-detail`, card.detail, card.x + 28, card.y + 62, 492, 58, { fontSize: "13pt", color: C.gray, verticalAlignment: "top" });
  });
  addRect(slide, "mypage-trash-band", 72, 546, 1136, 64, C.orangePale);
  addText(slide, "mypage-trash-title", "휴지통", 96, 546, 130, 64, { fontSize: "15pt", bold: true, color: C.navy });
  addText(slide, "mypage-trash-detail", "삭제한 자료는 복구하거나 영구 삭제할 수 있습니다.", 230, 546, 940, 64, { fontSize: "14pt", color: C.ink });
  addNotes(slide, [
    "마이페이지는 회원 계정에 저장된 자료를 다시 확인하고 관리하는 공간입니다. 이력서, 자기소개서, 채용공고, 면접 기록을 각각 보관함에서 열어 내용을 확인할 수 있습니다. 면접 기록에는 직무별 질문과 STAR 답변, 피드백이 남고, 휴지통에서는 삭제 자료를 복구하거나 영구 삭제할 수 있습니다. 작성한 자료가 한곳에 모여 있어 다음 준비를 이어가기 쉽도록 구성했습니다.",
  ]);
}

// Slide 8: interview practice
{
  const slide = bodySlide("답변을 연습하고 기록을 비교합니다", "텍스트 연습부터 시작해 STAR와 직무 연관성을 함께 봅니다");
  const star = [
    ["S", "상황", "어떤 맥락이었나"],
    ["T", "과제", "내 역할과 목표"],
    ["A", "행동", "내가 한 일"],
    ["R", "결과", "성과와 배움"],
  ];
  const starX = [72, 360, 648, 936];
  star.forEach((item, i) => {
    addRect(slide, `star-${i}-bar`, starX[i], 222, 248, 8, C.orange);
    addText(slide, `star-${i}-letter`, item[0], starX[i], 244, 58, 58, { fontSize: "28pt", bold: true, color: C.orange, alignment: "center" });
    addText(slide, `star-${i}-title`, item[1], starX[i] + 70, 246, 166, 30, { fontSize: "17pt", bold: true, color: C.navy });
    addText(slide, `star-${i}-detail`, item[2], starX[i] + 70, 284, 170, 40, { fontSize: "12pt", color: C.gray });
  });
  addRect(slide, "interview-left-rule", 72, 370, 5, 186, C.navy);
  addText(slide, "interview-feedback", "피드백 기준", 96, 372, 220, 32, { fontSize: "16pt", bold: true, color: C.navy });
  addText(slide, "interview-feedback-detail", "직무와 답변의 연결\n핵심을 먼저 말하는 구조\n성과와 내 기여 범위\n부족한 부분에 후속 질문", 96, 416, 470, 126, { fontSize: "14pt", color: C.ink });
  addRect(slide, "interview-history-panel", 656, 370, 552, 186, C.bluePale);
  addText(slide, "interview-history-title", "연습 기록", 682, 392, 480, 34, { fontSize: "16pt", bold: true, color: C.navy });
  addText(slide, "interview-history-body", "질문과 답변을 저장하고\n이전 답변과 비교합니다\n\n텍스트 답변 중심으로 연습 기록을 관리합니다", 682, 436, 488, 98, { fontSize: "14pt", color: C.ink });
  addNotes(slide, [
    "면접 연습은 답변을 외우는 것보다 실제 경험을 분명하게 말하는 데 초점을 둡니다. STAR 방식으로 상황과 과제, 행동, 결과를 정리하고, 지원 직무와 답변이 어떻게 연결되는지 확인합니다. 답변이 짧거나 내 역할이 잘 드러나지 않을 때는 후속 질문을 통해 내용을 더 구체적으로 만들 수 있습니다. 회원은 연습 기록과 피드백을 저장해 이전 답변과 비교할 수 있습니다.",
  ]);
}

// Slide 9: architecture and split
{
  const slide = bodySlide("TEAM · 기술 스택", "4인 팀이 React/Vite 프론트엔드와 FastAPI 백엔드를 연결했습니다");
  addRect(slide, "frontend-panel", 72, 216, 530, 280, C.white, C.line, 1);
  addRect(slide, "frontend-head", 72, 216, 530, 54, C.navy);
  addText(slide, "frontend-title", "프론트엔드  React / Vite", 96, 216, 470, 54, { fontSize: "17pt", bold: true, color: C.white });
  addText(slide, "frontend-files", "src/pages/\n홈 · 이력서 · 분석 · 마이페이지 · 면접\n\nsrc/features/\n이력서 · 매칭 · 기업 정보 · 지원 · 면접\n\nsrc/api/\n인증 · 이력서 · 공고 · 분석 · 지원 · 면접", 98, 286, 458, 194, { fontSize: "12.5pt", color: C.ink });

  addRect(slide, "backend-panel", 678, 216, 530, 280, C.white, C.line, 1);
  addRect(slide, "backend-head", 678, 216, 530, 54, C.orange);
  addText(slide, "backend-title", "백엔드  FastAPI", 702, 216, 470, 54, { fontSize: "17pt", bold: true, color: C.white });
  addText(slide, "backend-files", "backend/app/routers/  기능별 API 엔드포인트\nbackend/app/services/  매칭·자소서·면접·내보내기\nbackend/main.py  FastAPI·CORS·라우터 등록\nbackend/app/database.py  SQLite·libsql/Turso·CRUD\nbackend/app/auth.py  PBKDF2·세션 토큰·인증 의존성\nbackend/app/schemas.py  Pydantic 요청·응답 모델", 704, 282, 458, 206, { fontSize: "10.5pt", color: C.ink });

  addText(slide, "team-members-label", "프로젝트 팀", 72, 530, 1136, 26, { fontSize: "12pt", bold: true, color: C.gray });
  ["권일구", "조수민", "박성현", "황용현"].forEach((name, i) => {
    const left = 72 + i * 284;
    addRect(slide, `team-member-${i}-box`, left, 562, 264, 52, C.white, C.line, 1);
    addText(slide, `team-member-${i}-name`, name, left + 12, 562, 240, 52, { fontSize: "16pt", bold: true, color: C.navy, alignment: "center" });
  });
  addText(slide, "roles-shared", "회원 자료는 계정별로 분리하고 비회원 자료는 저장하지 않습니다", 150, 626, 980, 26, { fontSize: "12pt", color: C.gray, alignment: "center" });
  addNotes(slide, [
    "이 프로젝트는 권일구, 조수민, 박성현, 황용현 네 명이 함께 진행했습니다. 프런트엔드는 React와 Vite로 구성했고, 백엔드는 FastAPI로 구현했습니다. 기능별 API 경로는 backend/app/routers에, 매칭·문서·면접 같은 핵심 처리는 backend/app/services에 나눴습니다. main.py가 앱과 라우터를 연결하고, database.py가 SQLite와 libsql/Turso 연결 및 CRUD를 맡습니다. auth.py는 비밀번호와 세션 인증을 처리하고 schemas.py는 API 요청과 응답 형식을 정의합니다. 각자의 실제 작업과 느낀 점은 다음 두 장에 정리했습니다.",
  ]);
}

// Slide 10: roadmap (placed directly after the architecture slide)
{
  const slide = bodySlide("핵심 흐름을 다지고 다음 기능으로 넓힙니다", "자료 저장과 조건별 분석을 연결한 뒤 확장 기능을 더합니다");
  const phases = [
    { x: 72, n: "01", title: "기반", lines: "회원 인증\nDB 저장\n비회원 이용" },
    { x: 360, n: "02", title: "핵심 분석", lines: "조건별 매칭\n근거와 보완 방법\n기업 정보 출처" },
    { x: 648, n: "03", title: "준비 기록", lines: "문서 수정 이력\n면접 질문과 답변\nAI 코칭 기록" },
    { x: 936, n: "04", title: "확장", lines: "PDF·워드 내보내기\n공고 원문 비교\n예상 질문 고도화" },
  ];
  phases.forEach((phase, i) => {
    const fill = i === 0 ? C.navy : C.white;
    addRect(slide, `roadmap-${i}-panel`, phase.x, 232, 248, 244, fill, i === 0 ? C.navy : C.line, 1);
    addText(slide, `roadmap-${i}-number`, phase.n, phase.x + 18, 250, 65, 36, { fontSize: "16pt", bold: true, color: C.orange });
    addText(slide, `roadmap-${i}-title`, phase.title, phase.x + 18, 294, 210, 38, { fontSize: "18pt", bold: true, color: i === 0 ? C.white : C.navy });
    addText(slide, `roadmap-${i}-lines`, phase.lines, phase.x + 18, 354, 210, 100, { fontSize: "14pt", color: i === 0 ? C.white : C.ink });
    if (i < phases.length - 1) addRect(slide, `roadmap-link-${i}`, phase.x + 248, 350, 40, 3, C.orange);
  });
  addText(slide, "roadmap-close", "먼저 저장·분석·면접 연습이 이어지는 흐름을 구현합니다", 132, 536, 1016, 44, {
    fontSize: "18pt", bold: true, color: C.navy, alignment: "center",
  });
  addNotes(slide, [
    "마지막으로 개발 우선순위를 말씀드리겠습니다. 먼저 회원 인증과 자료 저장, 비회원 이용 흐름을 안정화하고, 그 위에 조건별 매칭과 근거 안내를 둡니다. 이후 문서 수정 이력과 면접 기록, AI 코칭을 연결하면 한 공고에 대한 준비를 이어갈 수 있습니다. PDF와 워드 내보내기, 공고 원문 비교와 예상 질문 고도화는 핵심 흐름을 확인한 뒤 확장할 기능입니다. 이상으로 goodvibe AI 커리어 코치 소개를 마치겠습니다. 감사합니다.",
  ]);
}

// Slide 11: four equal member cards; only the user's card is filled
{
  const slide = bodySlide("프로젝트 기여", "각자 맡은 작업을 정리하는 공간입니다");
  const members = ["권일구", "조수민", "황용현", "박성현"];
  const contributionCards = {
    "권일구": {
      leftLabel: "백엔드 작업",
      left: "메인 통계 API\n이력서 저장·인쇄·양식 덮어쓰기\n이력서 AI 코칭\n자소서 3대 역량 분석",
      rightLabel: "프론트엔드·Docker",
      right: "홈·이력서·자소서·마이페이지 UI\n미리보기·애니메이션 효과\n외부 서버 기반 이력서 편집\n화면과 API 연결",
    },
    "조수민": {
      leftLabel: "맡은 작업",
      left: "기업 분석 기능\nAI 코칭 기능\n이메일 자동 발송 설정\nONLYOFFICE 서버 구성\n데이터베이스 호스팅\n웹사이트 배포\n저장소 관리",
      rightLabel: "기여한 결과",
      right: "기업 분석 UI·AI 프롬프트 엔지니어링\nAI 코칭 설계·점수 산정·피드백 적용\n신규 이메일 계정·Brevo 권한·코드 반영\nONLYOFFICE Docker Railway 서버·외부 연동\nTurso URL·외부 DB 호환 코드 업데이트\nRender 백엔드·Vercel 프론트 배포·환경 변수\n기타 디자인 작업",
    },
    "황용현": {
      leftLabel: "프론트엔드",
      left: "모의면접 준비 화면과 자료 흐름\n회원·비회원 공고·이력서 첨부·선택\nURL 기업정보와 질문 목록\n면접 시작 배치·카드·반응형 개선",
      rightLabel: "백엔드",
      right: "기능별 라우터·서비스 연결\nSQLite/libsql(Turso) CRUD\nPBKDF2 세션 인증·Pydantic 모델\nRender PORT·API·Docker 설정",
    },
  };
  const positions = [{ x: 72, y: 208 }, { x: 660, y: 208 }, { x: 72, y: 414 }, { x: 660, y: 414 }];
  members.forEach((name, i) => {
    const { x, y } = positions[i];
    const content = contributionCards[name];
    const active = Boolean(content);
    addRect(slide, `contribution-${i}-panel`, x, y, 548, 198, active ? C.greenPale : C.white, active ? C.green : C.line, active ? 2 : 1);
    addRect(slide, `contribution-${i}-header`, x, y, 548, 42, active ? C.green : C.navy);
    addText(slide, `contribution-${i}-name`, name, x + 20, y, 508, 42, { fontSize: "16pt", bold: true, color: C.white });
    if (active) {
      addText(slide, `contribution-${i}-left-label`, content.leftLabel, x + 20, y + 52, 242, 22, { fontSize: "10pt", bold: true, color: C.green });
      addText(slide, `contribution-${i}-left-detail`, content.left, x + 20, y + 76, 242, 112, { fontSize: name === "조수민" ? "9pt" : "9.5pt", color: C.ink, verticalAlignment: "top" });
      addText(slide, `contribution-${i}-right-label`, content.rightLabel, x + 284, y + 52, 242, 22, { fontSize: "10pt", bold: true, color: C.green });
      addText(slide, `contribution-${i}-right-detail`, content.right, x + 284, y + 76, 242, 112, { fontSize: name === "조수민" ? "8.5pt" : "9.5pt", color: C.ink, verticalAlignment: "top" });
    } else if (name !== "박성현") {
      addRect(slide, `contribution-${i}-future-rule-1`, x + 20, y + 92, 508, 1, C.line);
      addRect(slide, `contribution-${i}-future-rule-2`, x + 20, y + 126, 508, 1, C.line);
      addRect(slide, `contribution-${i}-future-rule-3`, x + 20, y + 160, 508, 1, C.line);
    }
  });
  addNotes(slide, [
    "네 명의 카드 자리를 두고, 작업 내용은 권일구·조수민·황용현 세 명의 담당 내용을 정리했습니다. 권일구님은 통계·이력서·자소서 API와 주요 화면 UI, 외부 문서 편집 연동을 맡았습니다. 조수민님은 기업 분석·AI 코칭과 Brevo, ONLYOFFICE, Turso, Render/Vercel 배포 인프라를 구성했습니다. 황용현님은 모의면접의 회원·비회원 자료 흐름, 기업정보·질문목록·면접 시작 화면과 관련 API를 연결했습니다.",
  ]);
}

// Slide 11: same 2x2 card structure as slide 10, with a different color palette
{
  const slide = bodySlide("프로젝트를 하며 겪은 어려움과 배움", "기억에 남는 경험과 배운 점을 나누어 정리합니다");
  const members = ["권일구", "조수민", "황용현", "박성현"];
  const reflectionCards = {
    "권일구": {
      challenge: "팀원 참여율이 낮아 의사소통과 진행 속도에 어려움이 있었습니다. 역할과 일정을 맞추기 위해 계속 진행 상황을 확인해야 했습니다.",
      lesson: "회의하며 진행하는 것보다 AI를 활용하는 편이 빠르고 쉽다는 점을 체감했습니다. 동시에 AI를 제대로 활용하지 않으면 뒤처질 수 있는 시대라는 생각도 들었습니다.",
    },
    "조수민": {
      challenge: "개발 과정에서 AI를 활용하고 프로젝트에 직접 도입하는 과정에서 이메일 발송, ONLYOFFICE, Turso DB, 배포 환경의 인증과 환경 변수를 함께 맞추는 일이 어려웠습니다.",
      lesson: "개발 과정에서 AI를 활용하고 프로젝트에 직접 도입해 보면서 그 장점과 한계를 모두 체감했습니다. 빠른 시도에는 도움이 되지만 결과를 그대로 믿지 않고 사람이 데이터·보안·배포 상태를 직접 검증해야 한다는 점을 배웠습니다.",
    },
    "황용현": {
      challenge: "회원·비회원 자료 흐름, URL 기업정보, 질문 목록이 한 화면에서 자연스럽게 이어지도록 배치하는 일이 어려웠습니다. 요구가 달라질 때마다 카드와 글자 배치를 다시 점검했습니다.",
      lesson: "화면·API·DB를 함께 확인해야 문제를 정확히 찾을 수 있음을 배웠습니다. 작은 여백과 줄바꿈도 사용성에 영향을 줘 실제 화면에서 반복 확인하는 과정이 중요하다고 느꼈습니다.",
    },
  };
  const positions = [{ x: 72, y: 202 }, { x: 660, y: 202 }, { x: 72, y: 410 }, { x: 660, y: 410 }];
  members.forEach((name, i) => {
    const { x, y } = positions[i];
    const content = reflectionCards[name];
    const active = Boolean(content);
    addRect(slide, `reflection-${i}-panel`, x, y, 548, 198, active ? C.orangePale : C.white, active ? C.orange : C.line, active ? 2 : 1);
    addRect(slide, `reflection-${i}-header`, x, y, 548, 42, active ? C.orange : C.green);
    addText(slide, `reflection-${i}-name`, name, x + 20, y, 508, 42, { fontSize: "16pt", bold: true, color: C.white });
    if (active) {
      addText(slide, `reflection-${i}-challenge-label`, "기억에 남는 어려움", x + 20, y + 52, 242, 22, { fontSize: "10pt", bold: true, color: C.orange });
      addText(slide, `reflection-${i}-challenge`, content.challenge, x + 20, y + 78, 242, 110, { fontSize: name === "조수민" ? "9pt" : "9.5pt", color: C.ink, verticalAlignment: "top" });
      addText(slide, `reflection-${i}-lesson-label`, "배운 점과 느낀 점", x + 284, y + 52, 242, 22, { fontSize: "10pt", bold: true, color: C.orange });
      addText(slide, `reflection-${i}-lesson`, content.lesson, x + 284, y + 78, 242, 110, { fontSize: name === "조수민" ? "8.5pt" : "9.5pt", color: C.ink, verticalAlignment: "top" });
    } else if (name !== "박성현") {
      addRect(slide, `reflection-${i}-future-rule-1`, x + 20, y + 92, 508, 1, C.line);
      addRect(slide, `reflection-${i}-future-rule-2`, x + 20, y + 126, 508, 1, C.line);
      addRect(slide, `reflection-${i}-future-rule-3`, x + 20, y + 160, 508, 1, C.line);
    }
  });
  addNotes(slide, [
    "작업 내용이 채워진 세 팀원은 구현 과정에서 각자의 어려움과 배움을 얻었습니다. 권일구님은 낮은 참여율 속에서 의사소통과 일정 조율을 경험했고 AI 활용의 속도를 체감했습니다. 조수민님은 AI와 외부 인프라를 연결하며 인증·데이터·보안 상태를 직접 검증해야 함을 배웠습니다. 황용현님은 화면·API·DB를 함께 확인하고 실제 화면에서 반복 검증하는 과정의 중요성을 배웠습니다.",
  ]);
}

// Slide 13: close with a guided web demo
{
  const serviceUrl = "https://goodvibe-frontend.vercel.app/resume-builder";
  const slide = bodySlide("이제 웹에서 직접 이어서 확인해보세요", "이력서 작성 페이지에서 시작해 공고 분석과 AI 코칭·모의 면접까지 살펴보세요");
  addRect(slide, "demo-flow-panel", 72, 208, 730, 390, C.white, C.line, 1);
  addText(slide, "demo-flow-heading", "한 공고를 기준으로 준비를 이어갑니다", 100, 232, 674, 38, { fontSize: "17pt", bold: true, color: C.navy });
  const demoSteps = [
    { x: 100, n: "01", title: "이력서 작성", detail: "내 경험과 역량을\n정리합니다" },
    { x: 326, n: "02", title: "공고 분석", detail: "직무 조건에 맞춰\n준비할 내용을 봅니다" },
    { x: 552, n: "03", title: "AI 코칭·면접", detail: "질문에 답하고\n답변을 점검합니다" },
  ];
  demoSteps.forEach((step, i) => {
    addRect(slide, `demo-step-${step.n}-panel`, step.x, 300, 198, 202, i === 0 ? C.greenPale : C.bluePale, C.line, 1);
    addText(slide, `demo-step-${step.n}-number`, step.n, step.x + 18, 320, 46, 28, { fontSize: "12pt", bold: true, color: C.green });
    addText(slide, `demo-step-${step.n}-title`, step.title, step.x + 18, 365, 162, 34, { fontSize: "16pt", bold: true, color: C.navy });
    addText(slide, `demo-step-${step.n}-detail`, step.detail, step.x + 18, 412, 162, 62, { fontSize: "12pt", color: C.gray });
    if (i < demoSteps.length - 1) {
      addText(slide, `demo-step-${step.n}-arrow`, "→", step.x + 198, 378, 28, 32, { fontSize: "17pt", bold: true, color: C.orange, alignment: "center" });
    }
  });
  addText(slide, "demo-flow-caption", "준비한 자료와 기록을 다음 단계에서 다시 활용합니다", 100, 532, 674, 30, { fontSize: "12pt", color: C.gray, alignment: "center" });

  addRect(slide, "demo-action-panel", 830, 208, 378, 390, C.navy);
  addRect(slide, "demo-action-accent", 830, 208, 378, 8, C.orange);
  addText(slide, "demo-action-eyebrow", "WEB DEMO", 862, 246, 314, 26, { fontSize: "11pt", bold: true, color: "#C9E548" });
  addText(slide, "demo-action-title", "직접 열어\n확인해보세요", 862, 286, 314, 92, { fontSize: "25pt", bold: true, color: C.white });
  addText(slide, "demo-action-description", "서비스 열기를 누르면\n이력서 작성 페이지가 열립니다.", 862, 394, 314, 58, { fontSize: "13pt", color: "#D2DFD9" });
  addRect(slide, "demo-link-bg", 862, 476, 314, 58, C.orange);
  addText(slide, "demo-link-label", "서비스 열기  ↗", 878, 476, 282, 58, { fontSize: "16pt", bold: true, color: C.navy, alignment: "center", hyperlink: { url: serviceUrl } });
  addText(slide, "demo-link-domain", "goodvibe-frontend.vercel.app", 862, 546, 314, 22, { fontSize: "9.5pt", color: C.white, hyperlink: { url: serviceUrl } });
  addText(slide, "demo-link-path", "/resume-builder", 862, 568, 314, 20, { fontSize: "9.5pt", color: C.white, hyperlink: { url: serviceUrl } });
  addNotes(slide, [
    "마지막으로 웹에서 서비스를 직접 확인해보겠습니다. 서비스 열기를 누르면 이력서 작성 페이지로 이동합니다. 여기서 이력서를 정리하고 채용 공고 분석을 확인한 뒤, 면접 연습까지 이어지는 흐름을 살펴보시면 됩니다. 한 공고를 기준으로 준비한 자료와 기록을 다음 단계에서 다시 활용하는 것이 goodvibe AI 커리어 코치의 핵심입니다. 이상으로 발표를 마치겠습니다. 감사합니다.",
  ]);
}

// Reference-PDF sections: FRONT/BACK, DB, API, deployment, security, and PWA/local run
{
  const slide = bodySlide("FRONT / BACK 연결", "화면에서 입력한 자료가 API와 서비스 로직을 거쳐 결과로 돌아옵니다");
  addRect(slide, "fb-front", 72, 230, 350, 300, C.navy, C.navy, 1);
  addText(slide, "fb-front-title", "FRONTEND", 98, 252, 300, 34, { fontSize: "18pt", bold: true, color: C.white });
  addText(slide, "fb-front-detail", "React · Vite\n이력서 · 공고 분석 · AI 코칭\n모의면접 · 마이페이지\n사용자 입력과 화면 상태 관리", 98, 316, 290, 150, { fontSize: "15pt", color: C.white, verticalAlignment: "top" });
  addRect(slide, "fb-back", 858, 230, 350, 300, C.orange, C.orange, 1);
  addText(slide, "fb-back-title", "BACKEND", 884, 252, 300, 34, { fontSize: "18pt", bold: true, color: C.white });
  addText(slide, "fb-back-detail", "FastAPI · Uvicorn\nrouters · services · schemas\nSQLite/libsql(Turso) CRUD\nPBKDF2 세션 인증과 문서 처리", 884, 316, 290, 150, { fontSize: "15pt", color: C.white, verticalAlignment: "top" });
  addRect(slide, "fb-link", 422, 370, 436, 4, C.green);
  addText(slide, "fb-link-label", "공통 데이터 형식으로 연결", 500, 330, 280, 34, { fontSize: "16pt", bold: true, color: C.navy, alignment: "center" });
  addNotes(slide, ["프론트엔드는 사용자가 이력서와 공고를 입력하고 분석 결과와 면접 질문을 확인하는 화면을 담당합니다. 백엔드는 기능별 라우터와 서비스 로직으로 요청을 처리하고 DB와 인증을 연결합니다. 두 영역은 공통 요청·응답 모델을 통해 연결했습니다."]);
}

{
  const slide = bodySlide("SYSTEM · DB 구조", "회원 자료와 분석·면접 기록을 안정적으로 보관하는 저장 계층입니다");
  const cards = [
    [72, "사용자·인증", "users\n세션 토큰\n회원·비회원 구분"],
    [360, "문서 자료", "resumes\ncover letters\n채용 공고·첨부 파일"],
    [648, "분석·코칭", "matching results\nAI 코칭 점수\n보완 피드백"],
    [936, "면접 기록", "questions\nanswers\n면접 피드백"],
  ];
  cards.forEach(([x, title, detail], i) => {
    addRect(slide, `db-${i}-panel`, x, 250, 248, 230, i === 0 ? C.navy : C.white, i === 0 ? C.navy : C.line, 1);
    addText(slide, `db-${i}-title`, title, x + 18, 274, 212, 34, { fontSize: "17pt", bold: true, color: i === 0 ? C.white : C.navy });
    addText(slide, `db-${i}-detail`, detail, x + 18, 338, 212, 110, { fontSize: "15.5pt", color: i === 0 ? C.white : C.ink, verticalAlignment: "top" });
  });
  addText(slide, "db-note", "SQLite로 로컬 실행을 지원하고, libsql/Turso 외부 DB와 호환되도록 CRUD 계층을 분리했습니다.", 120, 540, 1040, 34, { fontSize: "14pt", color: C.gray, alignment: "center" });
  addNotes(slide, ["DB 계층은 사용자와 문서, 분석 결과, 면접 기록을 기능별로 나눠 저장합니다. 로컬에서는 SQLite를 사용하고, 배포 환경에서는 libsql과 Turso 연결을 사용할 수 있도록 연결 계층과 CRUD 도우미를 분리했습니다."]);
}

{
  const slide = bodySlide("SYSTEM · REST API", "기능별 라우터가 서비스 로직과 DB 계층을 호출합니다");
  const groups = [
    [72, "auth", "회원가입·로그인\n세션·내 정보"],
    [360, "resume / document", "이력서·자소서\n저장·내보내기"],
    [648, "analysis / job", "공고·기업 정보\n조건 매칭·AI 코칭"],
    [936, "interview", "질문 목록\n답변·피드백 기록"],
  ];
  groups.forEach(([x, title, detail], i) => {
    addRect(slide, `api-${i}-panel`, x, 250, 248, 230, i === 2 ? C.greenPale : C.white, i === 2 ? C.green : C.line, 1);
    addText(slide, `api-${i}-title`, title, x + 18, 278, 212, 34, { fontSize: "17pt", bold: true, color: C.navy });
    addText(slide, `api-${i}-detail`, detail, x + 18, 350, 212, 86, { fontSize: "15.5pt", color: C.ink, verticalAlignment: "top" });
  });
  addText(slide, "api-flow", "router → service → database → response", 190, 540, 900, 34, { fontSize: "16pt", bold: true, color: C.orange, alignment: "center" });
  addNotes(slide, ["API는 인증, 문서, 분석, 공고, 모의면접처럼 기능별로 나눴습니다. 라우터는 요청과 응답을 정리하고, 실제 판단과 저장은 서비스 로직과 DB 계층에서 처리하도록 분리했습니다."]);
}

{
  const slide = bodySlide("SYSTEM · 배포 아키텍처", "프론트엔드와 백엔드를 각각 배포하고 외부 서비스와 연결했습니다");
  const nodes = [
    [72, "사용자", "브라우저"],
    [360, "Vercel", "React / Vite\n프론트엔드"],
    [648, "Render", "FastAPI\nPORT 환경변수"],
    [936, "외부 인프라", "Turso · Railway\n문서 편집 서버"],
  ];
  nodes.forEach(([x, title, detail], i) => {
    addRect(slide, `deploy-${i}-panel`, x, 260, 248, 190, i === 2 ? C.navy : C.white, i === 2 ? C.navy : C.line, 1);
    addText(slide, `deploy-${i}-title`, title, x + 18, 286, 212, 34, { fontSize: "17pt", bold: true, color: i === 2 ? C.white : C.navy, alignment: "center" });
    addText(slide, `deploy-${i}-detail`, detail, x + 18, 354, 212, 60, { fontSize: "13pt", color: i === 2 ? C.white : C.gray, alignment: "center" });
    if (i < nodes.length - 1) addText(slide, `deploy-${i}-arrow`, "→", x + 252, 330, 34, 34, { fontSize: "20pt", bold: true, color: C.orange, alignment: "center" });
  });
  addText(slide, "deploy-note", "Dockerfile과 환경 변수로 로컬·Render·Vercel 환경 차이를 관리했습니다.", 160, 520, 960, 34, { fontSize: "14pt", color: C.gray, alignment: "center" });
  addNotes(slide, ["프론트엔드는 Vercel, 백엔드는 Render에 배포하고, 데이터베이스는 Turso를 사용할 수 있게 구성했습니다. ONLYOFFICE 문서 편집은 Railway 외부 서버와 연동할 수 있도록 환경을 나눴습니다. Render에서는 PORT 환경변수를 받아 Uvicorn으로 실행합니다."]);
}

{
  const slide = bodySlide("SYSTEM · 인증과 보안", "회원 자료는 보호하고 비회원은 저장 없이 기능을 체험할 수 있습니다");
  const items = [
    [72, "비밀번호", "PBKDF2 해싱\n평문 저장 없음"],
    [360, "세션", "토큰 생성·검증\n인증 의존성"],
    [648, "권한", "회원 API 보호\n비회원 임시 사용"],
    [936, "검증", "환경 변수\nCORS·배포 상태 점검"],
  ];
  items.forEach(([x, title, detail], i) => {
    addRect(slide, `security-${i}-panel`, x, 260, 248, 210, i === 0 ? C.orangePale : C.white, i === 0 ? C.orange : C.line, 1);
    addText(slide, `security-${i}-title`, title, x + 18, 286, 212, 34, { fontSize: "16pt", bold: true, color: C.navy, alignment: "center" });
    addText(slide, `security-${i}-detail`, detail, x + 18, 356, 212, 70, { fontSize: "14pt", color: C.ink, alignment: "center" });
  });
  addNotes(slide, ["auth.py에서 PBKDF2 기반 비밀번호 해싱과 세션 토큰 생성을 담당합니다. 회원 전용 API는 인증 의존성으로 보호하고, 비회원은 임시 자료만 사용하도록 저장 범위를 나눴습니다. 배포 과정에서는 CORS와 환경 변수도 함께 검증했습니다."]);
}

{
  const slide = bodySlide("PWA · 로컬 실행 가이드", "웹과 배포 환경에서 같은 기능을 재현할 수 있도록 실행 기준을 정리했습니다");
  addRect(slide, "run-install", 72, 250, 350, 230, C.navy, C.navy, 1);
  addText(slide, "run-install-title", "1. 설치", 98, 278, 300, 34, { fontSize: "18pt", bold: true, color: C.white });
  addText(slide, "run-install-detail", "npm install\npip install -r requirements.txt\n환경 변수 준비", 98, 350, 290, 90, { fontSize: "14pt", color: C.white, verticalAlignment: "top" });
  addRect(slide, "run-start", 465, 250, 350, 230, C.white, C.line, 1);
  addText(slide, "run-start-title", "2. 실행", 491, 278, 300, 34, { fontSize: "18pt", bold: true, color: C.navy });
  addText(slide, "run-start-detail", "uvicorn app.main:app\nnpm run dev\nhttp://localhost:5173", 491, 350, 290, 90, { fontSize: "14pt", color: C.ink, verticalAlignment: "top" });
  addRect(slide, "run-deploy", 858, 250, 350, 230, C.greenPale, C.green, 1);
  addText(slide, "run-deploy-title", "3. 배포 확인", 884, 278, 300, 34, { fontSize: "18pt", bold: true, color: C.navy });
  addText(slide, "run-deploy-detail", "Render 백엔드\nVercel 프론트엔드\n실제 URL에서 기능 확인", 884, 350, 290, 90, { fontSize: "14pt", color: C.ink, verticalAlignment: "top" });
  addNotes(slide, ["로컬에서는 백엔드와 프론트엔드를 각각 실행하고, 배포 환경에서는 Render와 Vercel URL로 같은 흐름을 확인합니다. 발표에서는 웹 시연 링크를 통해 이력서 작성부터 공고 분석과 면접 연습까지 직접 보여드리겠습니다."]);
}

// Reorder the generated slides to mirror the reference PDF's section flow.
presentation.slides.items = [
  presentation.slides.items[0],
  presentation.slides.items[1],
  presentation.slides.items[9],
  presentation.slides.items[2],
  presentation.slides.items[14],
  presentation.slides.items[3],
  presentation.slides.items[4],
  presentation.slides.items[5],
  presentation.slides.items[6],
  presentation.slides.items[7],
  presentation.slides.items[8],
  presentation.slides.items[15],
  presentation.slides.items[16],
  presentation.slides.items[17],
  presentation.slides.items[18],
  presentation.slides.items[19],
  presentation.slides.items[10],
  presentation.slides.items[11],
  presentation.slides.items[12],
  presentation.slides.items[13],
];
presentation.slides.items.forEach((slide, index) => {
  const label = String(index + 1).padStart(2, "0");
  const previewNumber = slide._previewElements?.find((element) => element.name === "slide-number");
  if (previewNumber) previewNumber.text = label;
  const numberObject = slide._slideObjects?.find((object) => object.options?.objectName === "slide-number");
  if (numberObject) numberObject.text = [{ text: label, options: numberObject.text?.[0]?.options || {} }];
});

await fs.mkdir(buildDir, { recursive: true });
await pptx.writeFile({ fileName: finalPath, compression: true });

const escapeXml = (value) => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&apos;");
function roughTextWidth(value, fontPx) {
  return Array.from(value).reduce((sum, char) => sum + (char.charCodeAt(0) > 255 ? fontPx : fontPx * 0.54), 0);
}
function wrapPreviewLine(value, maxWidth, fontPx) {
  const wrapped = [];
  let line = "";
  for (const char of value) {
    if (line && roughTextWidth(line + char, fontPx) > maxWidth) {
      wrapped.push(line.trimEnd());
      line = char === " " ? "" : char;
    } else {
      line += char;
    }
  }
  wrapped.push(line);
  return wrapped;
}
function slideSvg(slide) {
  const parts = [`<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720"><rect width="1280" height="720" fill="${previewColor(slide._previewBackground || C.paper)}"/>`];
  for (const element of slide._previewElements) {
    if (element.type === "rect") {
      const stroke = element.lineFill === "none" || element.lineWidth === 0 ? "none" : previewColor(element.lineFill);
      parts.push(`<rect x="${element.left}" y="${element.top}" width="${element.width}" height="${element.height}" fill="${previewColor(element.fill)}" stroke="${stroke}" stroke-width="${element.lineWidth}"/>`);
      continue;
    }
    const options = element.options || {};
    const fontPx = Number.parseFloat(options.fontSize || "17pt") * 4 / 3;
    const lineHeight = fontPx * 1.25;
    const lines = String(element.text).split("\n").flatMap((line) => wrapPreviewLine(line, element.width, fontPx));
    const totalHeight = lines.length * lineHeight;
    let baseline = options.verticalAlignment === "top" ? element.top + fontPx : element.top + (element.height - totalHeight) / 2 + fontPx * 0.85;
    const alignment = options.alignment || "left";
    const anchor = alignment === "center" ? "middle" : alignment === "right" ? "end" : "start";
    const textX = alignment === "center" ? element.left + element.width / 2 : alignment === "right" ? element.left + element.width : element.left;
    const tspans = lines.map((line, index) => `<tspan x="${textX}" dy="${index === 0 ? 0 : lineHeight}">${escapeXml(line)}</tspan>`).join("");
    parts.push(`<text x="${textX}" y="${baseline}" fill="${previewColor(options.color || C.ink)}" font-family="Arial, 'Malgun Gothic', sans-serif" font-size="${fontPx}px" font-weight="${options.bold ? 700 : 400}" text-anchor="${anchor}">${tspans}</text>`);
  }
  parts.push("</svg>");
  return parts.join("");
}

const previewDir = path.join(buildDir, "preview");
await fs.mkdir(previewDir, { recursive: true });
const pngPaths = [];
for (const [index, slide] of presentation.slides.items.entries()) {
  const svgPath = path.join(previewDir, `slide-${String(index + 1).padStart(2, "0")}.svg`);
  const pngPath = path.join(previewDir, `slide-${String(index + 1).padStart(2, "0")}.png`);
  await fs.writeFile(svgPath, slideSvg(slide), "utf8");
  await sharp(Buffer.from(await fs.readFile(svgPath))).png().toFile(pngPath);
  pngPaths.push(pngPath);
}
const tileWidth = 640;
const tileHeight = 360;
const composite = [];
for (let index = 0; index < pngPaths.length; index += 1) {
  const input = await sharp(pngPaths[index]).resize(tileWidth, tileHeight).png().toBuffer();
  composite.push({ input, left: (index % 2) * tileWidth, top: Math.floor(index / 2) * tileHeight });
}
const montagePath = path.join(previewDir, "all-slides.png");
await sharp({ create: { width: tileWidth * 2, height: tileHeight * Math.ceil(pngPaths.length / 2), channels: 4, background: "#FFFFFF" } })
  .composite(composite).png().toFile(montagePath);
console.log(JSON.stringify({ fontFamily, slideCount: presentation.slides.items.length, finalPath, preview: montagePath }, null, 2));
