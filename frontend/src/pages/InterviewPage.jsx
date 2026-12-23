import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { ArrowRight, Award, Bot, BriefcaseBusiness, Check, CheckCircle2, ChevronDown, CircleHelp, Clock3, FileText, ListOrdered, MessageCircle, Mic2, Send, Sparkles, Target, UserRound, X } from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { apiRequest, apiUpload } from '../api.js';
import { QUESTION_BANK } from '../data/interviewQuestions.js';
import { deduplicateJobs, sameJob } from '../utils/jobDuplicates.js';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

const MODES = [
  { id: 'competency', label: '직무 기술 면접', subtitle: '직무 이해와 경험을 확인해요', detail: '프로젝트·기술 선택·문제 해결 중심', icon: Target },
  { id: 'follow_up', label: '역량 갭 면접', subtitle: '요구 역량과 보완 계획을 점검해요', detail: '부족한 역량·학습·실행 계획 중심', icon: Sparkles },
  { id: 'star', label: '인성 · STAR 면접', subtitle: '경험과 행동을 깊이 살펴봐요', detail: '상황·과제·행동·결과 중심', icon: MessageCircle },
];

const STAR_LABELS = { situation: '상황', task: '과제', action: '행동', result: '결과' };

function QuestionListChatbot({ expanded, onToggle, mode, job, resume, questions, personalized = false, loading, notice, showPreview = false }) {
  useEffect(() => {
    if (!expanded) return undefined;
    const closeOnEscape = (event) => { if (event.key === 'Escape') onToggle(); };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      window.removeEventListener('keydown', closeOnEscape);
      document.body.style.overflow = previousOverflow;
    };
  }, [expanded, onToggle]);
  const modeLabel = MODES.find((item) => item.id === mode)?.label || MODES[0].label;
  const generalQuestions = Object.entries(QUESTION_BANK).flatMap(([modeId, prompts]) => prompts.map((prompt, index) => ({ id: `${modeId}-${index}`, prompt, category: MODES.find((item) => item.id === modeId)?.label || modeLabel })));
  const promptFor = (item) => typeof item === 'string' ? item : item.prompt;
  // 맞춤 질문 API가 5개만 반환해도 화면의 질문 수가 갑자기 줄지 않도록
  // 일반 질문으로 보충해 항상 15개를 유지한다.
  const personalizedQuestions = personalized && questions?.length ? questions : [];
  const usedPrompts = new Set(personalizedQuestions.map(promptFor));
  const fillerQuestions = generalQuestions.filter((item) => !usedPrompts.has(item.prompt));
  const questionList = [...(personalizedQuestions.length ? personalizedQuestions : generalQuestions), ...fillerQuestions].slice(0, 15);
  const [openQuestionKey, setOpenQuestionKey] = useState(null);
  const guidanceFor = (item) => {
    const category = typeof item === 'string' ? modeLabel : item.category || modeLabel;
    if (category.includes('STAR')) return {
      example: '“[상황]에서 [과제]를 맡았습니다. 제가 직접 [행동]을 했고, 그 결과 [확인 가능한 변화]를 만들었습니다.”',
      hints: ['상황과 과제를 짧게 설명해요.', '팀의 성과와 내 행동을 구분해요.', '결과는 수치나 확인 가능한 변화로 말해요.'],
    };
    if (category.includes('역량 갭')) return {
      example: '“요구 역량 중 [보완할 점]을 확인했습니다. 현재 [학습·실행 계획]을 진행하고, [작은 적용 사례나 확인 방법]으로 진척을 점검하고 있습니다.”',
      hints: ['부족한 점을 숨기지 말고 구체적으로 말해요.', '보완 계획에 기간과 실천 방법을 담아요.', '진행 상황을 확인할 수 있는 결과를 덧붙여요.'],
    };
    return {
      example: '“[프로젝트/상황]에서 [문제]를 겪었습니다. [확인 방법]으로 원인을 찾고 [대안]을 비교해 [선택한 기술·방식]을 적용했습니다. 제가 직접 [행동]했고, [검증 기준·결과]로 개선을 확인했습니다.”',
      hints: ['기술이나 방법을 선택한 이유와 비교한 대안을 설명해요.', '내가 직접 한 일과 팀이 한 일을 구분해요.', '테스트·로그·수치 등 결과를 확인한 근거를 말해요.'],
    };
  };

  if (!expanded) return <section className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <button type="button" onClick={onToggle} aria-expanded={false} className="flex w-full shrink-0 items-center gap-3 px-3 py-2.5 text-left transition hover:bg-emerald-50/60">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-700 text-white"><ListOrdered className="h-4 w-4" /></span>
        <span className="min-w-0 flex-1"><b className="block text-sm font-extrabold text-slate-900">질문 목록</b></span>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-100 px-2.5 py-1.5 text-xs font-extrabold text-emerald-900">{questionList.length}개 · 크게보기</span>
      </button>
      {showPreview && <ol aria-label="면접 질문 미리보기" className="grid min-h-0 flex-1 content-start gap-1 overflow-y-scroll px-3 pb-2.5">
        {questionList.map((item, index) => <li key={`${mode}-preview-${typeof item === 'string' ? index : item.id || index}`} className="flex min-w-0 items-start gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs leading-5 text-slate-700">
          <span className="mt-0.5 shrink-0 font-bold text-emerald-700">{index + 1}.</span>
          <span className="min-w-0 flex-1">{promptFor(item)}</span>
        </li>)}
      </ol>}
    </section>;

  return createPortal(<div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/55 p-3 backdrop-blur-sm sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) onToggle(); }}>
    <section role="dialog" aria-modal="true" aria-labelledby="interview-question-list-title" className="flex h-[min(92dvh,1000px)] w-[min(96vw,1280px)] max-w-[1280px] flex-col overflow-hidden rounded-3xl border border-white/70 bg-[#f7faf8] shadow-2xl">
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-6 sm:py-4"><div className="flex min-w-0 items-center gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-700 text-white"><ListOrdered className="h-5 w-5" /></span><div className="min-w-0"><h2 id="interview-question-list-title" className="whitespace-normal break-words text-sm font-extrabold text-slate-900 sm:text-base">질문 목록</h2><p className="mt-0.5 whitespace-normal break-words text-[10px] text-emerald-700 sm:text-xs">{personalized && job ? `${job.company} · ${job.title} 맞춤 질문` : `면접 질문 목록 · ${modeLabel}`}</p></div></div><button type="button" onClick={onToggle} aria-label="질문 목록 닫기" title="닫기" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100"><X className="h-4 w-4" /></button></header>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-3 sm:p-5"><div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-100 bg-white p-4"><div className="min-w-0"><p className="text-sm font-extrabold text-slate-800">{personalized && job ? `${job.company} · ${job.title} 맞춤 질문` : '면접 연습 질문'}</p><p className="mt-1 text-xs leading-5 text-slate-500">{personalized ? '질문을 누르면 답변 예시와 힌트를 볼 수 있어요.' : job && resume ? (loading ? '선택한 자료를 바탕으로 질문을 준비하고 있어요…' : notice || '질문을 누르면 답변 예시와 힌트를 볼 수 있어요.') : '질문을 누르면 답변 예시와 힌트를 볼 수 있어요.'}</p></div><span className="shrink-0 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800">{questionList.length}개 질문</span></div>
        <ol className="grid grid-cols-1 gap-3 xl:grid-cols-2">{questionList.map((item, index) => {
          const questionKey = `${mode}-${typeof item === 'string' ? index : item.id || index}`;
          const isOpen = openQuestionKey === questionKey;
          const guidance = guidanceFor(item);
          return <li key={questionKey} className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><button type="button" aria-expanded={isOpen} onClick={() => setOpenQuestionKey(isOpen ? null : questionKey)} className="flex w-full items-start gap-3 p-4 text-left text-slate-700 transition hover:bg-emerald-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-500"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-xs font-extrabold text-emerald-800">{String(index + 1).padStart(2, '0')}</span><span className="min-w-0 flex-1">{typeof item !== 'string' && item.category && <small className="mb-1 block text-[10px] font-bold text-emerald-700">{item.category}</small>}<span className="block text-sm leading-6 sm:text-[15px]">{promptFor(item)}</span><span className="mt-2 flex items-center gap-1 text-[11px] font-bold text-emerald-700">{isOpen ? '예시와 힌트 닫기' : '답변 예시와 힌트 보기'}<ChevronDown className={`h-3.5 w-3.5 transition-transform ${isOpen ? 'rotate-180' : ''}`} /></span></span></button>{isOpen && <div className="border-t border-emerald-100 bg-[#f4faf6] px-4 py-3"><p className="text-[11px] font-extrabold text-slate-800">답변 예시 <span className="font-normal text-slate-500">(괄호 안을 본인 경험으로 바꿔 주세요)</span></p><p className="mt-1 rounded-xl bg-white p-3 text-xs leading-6 text-slate-700">{guidance.example}</p><p className="mt-3 text-[11px] font-extrabold text-slate-800">답변 힌트</p><ul className="mt-1 space-y-1">{guidance.hints.map((hint) => <li key={hint} className="flex gap-2 text-xs leading-5 text-slate-600"><span className="text-emerald-600">•</span>{hint}</li>)}</ul></div>}</li>;
        })}</ol>
      </div>
    </section>
  </div>, document.body);
}

function formatDate(value) {
  if (!value) return '';
  return new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

function suggestJobFields(text) {
  const lines = text.split(/\r?\n/).map((line) => line.replace(/\s+/g, ' ').replace(/^[-•|\s]+|[-•|\s]+$/g, '').trim()).filter(Boolean);
  const companyIndex = lines.findIndex((line) => /^(?:회사명|기업명|회사|기업)(?:\s*[:：])?$/.test(line) || /^(?:회사명|기업명|회사|기업)\s*[:：]/.test(line));
  const companyLine = companyIndex >= 0 ? lines[companyIndex] : '';
  const company = companyLine.replace(/^(?:회사명|기업명|회사|기업)\s*[:：]?\s*/, '')
    || (companyIndex >= 0 ? lines[companyIndex + 1] || '' : '')
    || lines.slice(0, 20).find((line) => /(?:\(주\)|㈜|주식회사|유한회사)/.test(line) && line.length <= 100)
    || '';
  const titleIndex = lines.findIndex((line) => /^(?:모집\s*직무|모집\s*분야|채용\s*분야|직무명|포지션)(?:\s*[:：])?$/.test(line) || /^(?:모집\s*직무|모집\s*분야|채용\s*분야|직무명|포지션)\s*[:：]/.test(line));
  const roleLine = titleIndex >= 0 ? lines[titleIndex] : '';
  let title = roleLine.replace(/^(?:모집\s*직무|모집\s*분야|채용\s*분야|직무명|포지션)\s*[:：]?\s*/, '')
    || (titleIndex >= 0 ? lines[titleIndex + 1] || '' : '')
    || lines.slice(0, 15).find((line) => line.length >= 6 && line.length <= 120 && !/GOODVIBE|INTERVIEW PREP|채용\s*공고|사람인|출처\s*:/i.test(line) && !/(?:마감|확인일|경력|학력|근무지)\s*[:：]/.test(line) && /개발자|채용|모집|엔지니어/.test(line))
    || lines.slice(0, 20).find((line) => line.length >= 4 && line.length <= 60 && line !== company && !/GOODVIBE|INTERVIEW PREP|사람인|지원자격|주요업무|복리후생|근무조건|마감일|접수기간|채용\s*공고|^회사명$|^기업명$/i.test(line))
    || '';
  title = title.split(/(?:입니다|합니다)[.!?]?\s*/)[0].trim();
  title = title.replace(/\s+채용$/, '').slice(0, 150);
  return { company: company.slice(0, 150), title };
}

function JobDescriptionText({ text }) {
  const lines = String(text || '').replace(/\r/g, '').split('\n').map((line) => line.replace(/\s+/g, ' ').trim());
  const headingPattern = /^(?:\[([^\]]{1,40})\]|【([^】]{1,40})】|모집\s*(?:분야|직무|요강)|주요\s*업무|담당\s*업무|자격\s*요건|우대\s*사항|근무\s*조건|복리\s*후생|채용\s*절차|전형\s*일정|지원\s*방법|접수\s*기간|제출\s*서류|기업\s*소개|직무\s*소개)(?:\s*[:：])?$/;
  const factLabels = new Set(['성격', '경력', '학력', '근무형태', '고용형태', '근무지역', '근무지', '급여', '모집인원', '접수기간', '지원자격']);
  const bulletPattern = /^(?:[-*•▪●◦·]|※|\d+[.)])\s*(.+)$/;
  const blocks = [];
  const isStructureLine = (line) => !line || headingPattern.test(line) || bulletPattern.test(line) || factLabels.has(line) || /^(회사명|모집\s*직무|근무\s*조건|급여)\s*[:：]/.test(line);

  for (let index = 0; index < lines.length;) {
    const line = lines[index];
    if (!line) { index += 1; continue; }
    const heading = line.match(headingPattern);
    if (heading) {
      const headingText = (heading[1] || heading[2] || line).replace(/\s+/g, ' ').trim();
      const previousBlock = blocks[blocks.length - 1];
      if (previousBlock?.type !== 'heading' || previousBlock.text !== headingText) {
        blocks.push({ type: 'heading', text: headingText });
      }
      index += 1;
      continue;
    }
    const bullet = line.match(bulletPattern);
    if (bullet) {
      blocks.push({ type: 'bullet', text: bullet[1] });
      index += 1;
      continue;
    }
    const inlineFact = line.match(/^(회사명|모집\s*직무|근무\s*조건|급여)\s*[:：]\s*(.+)$/);
    if (inlineFact) {
      blocks.push({ type: 'fact', label: inlineFact[1], text: inlineFact[2] });
      index += 1;
      continue;
    }
    if (factLabels.has(line) && lines[index + 1] && !isStructureLine(lines[index + 1])) {
      blocks.push({ type: 'fact', label: line, text: lines[index + 1] });
      index += 2;
      continue;
    }

    const paragraph = [line];
    index += 1;
    while (index < lines.length && lines[index] && !isStructureLine(lines[index])) {
      paragraph.push(lines[index]);
      index += 1;
    }
    blocks.push({ type: 'paragraph', text: paragraph.join(' ') });
  }

  return <div className="space-y-3">
    {blocks.map((block, index) => {
      if (block.type === 'heading') return <h3 key={`heading-${index}`} className="border-l-2 border-emerald-500 py-0.5 pl-2 text-sm font-extrabold leading-5 text-emerald-800">{block.text}</h3>;
      if (block.type === 'fact') return <dl key={`fact-${index}`} className="grid grid-cols-[72px_minmax(0,1fr)] gap-2 rounded-lg border border-slate-100 bg-white px-3 py-2"><dt className="text-xs font-semibold leading-5 text-slate-500">{block.label}</dt><dd className="break-words text-sm font-medium leading-5 text-slate-700">{block.text}</dd></dl>;
      if (block.type === 'bullet') return <div key={`bullet-${index}`} className="flex min-w-0 gap-2 pl-1 text-sm leading-6 text-slate-700"><span className="shrink-0 text-emerald-600">•</span><p className="min-w-0 break-words">{block.text}</p></div>;
      return <p key={`paragraph-${index}`} className="break-words text-sm leading-6 text-slate-700">{block.text}</p>;
    })}
  </div>;
}

function getJobConditionHighlights(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n').map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const fields = [
    { label: '경력', aliases: ['경력사항', '경력'] },
    { label: '학력', aliases: ['최종학력', '학력'] },
    { label: '근무형태', aliases: ['근무 형태', '근무형태', '고용형태'] },
  ];

  return fields.flatMap(({ label, aliases }) => {
    const sortedAliases = [...aliases].sort((left, right) => right.length - left.length);
    const exactIndex = lines.findIndex((line) => sortedAliases.some((alias) => line === alias || line === `${alias}:` || line === `${alias}：`));
    let value = exactIndex >= 0 ? lines[exactIndex + 1] || '' : '';
    if (!value) {
      for (const line of lines) {
        const alias = sortedAliases.find((candidate) => line.startsWith(candidate));
        if (!alias || line.length <= alias.length) continue;
        value = line.slice(alias.length).replace(/^\s*[:：]?\s*/, '').trim();
        if (value) break;
      }
    }
    return value ? [{ label, value: value.slice(0, 48) }] : [];
  });
}

async function extractJobFileText(file) {
  const extension = file.name.split('.').pop()?.toLowerCase();
  if (extension === 'pdf') {
    const document = await pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    const pages = [];
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      const positionedItems = [];
      for (const item of content.items) {
        const value = (item.str || '').trim();
        if (!value) continue;
        const x = item.transform?.[4] || 0;
        const y = item.transform?.[5] || 0;
        positionedItems.push({ x, y, value });
      }
      // Sort once, then group adjacent baselines. The former lines.find() scan
      // compared every text item against every existing line on dense PDFs.
      positionedItems.sort((left, right) => right.y - left.y || left.x - right.x);
      const lines = [];
      for (const item of positionedItems) {
        let line = lines[lines.length - 1];
        if (!line || Math.abs(line.y - item.y) >= 4) {
          line = { y: item.y, items: [] };
          lines.push(line);
        }
        line.items.push(item);
      }
      pages.push(lines.map((line) => line.items.map((item) => item.value).join(' ')).join('\n'));
    }
    return pages.join('\n').trim();
  }
  if (extension === 'docx') {
    const { default: mammoth } = await import('mammoth');
    const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    return result.value.trim();
  }
  if (extension === 'txt') {
    const bytes = await file.arrayBuffer();
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes).trim();
    } catch {
      return new TextDecoder('euc-kr').decode(bytes).trim();
    }
  }
  throw new Error('PDF, DOCX, TXT 파일만 첨부할 수 있습니다.');
}

export default function InterviewPage({ user, onLogin }) {
  const location = useLocation();
  const interviewParams = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const autoStartConsumed = useRef(false);
  const [mode, setMode] = useState('competency');
  const [jobs, setJobs] = useState([]);
  const [resumes, setResumes] = useState([]);
  const [jobId, setJobId] = useState('');
  const [resumeId, setResumeId] = useState('');
  const [listsLoading, setListsLoading] = useState(true);
  const [interview, setInterview] = useState(null);
  const [messages, setMessages] = useState([]);
  const [answers, setAnswers] = useState([]);
  const [input, setInput] = useState('');
  const [stage, setStage] = useState('setup');
  const [questionIndex, setQuestionIndex] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [guestMaterialNoticeVisible, setGuestMaterialNoticeVisible] = useState(true);
  const [attachedResumeBusy, setAttachedResumeBusy] = useState(false);
  const [attachedJobBusy, setAttachedJobBusy] = useState(false);
  const [jobParsingBusy, setJobParsingBusy] = useState(false);
  const [jobAttachment, setJobAttachment] = useState(null);
  const [jobCompany, setJobCompany] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [jobSourceUrl, setJobSourceUrl] = useState('');
  const [jobInfoFetched, setJobInfoFetched] = useState(false);
  const [jobInfoClearedForUrl, setJobInfoClearedForUrl] = useState(false);
  const [jobDescription, setJobDescription] = useState('');
  const [questionPreview, setQuestionPreview] = useState(null);
  const [questionPreviewLoading, setQuestionPreviewLoading] = useState(false);
  const [questionPreviewOpen, setQuestionPreviewOpen] = useState(false);
  const scrollRef = useRef(null);
  const answerRef = useRef(null);
  const jobUrlRequestRef = useRef('');

  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(''), 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (!error) return undefined;
    const timer = window.setTimeout(() => setError(''), 5000);
    return () => window.clearTimeout(timer);
  }, [error]);

  const questions = interview?.questions || [];
  const currentQuestion = questions[questionIndex];
  const currentAnswer = answers.find((item) => item.question_id === currentQuestion?.id);
  const selectedMode = MODES.find((item) => item.id === mode) || MODES[0];
  const isMember = Boolean(user?.id);
  const questionPreviewKey = `${jobId}:${resumeId}:${mode}`;
  const selectedPreviewQuestions = questionPreview?.key === questionPreviewKey ? questionPreview.questions : null;
  const resume = resumes.find((item) => item.id === resumeId);
  const job = jobs.find((item) => item.id === jobId);
  const showSelectedJobInfo = Boolean(job && !jobInfoClearedForUrl);
  const canStartInterview = Boolean(job && resume) && !listsLoading && !loading;
  const setupReason = (() => {
    if (listsLoading) return { title: '자료 목록을 불러오는 중이에요', detail: '공고와 이력서 목록이 준비되면 선택할 수 있습니다.', ready: false };
    if (!job && !resume) {
      if (jobs.length === 0 && resumes.length === 0) return { title: '공고와 이력서를 모두 준비해야 해요', detail: '아래에서 공고와 이력서를 바로 첨부하거나 저장된 자료를 선택해 주세요.', ready: false };
      if (jobs.length === 0) return { title: '선택할 채용 공고가 없어요', detail: '이력서가 준비되어 있어요. 공고 파일이나 URL을 첨부하거나 저장된 공고를 선택해 주세요.', ready: false };
      if (resumes.length === 0) return { title: '선택할 이력서가 없어요', detail: '공고가 준비되어 있어요. 면접에 사용할 이력서·자기소개서를 첨부하거나 저장된 이력서를 선택해 주세요.', ready: false };
      return { title: '공고와 이력서를 선택해 주세요', detail: '두 자료가 모두 선택되어야 면접을 시작할 수 있습니다.', ready: false };
    }
    if (!job) return { title: '채용 공고를 선택해야 해요', detail: resumes.length ? '이력서가 준비되어 있어요. 공고 파일이나 URL을 첨부하거나 저장된 공고를 선택해 주세요.' : '공고를 첨부하거나 저장된 공고에서 선택해 주세요.', ready: false };
    if (!resume) return { title: '이력서를 선택해야 해요', detail: jobs.length ? '공고가 첨부되어 있어요. 이력서·자기소개서를 첨부하거나 저장된 이력서를 선택해 주세요.' : '이력서를 첨부하거나 저장된 이력서에서 선택해 주세요.', ready: false };
    if (loading) return { title: '면접 질문을 준비하고 있어요', detail: '잠시만 기다리면 면접이 시작됩니다.', ready: false };
    return { title: '면접 준비가 완료됐어요', detail: `${job.company} · ${job.title} 공고와 ${resume.headline || resume.name} 이력서로 면접을 시작할 수 있습니다.`, ready: true };
  })();
  useEffect(() => {
    if (isMember || stage !== 'setup') {
      setGuestMaterialNoticeVisible(true);
      return undefined;
    }
    setGuestMaterialNoticeVisible(true);
    const timer = window.setTimeout(() => setGuestMaterialNoticeVisible(false), 5_000);
    return () => window.clearTimeout(timer);
  }, [isMember, stage]);

  useEffect(() => {
    // 비회원은 저장 목록을 사용할 수 없으므로 회원용 목록 API를 호출하지 않는다.
    // 이렇게 해야 백엔드가 잠시 준비되지 않은 상태에서도 첨부 화면이 오류 알림 없이 열린다.
    if (!isMember) {
      setJobs([]);
      setResumes([]);
      setListsLoading(false);
      return undefined;
    }
    let active = true;
    Promise.all([apiRequest('/jobs'), apiRequest('/resumes')])
      .then(([jobRecords, resumeRecords]) => {
        if (!active) return;
        const records = Array.isArray(jobRecords) ? jobRecords : [];
        // The jobs API returns records in insertion order and omits created_at.
        // Reverse it so the most recently registered item wins when timestamps are unavailable.
        const { uniqueJobs } = deduplicateJobs(records, { newestFirst: false });
        setJobs(uniqueJobs);
        const requestedJobId = interviewParams.get('jobId');
        const requestedResumeId = interviewParams.get('resumeId');
        setJobId((currentId) => {
          if (requestedJobId && uniqueJobs.some((item) => item.id === requestedJobId)) return requestedJobId;
          const selectedJob = records.find((item) => item.id === currentId);
          if (!selectedJob) return currentId;
          return uniqueJobs.find((item) => sameJob(item, selectedJob))?.id || currentId;
        });
        const savedResumes = Array.isArray(resumeRecords) ? resumeRecords : [];
        setResumes(savedResumes);
        if (requestedResumeId && savedResumes.some((item) => item.id === requestedResumeId)) setResumeId(requestedResumeId);
      })
      .catch((requestError) => {
        if (active) setNotice(requestError.message || '저장된 공고와 이력서를 불러오지 못했습니다. 다시 불러와 주세요.');
      })
      .finally(() => { if (active) setListsLoading(false); });
    return () => { active = false; };
  }, [isMember, interviewParams]);

  useEffect(() => {
    if (interviewParams.get('autostart') !== '1' || autoStartConsumed.current || listsLoading || stage !== 'setup' || loading || !job || !resume) return;
    autoStartConsumed.current = true;
    void startInterview(mode);
  // startInterview uses the current selection and is declared below; the job/resume
  // objects and stage dependencies ensure this runs only after both records load.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [interviewParams, listsLoading, stage, loading, job, resume, mode]);

  useEffect(() => {
    if (!jobId || !resumeId) return undefined;
    let active = true;
    setQuestionPreviewLoading(true);
    apiRequest('/interviews/question-preview', {
      method: 'POST',
      body: { job_id: jobId, resume_id: resumeId, mode },
    })
      .then((result) => {
        if (!active) return;
        setQuestionPreview({ key: questionPreviewKey, questions: result.questions || [], notice: result.notice || '저장한 자료로 만든 질문입니다.' });
      })
      .catch((previewError) => {
        if (!active) return;
        setQuestionPreview({ key: questionPreviewKey, questions: [], notice: `${previewError.message} 일반 질문 예시를 표시합니다.` });
      })
      .finally(() => { if (active) setQuestionPreviewLoading(false); });
    return () => { active = false; };
  }, [jobId, resumeId, mode, questionPreviewKey]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, loading]);

  useEffect(() => {
    if (stage === 'main' || stage === 'follow_up') answerRef.current?.focus();
  }, [stage]);

  const startInterview = async (nextMode = mode) => {
    if (!job || !resume) {
      setError('면접을 시작하려면 채용 공고와 이력서를 모두 선택해 주세요.');
      return;
    }
    setLoading(true);
    setError('');
    setNotice('');
    try {
      const session = await apiRequest('/interviews', {
        method: 'POST',
        body: { mode: nextMode, job_id: jobId, resume_id: resumeId },
      });
      if (!session.questions?.length) throw new Error('질문을 만들지 못했습니다. 다시 시작해 주세요.');
      setMode(nextMode);
      setInterview(session);
      setAnswers([]);
      setQuestionIndex(0);
      setInput('');
      setQuestionPreviewOpen(false);
      setStage('main');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      setMessages([{ sender: 'ai', text: `안녕하세요. ${job?.title || resume?.headline || '지원 직무'} 면접을 시작하겠습니다. 답변은 편하게 작성해 주세요.\n\n${session.questions[0].prompt}`, kind: 'question' }]);
    } catch (requestError) {
      setError(requestError.message || '면접을 시작하지 못했습니다.');
    } finally {
      setLoading(false);
    }
  };

  const selectInterviewMode = (nextMode) => {
    if (nextMode === mode) return;
    if (stage === 'setup') {
      setMode(nextMode);
      return;
    }
    if (input.trim() && !window.confirm('입력 중인 답변은 아직 저장되지 않았습니다. 답변을 버리고 선택한 유형의 새 면접을 시작할까요? 이미 전송한 답변은 기존 연습 기록에 남습니다.')) return;
    void startInterview(nextMode);
  };

  const attachResumeFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setAttachedResumeBusy(true);
    setError('');
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error('이력서 파일은 10MB 이하로 첨부해 주세요.');
      const formData = new FormData();
      formData.append('file', file);
      const extracted = await apiUpload('/resumes/extract', formData);
      const saved = await apiRequest('/resumes', {
        method: 'POST',
        body: {
          name: file.name.replace(/\.(pdf|docx|xlsx|xls|hwp|hwpx)$/i, '').slice(0, 100) || '첨부 이력서',
          headline: '',
          summary: extracted.summary || '',
          content: extracted.extracted_text || '',
          skills: extracted.skills || [],
          sections: { education: [], experience: [], projects: [], certifications: [], training: [], activities: [] },
        },
      });
      setResumes((current) => [saved, ...current.filter((item) => item.id !== saved.id)]);
      setResumeId(saved.id);
      setNotice(isMember
        ? '첨부한 이력서를 회원 자료에 저장하고 면접 선택란에 추가했습니다.'
        : '첨부한 이력서를 이번 면접에서 사용할 수 있도록 임시로 불러왔습니다. 비회원 자료는 저장되지 않습니다.');
    } catch (requestError) {
      setError(requestError.message || '이력서를 첨부해 저장하지 못했습니다.');
    } finally {
      setAttachedResumeBusy(false);
    }
  };

  const registerAttachedJob = async ({ company, title, description, sourceUrl }) => {
    if (!description.trim()) throw new Error('공고 본문을 읽지 못했습니다. 파일이나 URL을 확인해 주세요.');
    const formData = new FormData();
    formData.append('company', company.trim() || '회사명 확인 필요');
    formData.append('title', title.trim() || '모집 직무 확인 필요');
    formData.append('source_url', sourceUrl || '');
    formData.append('description', description.trim().slice(0, 5_000));

    setAttachedJobBusy(true);
    try {
      const saved = await apiUpload('/jobs/attach', formData);
      const { uniqueJobs } = deduplicateJobs([saved, ...jobs.filter((item) => item.id !== saved.id)]);
      const selectedJob = uniqueJobs.find((item) => sameJob(item, saved)) || saved;
      setJobs(uniqueJobs);
      setJobId(selectedJob.id);
      setJobAttachment(null);
      setJobCompany(selectedJob.company || company.trim());
      setJobTitle(selectedJob.title || title.trim());
      setJobSourceUrl(selectedJob.source_url || sourceUrl || '');
      setJobDescription((selectedJob.description || description).slice(0, 5_000));
      setJobInfoClearedForUrl(false);
      setNotice(isMember
        ? '공고를 회원 자료에 저장하고 선택했습니다. 회사 정보 카드에서 상세 내용을 확인할 수 있어요.'
        : '공고를 선택했습니다. 회사 정보 카드에서 상세 내용을 확인할 수 있어요. 비회원 자료는 저장되지 않습니다.');
      return selectedJob;
    } finally {
      setAttachedJobBusy(false);
    }
  };

  const saveAttachedJob = async (event) => {
    event.preventDefault();
    if (!jobAttachment && !jobDescription.trim() && !jobSourceUrl.trim()) {
      setError('공고 URL을 입력하거나 파일·공고 내용을 첨부해 주세요.');
      return;
    }
    setError('');
    try {
      let company = jobCompany.trim();
      let title = jobTitle.trim();
      let description = jobDescription.trim();
      let sourceUrl = jobSourceUrl.trim();
      if (!jobAttachment && !description && sourceUrl) {
        setNotice('URL에서 공고 내용을 가져오는 중…');
        const extracted = await apiRequest('/jobs/extract-url', { method: 'POST', body: { url: sourceUrl } });
        company ||= extracted.company || '';
        title ||= extracted.title || '';
        description = (extracted.description || '').slice(0, 5_000);
        sourceUrl = extracted.source_url || sourceUrl;
        setJobCompany(company);
        setJobTitle(title);
        setJobDescription(description);
        setJobSourceUrl(sourceUrl);
      }
      await registerAttachedJob({ company, title, description, sourceUrl });
    } catch (requestError) {
      setError(requestError.message || '공고를 첨부해 저장하지 못했습니다.');
    }
  };

  const fetchJobUrl = async (requestedUrl = jobSourceUrl.trim()) => {
    if (!requestedUrl) {
      setError('먼저 채용 공고 URL을 입력해 주세요.');
      return;
    }
    if (jobUrlRequestRef.current === requestedUrl) return;
    setJobInfoFetched(false);
    jobUrlRequestRef.current = requestedUrl;
    setJobParsingBusy(true);
    setError('');
    setNotice('URL에서 공고 내용을 가져오는 중…');
    try {
      const extracted = await apiRequest('/jobs/extract-url', { method: 'POST', body: { url: requestedUrl } });
      const sourceUrl = extracted.source_url || requestedUrl;
      const sourceHost = (() => { try { return new URL(sourceUrl).hostname.replace(/^www\./, ''); } catch { return ''; } })();
      const company = extracted.company || sourceHost || '회사명 확인 필요';
      const title = extracted.title || '모집 직무 확인 필요';
      const description = (extracted.description || '').slice(0, 5_000);
      setJobCompany(company);
      setJobTitle(title);
      setJobDescription(description);
      setJobInfoFetched(true);
      setJobInfoClearedForUrl(false);
      setJobSourceUrl('');
      await registerAttachedJob({
        company,
        title,
        description,
        sourceUrl,
      });
      setJobSourceUrl('');
    } catch (requestError) {
      setNotice('');
      setError(requestError.message || 'URL에서 공고 내용을 가져오지 못했습니다.');
    } finally {
      if (jobUrlRequestRef.current === requestedUrl) jobUrlRequestRef.current = '';
      setJobParsingBusy(false);
    }
  };

  const parseJobAttachment = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setJobAttachment(file);
    setJobInfoFetched(false);
    setJobParsingBusy(true);
    setError('');
    setJobCompany('');
    setJobTitle('');
    setJobSourceUrl('');
    setJobInfoFetched(false);
    setJobDescription('');
    setNotice('공고 파일에서 글자와 정보를 추출하고 있습니다.');
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error('공고 파일은 10MB 이하로 첨부해 주세요.');
      const text = (await extractJobFileText(file)).split(/\r?\n/).map((line) => line.trim()).filter(Boolean).join('\n').slice(0, 5_000);
      if (!text) {
        throw new Error(file.name.toLowerCase().endsWith('.pdf')
          ? 'PDF에서 선택 가능한 글자를 찾지 못했습니다. 스캔 이미지 PDF라면 TXT나 DOCX로 변환하거나 공고 내용을 직접 붙여 넣어 주세요.'
          : '파일에서 읽을 수 있는 공고 내용을 찾지 못했습니다. 파일을 확인해 주세요.');
      }
      const { company, title } = suggestJobFields(text);
      const sourceUrl = text.match(/https?:\/\/[^\s<>]+/)?.[0]?.replace(/[).,;]+$/, '') || '';
      await registerAttachedJob({
        company: company || '회사명 확인 필요',
        title: title || file.name.replace(/\.[^.]+$/, '').slice(0, 145) || '모집 직무 확인 필요',
        description: text,
        sourceUrl,
      });
    } catch (requestError) {
      setJobAttachment(null);
      setNotice('');
      setError(requestError.message || '공고 파일을 읽지 못했습니다. PDF·DOCX·TXT 파일인지 확인해 주세요.');
    } finally {
      setJobParsingBusy(false);
    }
  };

  const saveAnswers = async (updatedAnswers) => {
    await apiRequest(`/interviews/${encodeURIComponent(interview.id)}`, {
      method: 'PATCH',
      body: { answers: updatedAnswers.map(({ question_id, answer, follow_up_answer, follow_up_prompt, feedback }) => ({ question_id, answer, follow_up_answer, follow_up_prompt: follow_up_prompt || null, feedback: feedback || null })) },
    });
    setAnswers(updatedAnswers);
  };

  const finishQuestion = async (mainAnswer, followUpAnswer, addUserMessage = true) => {
    const question = currentQuestion;
    if (!question) return;
    setLoading(true);
    setError('');
    const prior = answers.find((item) => item.question_id === question.id);
    const entry = { question_id: question.id, answer: mainAnswer || prior?.answer || '', follow_up_answer: followUpAnswer || '', follow_up_prompt: prior?.follow_up_prompt || null, feedback: null };
    try {
      let feedback;
      try {
        feedback = await apiRequest(`/interviews/${encodeURIComponent(interview.id)}/feedback`, {
          method: 'POST',
          body: { question_id: question.id, answer: entry.answer, follow_up_answer: entry.follow_up_answer },
        });
      } catch (feedbackError) {
        setNotice(`답변은 저장했지만 피드백을 불러오지 못했습니다. ${feedbackError.message || ''}`.trim());
      }
      if (feedback) entry.feedback = feedback;
      const updatedAnswers = [...answers.filter((item) => item.question_id !== question.id), entry];
      await saveAnswers(updatedAnswers);
      const nextIndex = questionIndex + 1;
      setMessages((current) => [
        ...current,
        ...(addUserMessage && followUpAnswer ? [{ sender: 'user', text: followUpAnswer, kind: 'answer' }] : []),
        { sender: 'ai', text: '현재 질문을 마쳤습니다. 답변별 코칭은 채팅 아래에서 확인할 수 있어요.', kind: 'system' },
      ]);
      setQuestionIndex(nextIndex);
      setStage('between_questions');
      setInput('');
    } catch (requestError) {
      setError(requestError.message || '답변을 저장하지 못했습니다. 입력한 답변은 유지했습니다.');
    } finally {
      setLoading(false);
    }
  };

  const handleSend = async (event) => {
    event.preventDefault();
    const value = input.trim();
    if (!value || loading || !currentQuestion) return;
    setInput('');
    if (stage === 'main') {
      setLoading(true);
      setError('');
      let entry = { question_id: currentQuestion.id, answer: value, follow_up_answer: '', follow_up_prompt: null, feedback: null };
      try {
        const followUp = await apiRequest(`/interviews/${encodeURIComponent(interview.id)}/follow-up`, {
          method: 'POST',
          body: { question_id: currentQuestion.id, answer: value },
        });
        entry = { ...entry, follow_up_prompt: followUp.follow_up_prompt };
        const updatedAnswers = [...answers.filter((item) => item.question_id !== currentQuestion.id), entry];
        await saveAnswers(updatedAnswers);
        if (followUp.source === 'rules') setNotice(followUp.notice);
        setMessages((current) => [...current, { sender: 'user', text: value, kind: 'answer' }, { sender: 'ai', text: followUp.follow_up_prompt, kind: 'follow_up' }]);
        setStage('follow_up');
      } catch (requestError) {
        setInput(value);
        setError(requestError.message || '답변을 저장하지 못했습니다. 다시 시도해 주세요.');
      } finally {
        setLoading(false);
      }
      return;
    }
    if (stage === 'follow_up') await finishQuestion(currentAnswer?.answer || '', value);
  };

  const skipFollowUp = async () => {
    if (!currentAnswer?.answer || loading) return;
    setMessages((current) => [...current, { sender: 'ai', text: '후속 답변 없이 현재 내용으로 코칭할게요.', kind: 'system' }]);
    await finishQuestion(currentAnswer.answer, '', false);
  };

  const continueInterview = async () => {
    if (!interview || stage !== 'between_questions' || loading) return;
    setLoading(true);
    setError('');
    try {
      const generated = await apiRequest(`/interviews/${encodeURIComponent(interview.id)}/next-question`, { method: 'POST' });
      setInterview((current) => current ? { ...current, questions: [...current.questions, generated.question] } : current);
      setMessages((current) => [...current, { sender: 'ai', text: `다음 질문입니다.\n\n${generated.question.prompt}`, kind: 'question' }]);
      if (generated.source === 'rules') setNotice(generated.notice);
      setStage('main');
    } catch (requestError) {
      setError(requestError.message || '다음 질문을 준비하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setLoading(false);
    }
  };

  const restart = () => {
    setStage('setup');
    setInterview(null);
    setMessages([]);
    setAnswers([]);
    setInput('');
    setError('');
    setNotice('');
    setQuestionIndex(0);
  };

  const discardGuestMaterials = async () => {
    if (isMember) return true;
    const jobIds = [...new Set([...jobs.map((item) => item.id), jobId].filter(Boolean))];
    const resumeIds = [...new Set([...resumes.map((item) => item.id), resumeId].filter(Boolean))];
    const deletions = [
      ...jobIds.map((id) => apiRequest(`/jobs/${encodeURIComponent(id)}`, { method: 'DELETE' })),
      ...resumeIds.map((id) => apiRequest(`/resumes/${encodeURIComponent(id)}`, { method: 'DELETE' })),
    ];
    const results = await Promise.allSettled(deletions);
    setJobs([]);
    setResumes([]);
    setJobId('');
    setResumeId('');
    setJobCompany('');
    setJobTitle('');
    setJobSourceUrl('');
    setJobDescription('');
    setJobAttachment(null);
    setJobInfoFetched(false);
    return results.every((result) => result.status === 'fulfilled');
  };

  const endInterview = async () => {
    if (!interview || stage !== 'between_questions' || !questions.length || answers.filter((answer) => answer.answer?.trim()).length < questions.length) {
      setError('현재 질문의 답변을 마친 뒤 면접을 종료할 수 있습니다.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      let guestMaterialsRemoved = true;
      if (isMember) {
        await apiRequest(`/interviews/${encodeURIComponent(interview.id)}`, {
          method: 'PATCH',
          body: { completed: true },
        });
      } else {
        await apiRequest(`/interviews/${encodeURIComponent(interview.id)}`, { method: 'DELETE' });
        guestMaterialsRemoved = await discardGuestMaterials();
      }
      setStage('setup');
      setInterview(null);
      setMessages([]);
      setAnswers([]);
      setInput('');
      setQuestionIndex(0);
      setNotice(isMember ? '면접 연습을 완료했습니다. 답변과 피드백은 마이페이지에서 다시 볼 수 있습니다.' : guestMaterialsRemoved ? '' : '\uBE44\uD68C\uC6D0 \uC784\uC2DC \uC790\uB8CC \uC0AD\uC81C\uB97C \uD655\uC778\uD558\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4.');
    } catch (requestError) {
      setError(requestError.message || '면접 완료 상태를 저장하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setLoading(false);
    }
  };

  const abandonInterview = async () => {
    if (!interview || loading) return;
    const confirmMessage = isMember
      ? '면접 연습을 포기할까요? 완료 횟수에는 포함되지 않으며, 작성한 기록은 마이페이지 휴지통으로 이동합니다.'
      : '면접 연습을 포기할까요? 완료 횟수에는 포함되지 않으며, 이번 방문 기록은 삭제됩니다.';
    if (!window.confirm(confirmMessage)) return;
    setLoading(true);
    setError('');
    try {
      await apiRequest(`/interviews/${encodeURIComponent(interview.id)}`, { method: 'DELETE' });
      const guestMaterialsRemoved = isMember ? true : await discardGuestMaterials();
      setStage('setup');
      setInterview(null);
      setMessages([]);
      setAnswers([]);
      setInput('');
      setQuestionIndex(0);
      const abandonmentNotice = '면접 연습을 포기했습니다. 완료 횟수에는 포함되지 않습니다.';
      setNotice(abandonmentNotice);
      if (!guestMaterialsRemoved) setError('\uBE44\uD68C\uC6D0 \uC784\uC2DC \uC790\uB8CC \uC0AD\uC81C\uB97C \uD655\uC778\uD558\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4.');
      window.setTimeout(() => {
        setNotice((currentNotice) => currentNotice === abandonmentNotice ? '' : currentNotice);
      }, 5_000);
    } catch (requestError) {
      setError(requestError.message || '미완료 상태를 저장하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setLoading(false);
    }
  };

  const renderMaterialsPanel = (memberMode) => {
    const jobUpload = <form onSubmit={(event) => void saveAttachedJob(event)} className="min-w-0 space-y-1.5">
      <p className="text-sm leading-5 text-slate-600">URL을 넣고 기업 정보를 불러오세요.</p>
      <div className="grid min-w-0 grid-cols-1 gap-2"><input type="url" value={jobSourceUrl} onFocus={() => { setJobInfoFetched(false); setJobInfoClearedForUrl(true); setJobCompany(''); setJobTitle(''); setJobDescription(''); }} onChange={(event) => { setJobSourceUrl(event.target.value); setJobInfoFetched(false); setJobInfoClearedForUrl(true); }} maxLength={2000} placeholder="채용 공고 URL을 입력하세요" aria-label="채용 공고 URL" className="interview-matched-control h-12 min-h-12 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-3 text-base" /><button type="button" onClick={() => void fetchJobUrl()} disabled={jobParsingBusy || attachedJobBusy || !jobSourceUrl.trim()} aria-hidden={!jobSourceUrl.trim()} tabIndex={jobSourceUrl.trim() ? 0 : -1} className={`interview-matched-control w-full whitespace-normal break-words rounded-lg border border-emerald-200 bg-white px-3 py-2 text-center text-base font-bold text-emerald-800 disabled:opacity-50 ${jobSourceUrl.trim() ? 'visible' : 'invisible'}`}>{jobParsingBusy ? '불러오는 중…' : '기업 정보 불러오기'}</button><label title="채용 공고 파일(PDF, DOCX, TXT)에서 기업·직무 정보를 읽습니다" className="interview-matched-control flex min-w-0 w-full cursor-pointer flex-wrap items-center justify-center rounded-lg border border-slate-200 bg-white px-3 py-2 text-center text-base font-bold leading-5 text-slate-700 [overflow-wrap:anywhere] hover:bg-slate-100">{jobParsingBusy ? '파일 읽는 중…' : jobAttachment?.name || '공고 파일 불러오기'}<input type="file" accept=".pdf,.docx,.txt,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className="sr-only" disabled={jobParsingBusy || attachedJobBusy} onChange={(event) => void parseJobAttachment(event)} /></label></div>
      {jobDescription.trim() && !jobAttachment && !jobSourceUrl.trim() && !jobInfoFetched && <div className="flex justify-end"><button type="submit" disabled={attachedJobBusy || jobParsingBusy} className="rounded-lg bg-slate-800 px-3 py-2 text-sm font-bold text-white disabled:opacity-50">{attachedJobBusy ? '공고 등록 중…' : '붙여 넣은 본문 등록'}</button></div>}
    </form>;
    const resumeUpload = <div className="min-w-0"><p className="min-h-10 whitespace-normal break-words text-sm leading-5 text-slate-600">마이페이지 등록 없이 이력서·자기소개서를 바로 첨부하세요. PDF·Word·Excel·한글 지원</p><label className="interview-matched-control mt-3 flex h-12 min-h-12 w-full min-w-0 cursor-pointer flex-wrap items-center justify-center rounded-lg border border-dashed border-emerald-300 bg-white px-3 py-3 text-center text-base font-bold leading-6 text-emerald-800 [overflow-wrap:anywhere] hover:bg-emerald-50"><FileText className="mr-1.5 h-4 w-4" />{attachedResumeBusy ? '이력서를 읽는 중…' : '이력서 파일 선택'}<input type="file" accept=".pdf,.docx,.xlsx,.xls,.hwp,.hwpx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel" className="sr-only" disabled={attachedResumeBusy} onChange={(event) => void attachResumeFile(event)} /></label></div>;

    if (!memberMode) return <section className="interview-materials-guest mt-2 grid min-h-0 min-w-0 grid-cols-1 items-stretch gap-2 sm:grid-cols-2">
      <section className="flex min-h-0 min-w-0 flex-col overflow-y-auto rounded-2xl border border-slate-300 bg-white p-3 shadow-sm">
        <h3 className="mb-3 text-sm font-extrabold text-slate-800">이력서 첨부</h3>{resumeUpload}
      </section>
      <section className="flex min-h-0 min-w-0 flex-col overflow-y-auto rounded-2xl border border-slate-300 bg-white p-3 shadow-sm">
        <h3 className="mb-3 text-sm font-extrabold text-slate-800">공고 첨부</h3>{jobUpload}
      </section>
      {guestMaterialNoticeVisible && <p role="status" className="rounded-lg border border-emerald-100 bg-emerald-50 px-3 py-1.5 text-xs leading-5 text-emerald-900 sm:col-span-2">회원 자료는 저장되며 비회원 자료는 저장되지 않습니다.</p>}
      <div className="interview-question-preview grid min-h-0 min-w-0 gap-2 sm:col-span-2 sm:grid-cols-1">
        <QuestionListChatbot expanded={questionPreviewOpen} onToggle={() => setQuestionPreviewOpen((value) => !value)} mode={mode} job={job} resume={resume} questions={selectedPreviewQuestions} personalized={Boolean(selectedPreviewQuestions?.length)} loading={questionPreviewLoading} notice={questionPreview?.key === questionPreviewKey ? questionPreview.notice : ''} showPreview />
      </div>
    </section>;

    return <section className="interview-materials-member relative top-1 mt-2 grid min-h-0 min-w-0 grid-cols-2 items-stretch gap-2">
      <section className="interview-material-card interview-selection-card flex min-h-0 min-w-0 flex-col overflow-y-auto rounded-2xl border p-3 shadow-sm">
        <div className="interview-corresponding-rows interview-selection-rows mt-3 flex min-h-0 flex-1 flex-col justify-between gap-3">
          <div className="interview-selection-job block min-w-0">
            <label htmlFor="interview-job-selector" className="interview-pair-heading mb-2 block text-base font-bold text-slate-700">채용 공고</label>
            <span className="relative block">
              <select id="interview-job-selector" value={jobId} onChange={(event) => setJobId(event.target.value)} disabled={listsLoading} aria-label="채용 공고 선택" className="interview-job-select interview-matched-control h-12 min-h-12 w-full appearance-none rounded-xl border border-[#d7e2d8] bg-[#f2f6f2] px-3 py-3 pr-10 text-base text-slate-800 outline-none transition focus:border-emerald-500">
                <option value="">채용 공고 선택</option>
                {jobs.map((item) => <option key={item.id} value={item.id}>{item.company} · {item.title}</option>)}
              </select>
              <span className="interview-job-selected-value pointer-events-none absolute inset-y-0 left-3 right-10 flex min-w-0 flex-col justify-center overflow-hidden text-left" aria-hidden="true" title={job ? `${job.company} · ${job.title}` : '채용 공고 선택'}>
                {job ? <><span className="truncate text-[11px] font-medium leading-4 text-[#6b7c91]">{job.company}</span><span className="truncate text-sm font-extrabold leading-4 text-[#173c35]">{job.title}</span></> : <span className="text-sm font-medium text-slate-600">채용 공고 선택</span>}
              </span>
              <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center"><ChevronDown className="h-4 w-4 text-slate-500" /></span>
            </span>
            {job && getJobConditionHighlights(job.description).length > 0 && <div className="interview-job-condition-preview" aria-label="선택한 공고 핵심 조건">
              <p className="mb-1.5 text-xs font-bold text-emerald-800">공고 핵심 조건</p>
              <div className="grid grid-cols-3 gap-1.5">
                {getJobConditionHighlights(job.description).map((fact) => <div key={fact.label} className="min-w-0 rounded-lg border border-emerald-100 bg-white px-2 py-1.5"><span className="block text-[10px] font-semibold text-slate-500">{fact.label}</span><span className="mt-0.5 block break-words text-xs font-bold leading-4 text-slate-800">{fact.value}</span></div>)}
              </div>
            </div>}
          </div>
          <label className="interview-selection-resume block min-w-0"><span className="interview-pair-heading mb-2 block text-base font-bold text-slate-700">내 이력서</span><span className="relative block"><select value={resumeId} onChange={(event) => setResumeId(event.target.value)} disabled={listsLoading} className="interview-matched-control h-12 min-h-12 w-full appearance-none rounded-xl border border-[#d7e2d8] bg-[#f2f6f2] px-3 py-3 pr-10 text-sm font-bold text-slate-800 outline-none transition focus:border-emerald-500"><option value="">이력서 선택</option>{resumes.map((item) => <option key={item.id} value={item.id}>{item.headline || item.name}</option>)}</select><span className="pointer-events-none absolute inset-y-0 right-3 flex items-center"><ChevronDown className="h-4 w-4 text-slate-500" /></span></span></label>
        </div>
      </section>
      <section className="interview-material-card interview-attachment-card flex min-h-0 min-w-0 flex-col overflow-y-auto rounded-2xl border p-3 shadow-sm">
        <div className="interview-corresponding-rows interview-attachment-rows mt-3 grid min-h-0 flex-1 gap-2">
          <div className="interview-attachment-job min-h-0">
            <h4 className="interview-pair-heading text-base font-bold text-slate-800">새 공고 첨부</h4>{jobUpload}
          </div>
          <div className="interview-attachment-resume min-h-0 border-t border-slate-200 pt-3">
            <h4 className="interview-pair-heading text-base font-bold text-slate-800">새 이력서 첨부</h4>{resumeUpload}
          </div>
        </div>
      </section>
      <div className="interview-question-preview grid min-h-0 min-w-0 gap-2 sm:col-span-2 sm:grid-cols-1">
        <QuestionListChatbot expanded={questionPreviewOpen} onToggle={() => setQuestionPreviewOpen((value) => !value)} mode={mode} job={job} resume={resume} questions={selectedPreviewQuestions} personalized={Boolean(selectedPreviewQuestions?.length)} loading={questionPreviewLoading} notice={questionPreview?.key === questionPreviewKey ? questionPreview.notice : ''} showPreview />
      </div>
    </section>;
  };

  return (
    <main className={`interview-page mx-auto max-w-7xl ${stage === 'setup' ? 'interview-page-setup gap-2' : 'space-y-3 interview-page-active pb-0'}`}>
      <div className="interview-page-intro">
        {stage === 'setup' && <>
        <div className="relative flex flex-wrap items-center justify-between gap-3">
          <div className="max-w-2xl">
            <div className="mb-1 inline-flex items-center gap-2 rounded-full bg-white/90 px-2.5 py-1 text-[10px] font-bold text-emerald-800 shadow-sm"><Mic2 className="h-3.5 w-3.5" /> GOODVIBE · 면접 연습실</div>
            <h1 className="text-lg font-black tracking-tight text-slate-900 sm:text-xl">실전처럼 묻고, 답변을 다듬어요</h1>
            {job && <p className="mt-1 text-xs font-bold text-emerald-800">지원 직무 · {job.title}</p>}
            <p className="mt-0.5 text-[11px] leading-4 text-slate-600">지원 직무에 맞춘 질문과 꼬리 질문을 연습하고 답변을 점검하세요.</p>
          </div>
        </div>

        </>}
      </div>
      {stage === 'setup' && <section className="interview-process rounded-2xl border border-emerald-200 bg-[#f1f8f4] p-3"><h3 className="flex items-center gap-2 text-base font-extrabold text-slate-900"><Clock3 className="h-4 w-4 text-emerald-700" />진행 방식</h3><ol className="mt-2 grid grid-cols-3 gap-2">{[['질문에 답하기', '선택한 공고와 이력서 내용을 바탕으로 답해요.'], ['꼬리 질문 받기', '답변에서 역할·판단 근거를 더 확인해요.'], ['계속 이어가기', '직접 종료할 때까지 질문과 코칭이 이어져요.']].map(([title, text], index) => <li key={title} className="min-w-0 rounded-xl border border-emerald-100 bg-white p-2.5"><div className="flex items-center gap-2"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-black text-emerald-800">{index + 1}</span><p className="min-w-0 text-sm font-bold text-slate-900">{title}</p></div><p className="mt-1.5 text-xs leading-4 text-slate-600">{text}</p></li>)}</ol><p className="mt-2 rounded-lg bg-white px-3 py-2 text-xs leading-4 text-slate-600">답변을 저장하고 본인 역할과 결과 근거를 점검합니다.</p></section>}

      {notice && <div role="status" className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"><CircleHelp className="mt-0.5 h-4 w-4 shrink-0" /><span>{notice}</span><button type="button" className="ml-auto" onClick={() => setNotice('')} aria-label="안내 닫기"><X className="h-4 w-4" /></button></div>}
      {error && <div role="alert" className="flex items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"><span>{error}</span><button type="button" className="shrink-0" onClick={() => setError('')} aria-label="오류 닫기"><X className="h-4 w-4" /></button></div>}

      {stage === 'setup' && <section className="interview-setup-grid grid min-h-0 gap-2 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="interview-setup-panel flex min-h-0 min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
          <div className="mb-2 flex shrink-0 flex-wrap items-center justify-between gap-2"><span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700"><BriefcaseBusiness className="h-4 w-4" /></span><div><h2 className="text-base font-extrabold text-slate-900 sm:text-lg">연습 조건 설정</h2><p className="text-[10px] text-slate-500 sm:text-xs">저장 자료를 선택하거나 공고·이력서를 바로 첨부하세요.</p></div><div className="ml-auto min-w-0"><p className="mb-1 text-[10px] font-bold text-slate-600">면접 유형 선택</p><div role="group" aria-label="Interview type" className="flex w-fit flex-wrap justify-end gap-1.5">{MODES.map((item) => { const active = mode === item.id; return <button key={item.id} type="button" disabled={loading} aria-pressed={active} onClick={() => selectInterviewMode(item.id)} className={`flex min-h-10 shrink-0 items-center justify-center whitespace-nowrap rounded-lg border px-2 py-1.5 text-center text-[10px] font-bold leading-4 sm:text-[11px] ${active ? 'border-emerald-500 bg-emerald-50 text-emerald-900' : 'border-slate-200 bg-white text-slate-600 hover:border-emerald-300'} disabled:cursor-not-allowed disabled:opacity-50`}>{item.label}</button>; })}</div></div></div>
          {isMember
            ? <fieldset aria-label="회원 공고 및 이력서" className="flex min-h-0 min-w-0 flex-1 border-0 p-0">{renderMaterialsPanel(true)}</fieldset>
            : <fieldset aria-label="비회원 공고 및 이력서" className="flex min-h-0 min-w-0 flex-1 border-0 p-0">{renderMaterialsPanel(false)}</fieldset>}
        </div>

        <aside className="interview-setup-aside grid w-full min-w-0 gap-2 lg:grid-rows-[minmax(0,1fr)_auto]">
        <section className="flex min-h-0 w-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white p-3 shadow-sm lg:row-start-1">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900"><BriefcaseBusiness className="h-4 w-4 text-emerald-700" />회사 정보</h2>
          <div className="mt-2 flex min-h-0 flex-1 flex-col pr-1">
            <dl className="shrink-0 space-y-3">
              <div className="min-w-0"><dt className="text-sm font-semibold text-slate-500">회사명</dt><dd className={`mt-1 min-h-6 break-words leading-6 ${jobParsingBusy || jobInfoFetched || showSelectedJobInfo ? 'text-base font-bold text-slate-800' : 'text-sm font-medium text-slate-400'}`}>{jobParsingBusy ? '불러오는 중…' : jobInfoFetched ? jobCompany || '기업 정보를 확인할 수 없습니다.' : showSelectedJobInfo ? job.company || '기업 정보를 확인할 수 없습니다.' : '기업정보 불러오기 후 표시됩니다.'}</dd></div>
              <div className="min-w-0"><dt className="text-sm font-semibold text-slate-500">모집 직무</dt><dd className={`mt-1 min-h-6 break-words leading-6 ${jobParsingBusy || jobInfoFetched || showSelectedJobInfo ? 'text-base font-bold text-slate-800' : 'text-sm font-medium text-slate-400'}`}>{jobParsingBusy ? '불러오는 중…' : jobInfoFetched ? jobTitle || '모집 직무를 확인할 수 없습니다.' : showSelectedJobInfo ? job.title || '모집 직무를 확인할 수 없습니다.' : '기업정보 불러오기 후 표시됩니다.'}</dd></div>
            </dl>
            <div className="mt-3 grid min-h-0 flex-1 grid-rows-[auto_minmax(0,1fr)] overflow-hidden">
              <p className="text-sm font-semibold leading-5 text-slate-500">공고 내용</p>
              <div className="min-h-0 overflow-y-auto overscroll-contain break-words rounded-lg border border-slate-100 bg-slate-50 p-3">
                {jobParsingBusy
                  ? <p className="text-sm leading-6 text-slate-500">공고 내용을 불러오고 있어요…</p>
                  : (jobInfoFetched && jobDescription) || (showSelectedJobInfo && job?.description)
                    ? <JobDescriptionText text={jobInfoFetched ? jobDescription : job.description} />
                    : <p className="text-sm leading-6 text-slate-400">공고 내용이 여기에 표시됩니다.</p>}
              </div>
            </div>
          </div>
        </section>
        <div className="w-full lg:row-start-2">
          <button type="button" onClick={() => void startInterview()} disabled={!canStartInterview} className="inline-flex min-h-20 w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-6 py-5 text-xl font-extrabold text-white shadow-md shadow-emerald-900/15 transition hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-300 disabled:cursor-not-allowed disabled:opacity-50">
            {loading ? '질문 준비 중…' : '면접 시작'}<ArrowRight className="h-5 w-5" />
          </button>
          {!setupReason.ready && <p className="setup-reason-copy mt-2 text-center text-xs leading-5 text-slate-600">{setupReason.detail}</p>}
        </div>
        </aside>
      </section>}

      {stage !== 'setup' && <section className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_280px]">
        <div className="min-w-0 space-y-3">
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900"><BriefcaseBusiness className="h-4 w-4 text-emerald-700" />이번 연습</h2><dl className="mt-4 grid grid-cols-3 gap-2 text-xs"><div className="min-w-0"><dt className="text-slate-400">면접 유형</dt><dd className="mt-1 break-words font-bold text-slate-800">{selectedMode.label}</dd></div><div className="min-w-0"><dt className="text-slate-400">이력서</dt><dd className="mt-1 break-words font-bold text-slate-800">{resume?.headline || resume?.name || '선택 안 함'}</dd></div>{interview?.created_at && <div className="min-w-0"><dt className="text-slate-400">시작 시간</dt><dd className="mt-1 break-words font-bold text-slate-800">{formatDate(interview.created_at)}</dd></div>}</dl></section>
          <div className="flex h-[min(76dvh,760px)] min-h-[500px] flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm xl:h-[min(84dvh,800px)] xl:min-h-[540px]">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-white px-5 py-4 sm:px-6"><div role="group" aria-label="면접 유형 선택" className="flex flex-wrap items-center gap-1.5">{MODES.map((item) => { const active = mode === item.id; return <button key={item.id} type="button" disabled={loading} aria-pressed={active} onClick={() => selectInterviewMode(item.id)} className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-bold transition ${active ? 'border-emerald-500 bg-emerald-50 text-emerald-900' : 'border-slate-200 bg-white text-slate-600 hover:border-emerald-300'} disabled:cursor-not-allowed disabled:opacity-50`}><span>{item.label}</span><Check className={`h-3.5 w-3.5 shrink-0 text-emerald-700 ${active ? 'opacity-100' : 'opacity-0'}`} aria-hidden="true" /></button>; })}</div>{stage !== 'complete' && <div className="flex items-center gap-4"><div className="text-right"><p className="text-xs font-bold text-slate-700">질문 {Math.min(questionIndex + 1, questions.length)} / {questions.length}</p><div className="mt-1 flex justify-end gap-1">{questions.map((item, index) => <span key={item.id} className={`h-1.5 w-7 rounded-full ${index < questionIndex ? 'bg-emerald-600' : index === questionIndex ? 'bg-emerald-300' : 'bg-slate-200'}`} />)}</div></div><button type="button" onClick={() => void abandonInterview()} disabled={loading} className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 transition hover:border-rose-300 hover:bg-rose-100 disabled:cursor-wait disabled:opacity-50"><X className="h-3.5 w-3.5" />연습 포기</button></div>}</header>
          <div ref={scrollRef} className="min-h-0 flex flex-1 flex-col gap-4 overflow-y-auto overscroll-contain bg-[#f8faf9] px-4 py-4 sm:px-5" aria-live="polite">
            {messages.length > 1 && <div className="mt-auto shrink-0" aria-hidden="true" />}
            {messages.map((message, index) => {
              const fillsInitialQuestion = messages.length === 1 && message.kind === 'question';
              return <div key={`${message.kind}-${index}`} className={`flex shrink-0 ${message.sender === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div className={`flex max-w-[88%] items-start gap-2 sm:max-w-[80%] ${message.sender === 'user' ? 'flex-row-reverse' : ''}`}>
                  <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${message.sender === 'user' ? 'bg-slate-800 text-white' : 'bg-emerald-700 text-white'}`}>{message.sender === 'user' ? <UserRound className="h-4 w-4" /> : <Bot className="h-4 w-4" />}</span>
                  <div className={`rounded-2xl px-4 py-3 text-sm leading-6 shadow-sm ${message.sender === 'user' ? 'rounded-br-md bg-emerald-700 text-white' : message.kind === 'follow_up' ? 'rounded-bl-md border border-amber-100 bg-amber-50 text-slate-800' : 'rounded-bl-md border border-slate-100 bg-white text-slate-800'} ${message.kind === 'question' ? `flex ${fillsInitialQuestion ? 'max-w-full' : 'max-w-[94%]'} min-h-[144px] w-full flex-col justify-center p-5 text-base` : ''}`}><p className="whitespace-pre-line">{message.text}</p>{message.kind === 'follow_up' && <span className="mt-2 inline-flex items-center gap-1 text-[10px] font-bold text-amber-700"><MessageCircle className="h-3 w-3" />꼬리 질문</span>}</div>
                </div>
              </div>;
            })}
            {stage === 'main' && messages.length === 1 && <div className="mt-auto rounded-2xl border border-dashed border-emerald-200 bg-white/80 p-4 text-xs leading-5 text-slate-600"><b className="block text-slate-800">답변을 정리할 때 참고하세요</b><p className="mt-1">상황과 과제, 본인이 한 행동, 결과와 근거 순서로 설명하면 답변을 구성하기 쉬워요.</p></div>}
            {loading && <div className="flex items-center gap-2 text-xs font-medium text-slate-400"><span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />답변을 정리하고 있어요…</div>}
            {stage === 'between_questions' && <div className="rounded-2xl border border-emerald-100 bg-white p-4 shadow-sm"><p className="text-sm font-bold text-slate-800">현재 질문을 완료했습니다.</p><p className="mt-1 text-xs leading-5 text-slate-500">계속 연습하려면 다음 질문을 받고, 오늘 연습을 마치려면 면접 종료를 눌러 주세요. 완료 수는 종료할 때 반영됩니다.</p><div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={() => void continueInterview()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60">{loading ? '다음 질문 준비 중…' : '다음 질문'}<ArrowRight className="h-4 w-4" /></button><button type="button" onClick={() => void endInterview()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-emerald-700 bg-white px-4 py-2.5 text-sm font-bold text-emerald-800 transition hover:bg-emerald-50 disabled:cursor-wait disabled:opacity-50"><CheckCircle2 className="h-4 w-4" />면접 종료</button></div></div>}
            {stage === 'complete' && <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5"><div className="flex items-center gap-2 text-emerald-900"><CheckCircle2 className="h-5 w-5" /><h3 className="font-extrabold">연습을 마쳤어요</h3></div><p className="mt-2 text-sm leading-6 text-emerald-900/80">질문별 코칭을 다시 읽고, 답변에서 본인 역할과 확인 가능한 결과가 드러나는지 살펴보세요. 연습 기록은 마이페이지에서 확인할 수 있습니다.</p><div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={restart} className="rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-800">다른 유형 선택</button><a href="/mypage" className="rounded-xl border border-emerald-200 bg-white px-4 py-2.5 text-sm font-bold text-emerald-900 hover:bg-emerald-100">저장 기록 보기</a></div></div>}
          </div>
          {stage !== 'complete' && stage !== 'between_questions' && <form onSubmit={handleSend} className="shrink-0 border-t-2 border-slate-200 bg-white p-4 shadow-[0_-6px_18px_rgba(15,23,42,0.04)] sm:p-5"><label htmlFor="interview-answer" className="mb-2 block text-xs font-bold text-slate-600">{stage === 'follow_up' ? '꼬리 질문 답변' : '내 답변'}</label><div className="flex items-end gap-2"><textarea id="interview-answer" ref={answerRef} rows={5} maxLength={5000} disabled={loading} value={input} onChange={(event) => setInput(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} placeholder={stage === 'follow_up' ? '본인이 맡은 역할과 결과를 구체적으로 덧붙여 보세요. (Enter 전송 · Shift+Enter 줄바꿈)' : '답변을 입력해 주세요. 상황, 행동, 결과를 구체적으로 적으면 더 도움이 돼요. (Enter 전송 · Shift+Enter 줄바꿈)'} className="min-h-[120px] flex-1 resize-y rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm leading-6 text-slate-800 outline-none transition focus:border-emerald-500 focus:bg-white disabled:opacity-60" /><button type="submit" disabled={!input.trim() || loading} className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-bold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-45"><Send className="h-4 w-4" /><span className="hidden sm:inline">{stage === 'follow_up' ? '답변 마치기' : '답변 전송'}</span></button></div><div className="mt-2 flex items-center justify-between text-[11px] text-slate-400"><span>{stage === 'follow_up' ? '후속 답변을 마치면 피드백과 다음 질문이 나옵니다.' : '답변을 전송하면 이어서 꼬리 질문이 나옵니다.'}</span><span>{input.length} / 5,000</span></div>{stage === 'follow_up' && <button type="button" disabled={loading} onClick={() => void skipFollowUp()} className="mt-2 text-xs font-semibold text-slate-500 underline decoration-slate-300 underline-offset-4 hover:text-slate-800 disabled:opacity-50">꼬리 질문 건너뛰고 피드백 보기</button>}</form>}
        </div>
          {answers.some((answer) => answer.answer?.trim()) && <section aria-label="답변별 AI 코칭" className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <header className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900"><Award className="h-4 w-4 text-emerald-700" />답변별 AI 코칭</h2><p className="mt-1 text-xs leading-5 text-slate-500">각 답변을 질문별로 확인하고 보완점을 살펴보세요.</p></div><span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-800">{answers.filter((answer) => answer.answer?.trim()).length}개 답변</span></header>
            <div className="mt-4 space-y-3">
              {answers.filter((answer) => answer.answer?.trim()).map((answer, index) => {
                const question = questions.find((item) => item.id === answer.question_id);
                const feedback = answer.feedback;
                const covered = Object.entries(feedback?.star_coverage || {}).filter(([, present]) => present).map(([part]) => STAR_LABELS[part] || part);
                const relevanceLabel = feedback?.job_relevance === 'high' ? '직무 연관성 높음' : feedback?.job_relevance === 'some' ? '직무 연관성 보통' : '직무 연관성 보완 필요';
                const clarityLabel = feedback?.clarity === 'shorten' ? '간결하게 정리 권장' : feedback?.clarity === 'expand' ? '구체적으로 보완 권장' : '답변 길이 적절';
                return <article key={answer.question_id} className="rounded-2xl border border-slate-200 bg-[#fbfcfb] p-3 sm:p-4">
                  <div className="flex min-w-0 items-start gap-2.5"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-extrabold text-emerald-800">{index + 1}</span><div className="min-w-0"><h3 className="text-sm font-extrabold leading-6 text-slate-900">{question?.prompt || '면접 질문'}</h3><p className="mt-1 text-[10px] font-semibold text-slate-500">{selectedMode.label}</p></div></div>
                  <div className="mt-3 grid min-w-0 gap-3 xl:grid-cols-2">
                    <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-3"><h4 className="text-xs font-extrabold text-slate-700">내 답변</h4><p className="mt-2 whitespace-pre-wrap break-words text-xs leading-6 text-slate-700">{answer.answer}</p>{answer.follow_up_answer?.trim() && <div className="mt-3 border-t border-slate-100 pt-3"><p className="text-[10px] font-bold text-amber-700">{answer.follow_up_prompt || '꼬리 질문 답변'}</p><p className="mt-1 whitespace-pre-wrap break-words text-xs leading-6 text-slate-700">{answer.follow_up_answer}</p></div>}</section>
                    <section className="min-w-0 rounded-xl border border-emerald-100 bg-white p-3"><h4 className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-900"><Award className="h-3.5 w-3.5" />AI 코칭</h4>{feedback ? <><div className="mt-2 flex flex-wrap gap-1.5"><span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-600">STAR · {covered.length ? covered.join(' · ') : '구성 보완 필요'}</span><span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${feedback.role_contribution_present ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'}`}>본인 역할 {feedback.role_contribution_present ? '포함' : '보완 필요'}</span><span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${feedback.measurable_result_present ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'}`}>결과 근거 {feedback.measurable_result_present ? '포함' : '보완 필요'}</span><span className="rounded-full bg-violet-50 px-2 py-1 text-[10px] font-semibold text-violet-800">{relevanceLabel}</span><span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-600">{clarityLabel}</span></div><ul className="mt-3 space-y-2">{(feedback.suggestions || []).length ? feedback.suggestions.map((suggestion, suggestionIndex) => <li key={`${answer.question_id}-${suggestionIndex}`} className="flex gap-2 text-xs leading-5 text-slate-700"><span className="shrink-0 text-emerald-700">•</span><span className="min-w-0 break-words">{suggestion}</span></li>) : <li className="text-xs leading-5 text-slate-600">추가로 제안할 보완점이 없습니다.</li>}</ul>{feedback.notice && <p className="mt-3 border-t border-slate-100 pt-2 text-[10px] leading-4 text-slate-400">{feedback.notice}</p>}</> : <p className="mt-2 text-xs leading-5 text-slate-500">{loading ? '답변 코칭을 준비하고 있어요…' : '이 답변의 코칭을 불러오지 못했습니다.'}</p>}</section>
                  </div>
                </article>;
              })}
            </div>
          </section>}
        </div>

        <aside className="space-y-4">
          <section className="rounded-3xl border border-slate-200 bg-[#f6f8fb] p-5 shadow-sm"><h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900"><Clock3 className="h-4 w-4 text-emerald-700" />진행 방식</h2><ol className="mt-4 space-y-4">{[['질문에 답하기', '선택한 공고와 이력서의 내용을 바탕으로 답해요.'], ['꼬리 질문 받기', '답변에 따라 역할·기술 판단·근거를 더 확인해요.'], ['계속 이어가기', '직접 면접 종료를 누를 때까지 질문과 코칭이 이어져요.']].map(([title, text], index) => <li key={title} className="flex gap-3"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white text-xs font-black text-emerald-700 shadow-sm">{index + 1}</span><div><p className="text-sm font-bold text-slate-800">{title}</p><p className="mt-0.5 text-xs leading-5 text-slate-500">{text}</p></div></li>)}</ol><p className="mt-5 rounded-xl bg-white p-3 text-[11px] leading-5 text-slate-500">답변을 저장하고 경험의 근거, 본인 역할, 결과를 점검합니다.</p></section>
      {stage !== 'setup' && <section className="rounded-3xl border border-emerald-100 bg-gradient-to-r from-[#f1fbf5] via-white to-[#f7f4ff] p-4 sm:p-5">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div><p className="text-[10px] font-extrabold tracking-[0.14em] text-emerald-700">ANSWER GUIDE</p><h2 className="mt-1 text-sm font-extrabold text-slate-900">답변이 막힐 때는 세 단계로 정리해 보세요</h2></div>
          <p className="text-[10px] text-slate-500">실제 경험에 맞춰 편하게 답하면 됩니다.</p>
        </div>
        <div className="mt-3 grid gap-2">
          {[
            ['01', '상황과 과제', '어떤 문제를 맡았고, 무엇을 해결해야 했나요?'],
            ['02', '내가 한 행동', '직접 한 선택과 행동을 팀의 역할과 구분해요.'],
            ['03', '결과와 근거', '수치나 확인 가능한 변화로 결과를 설명해요.'],
          ].map(([number, title, description]) => <div key={number} className="flex items-start gap-2.5 rounded-xl border border-slate-100 bg-white/90 p-3 shadow-sm"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-[10px] font-black text-emerald-800">{number}</span><div><h3 className="text-xs font-extrabold text-slate-800">{title}</h3><p className="mt-1 text-[10px] leading-4 text-slate-500">{description}</p></div></div>)}
        </div>
      </section>}
        </aside>
      </section>}
    </main>
  );
}