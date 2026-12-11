import { useState, useEffect } from 'react';
import { Link, useParams, useLocation } from 'react-router-dom';
import {
  Printer, Sparkles, AlertTriangle, CheckCircle2, Copy, Check,
  FileEdit, MessageSquareHeart, ArrowLeft, Layers, Target, Loader2,
  CheckSquare, FileText, Globe, ExternalLink
} from 'lucide-react';
import AnnotatedPdfViewer, { extractPdfjsAnchors } from './AnnotatedPdfViewer';
import { apiRequest, apiUrl } from '../api.js';

const STATUS_BADGE = {
  matched: {
    label: '충족',
    style: { backgroundColor: '#d1fae5', color: '#065f46', borderColor: '#6ee7b7' },
  },
  partial: {
    label: '일부 충족',
    style: { backgroundColor: '#e2ffeb', color: '#4b6356', borderColor: '#93e4ac' },
  },
  missing: {
    label: '보완 필요',
    style: { backgroundColor: '#fff1f2', color: '#be123c', borderColor: '#fecdd3' },
  },
  review: {
    label: '확인 필요',
    style: { backgroundColor: '#fefce8', color: '#a16207', borderColor: '#fef08a' },
  },
};

const CATEGORY_LABEL = {
  required_skill: '필수 기술',
  required_qualification: '필수 자격요건',
  preferred_qualification: '우대 사항',
};

const NOTE_BADGE = {
  add: {
    label: '+ 역량·키워드 추가 권장',
    style: { backgroundColor: '#fff1f2', color: '#be123c', borderColor: '#fecdd3' },
  },
  improve: {
    label: '✎ 표현·수치 보완 권장',
    style: { backgroundColor: '#fefce8', color: '#a16207', borderColor: '#fef08a' },
  },
  good: {
    label: '✓ 공고 부합 강점',
    style: { backgroundColor: '#d1fae5', color: '#065f46', borderColor: '#6ee7b7' },
  },
};

function formatDate(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
}

export default function ReportPage({ reportData, onReset }) {
  const { id: routeId } = useParams();
  const location = useLocation();
  const id = routeId || reportData?.analysis?.id;

  const [analysis, setAnalysis] = useState(reportData?.analysis || location.state?.analysis || null);
  const [resume, setResume] = useState(reportData?.resume || location.state?.resume || null);
  const [job, setJob] = useState(reportData?.job || location.state?.job || null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [copiedIdx, setCopiedIdx] = useState(null);
  const [pdfPins, setPdfPins] = useState([]);
  const pdfFileId = reportData?.pdfFileId || location.state?.pdfFileId || '';
  const pdfAnchors = reportData?.pdfAnchors || location.state?.pdfAnchors || [];
  const [isAnnotating, setIsAnnotating] = useState(false);
  const [annotationError, setAnnotationError] = useState('');

  useEffect(() => {
    let isMounted = true;

    async function loadReportData() {
      setLoading(true);
      setErrorMsg('');
      try {
        let currentAnalysis = reportData?.analysis || location.state?.analysis;
        if (!currentAnalysis && id) {
          currentAnalysis = await apiRequest(`/analyses/${id}`);
        }
        if (!currentAnalysis) {
          throw new Error('분석 리포트 ID가 올바르지 않습니다.');
        }

        const [fetchedJob, fetchedResume] = await Promise.all([
          job ? Promise.resolve(job) : apiRequest(`/jobs/${currentAnalysis.job_id}`).catch(() => null),
          resume ? Promise.resolve(resume) : apiRequest(`/resumes/${currentAnalysis.resume_id}`).catch(() => null),
        ]);

        if (!isMounted) return;
        setAnalysis(currentAnalysis);
        setIsAnnotating(true);
        setAnnotationError('');
        (async () => {
          try {
            const resolvedAnchors = pdfFileId
              ? await extractPdfjsAnchors(apiUrl(`/resumes/files/${encodeURIComponent(pdfFileId)}`))
              : [];

            const data = await apiRequest(`/analyses/${currentAnalysis.id}/annotate-resume`, {
              method: 'POST',
              body: { pdf_anchors: resolvedAnchors },
            });
            if (isMounted) setPdfPins(data.pins || []);
          } catch (err) {
            if (isMounted) setAnnotationError(err.message);
          } finally {
            if (isMounted) setIsAnnotating(false);
          }
        })();
        if (fetchedJob) setJob(fetchedJob);
        if (fetchedResume) setResume(fetchedResume);
      } catch (err) {
        if (isMounted) setErrorMsg(err.message);
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    loadReportData();
    return () => {
      isMounted = false;
    };
  }, [id, reportData]);

  const handleCopy = (text, idx) => {
    navigator.clipboard.writeText(text);
    setCopiedIdx(idx);
    setTimeout(() => setCopiedIdx(null), 1800);
  };

  if (loading) {
    return (
      <div className="min-h-[50vh] flex flex-col items-center justify-center gap-3 text-stone-500">
        <Loader2 className="w-8 h-8 text-amber-500 animate-spin" />
        <p className="text-sm font-semibold">분석 리포트를 불러오고 있어요...</p>
      </div>
    );
  }

  if (errorMsg || !analysis) {
    return (
      <div className="max-w-xl mx-auto my-16 bg-white rounded-3xl border border-rose-200 p-8 text-center space-y-4">
        <AlertTriangle className="w-8 h-8 text-rose-500 mx-auto" />
        <h2 className="text-lg font-extrabold text-stone-900">리포트를 불러올 수 없습니다</h2>
        <p className="text-xs text-stone-600">{errorMsg || '요청하신 분석 결과가 존재하지 않습니다.'}</p>
        {onReset ? (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-amber-500 text-white text-xs font-bold"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>다시 분석하기</span>
          </button>
        ) : (
          <Link
            to="/analyze"
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-amber-500 text-white text-xs font-bold"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>새로 분석하러 가기</span>
          </Link>
        )}
      </div>
    );
  }

  const reqMatches = analysis.requirement_matches || [];
  const matchedCount = reqMatches.filter((r) => r.status === 'matched').length;
  const partialCount = reqMatches.filter((r) => r.status === 'partial').length;
  const reviewCount = reqMatches.filter((r) => r.status === 'review' || r.status === 'missing').length;

  return (
    <div className="space-y-8 pb-16">
      {/* 상단 네비게이션 및 액션 헤더 */}
      <div className="bg-white rounded-3xl border border-stone-200/90 p-6 md:p-8 shadow-xs space-y-6">
        <div className="flex flex-wrap justify-between items-start gap-4 border-b border-stone-100 pb-5">
          <div className="space-y-1.5">
            {onReset ? (
              <button
                type="button"
                onClick={onReset}
                className="inline-flex items-center gap-1 text-xs font-bold text-stone-400 hover:text-amber-600 mb-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>이력서 피드백 다시 시작하기</span>
              </button>
            ) : (
              <Link to="/analyze" className="inline-flex items-center gap-1 text-xs font-bold text-stone-400 hover:text-amber-600 mb-1">
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>분석 조건 다시 설정하기</span>
              </Link>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-md bg-amber-100 text-amber-800 text-xs font-extrabold">
                {job?.company || '기업 정보'}
              </span>
              {job?.source_url && (
                <a
                  href={job.source_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-stone-500 hover:text-amber-600"
                >
                  <span>채용 공고 원문</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
            <h1 className="text-2xl md:text-3xl font-extrabold text-stone-900">
              {job?.title || '채용 공고 매칭 분석 리포트'}
            </h1>
          </div>

          <div className="flex flex-wrap gap-2.5 print:hidden">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-white hover:bg-stone-50 border border-stone-200 rounded-xl text-xs font-bold text-stone-700 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>리포트 PDF 저장</span>
            </button>
            <Link
              to="/resume-builder"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-stone-800 hover:bg-stone-900 text-white rounded-xl text-xs font-bold"
            >
              <FileEdit className="w-3.5 h-3.5 text-amber-400" />
              <span>한글 이력서 바로 수정</span>
            </Link>
            <Link
              to={job?.id && resume?.id
                ? `/interview?jobId=${encodeURIComponent(job.id)}&resumeId=${encodeURIComponent(resume.id)}&autostart=1`
                : '/interview'}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-bold"
            >
              <MessageSquareHeart className="w-3.5 h-3.5" />
              <span>이 공고로 실전 모의면접</span>
            </Link>
          </div>
        </div>

        {/* 조건 일치도 참고치 + 요구 조건 충족 요약 */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-4 bg-[#FAF8F5] rounded-2xl p-6 border border-stone-200/80 flex flex-col items-center text-center space-y-2">
            <span className="text-xs font-bold text-stone-600">공고·이력서 조건 일치도 (참고치)</span>
            <div className="text-6xl font-black text-amber-500 tracking-tight">
              {analysis.match_score}
              <span className="text-2xl font-bold text-stone-400 ml-1">%</span>
            </div>
            <p className="text-[11px] text-stone-500 leading-relaxed pt-2 border-t border-stone-200/70">
              실제 합격 가능성을 단정하는 수치가 아니며, 공고 요구 조건과 이력서 내용의 일치 정도를 나타낸 참고 지표입니다.
            </p>
          </div>

          <div className="lg:col-span-8 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold text-stone-900 flex items-center gap-1.5">
                <Target className="w-4 h-4 text-amber-500" />
                <span>요구 조건별 충족 현황 요약</span>
              </h2>
              <div className="flex gap-2 text-[11px] font-bold">
                <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                  충족 {matchedCount}건
                </span>
                <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">
                  일부 충족 {partialCount}건
                </span>
                <span className="px-2 py-0.5 rounded bg-stone-100 text-stone-700 border border-stone-200">
                  보완·확인 필요 {reviewCount}건
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-200/70 space-y-1">
                <span className="text-[11px] font-bold text-emerald-800">충족된 요구 기술</span>
                <p className="text-xl font-extrabold text-emerald-700">{analysis.matched_skills?.length || 0}개</p>
                <p className="text-[11px] text-emerald-900/70 truncate">
                  {analysis.matched_skills?.join(', ') || '해당 항목 없음'}
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-rose-50/60 border border-rose-200/70 space-y-1">
                <span className="text-[11px] font-bold text-rose-800">미반영·부족 역량</span>
                <p className="text-xl font-extrabold text-rose-700">{analysis.missing_skills?.length || 0}개</p>
                <p className="text-[11px] text-rose-900/70 truncate">
                  {analysis.missing_skills?.join(', ') || '누락된 필수 기술 없음'}
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-[#FAF8F5] border border-stone-200/80 space-y-1">
                <span className="text-[11px] font-bold text-stone-700">이력서 근거 매칭</span>
                <p className="text-xl font-extrabold text-stone-900">{analysis.evidence?.length || 0}건</p>
                <p className="text-[11px] text-stone-500">이력서 본문에서 확인된 근거</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 2. 원본 PDF 이력서 & AI 첨삭 핀 오버레이 */}
      <section className="bg-white rounded-3xl border border-stone-200/90 p-6 md:p-8 shadow-xs space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-extrabold text-stone-900 flex items-center gap-2">
              <FileEdit className="w-5 h-5 text-amber-500" />
              <span>원본 PDF 이력서 & AI 첨삭 코멘트</span>
            </h2>
            <p className="text-xs text-stone-500 mt-1">
              업로드한 PDF 원본 디자인 그대로 위에 공고 기준 추가·보완할 기술과 문장 위치를 핀으로 표시했습니다.
            </p>
          </div>
          {isAnnotating && (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-700 bg-amber-50 px-3 py-1.5 rounded-xl border border-amber-200">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>AI가 PDF 위치별 첨삭 핀을 생성하고 있어요...</span>
            </span>
          )}
        </div>

        {annotationError && (
          <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold">
            ⚠️ {annotationError}
          </div>
        )}

        {pdfFileId ? (
          <AnnotatedPdfViewer
            pdfUrl={apiUrl(`/resumes/files/${pdfFileId}`)}
            pins={pdfPins}
          />
        ) : (
          <div className="p-5 rounded-2xl bg-[#FAF8F5] border border-stone-200/80 space-y-3">
            <p className="text-xs text-stone-500">
              ※ PDF 파일 대신 텍스트로 직접 입력된 이력서입니다. PDF로 업로드하면 원본 문서 디자인 위에 직접 첨삭 핀이 표시됩니다.
            </p>
            <div className="space-y-2">
              {pdfPins.map((pin, idx) => (
                <div key={idx} className="p-3 bg-white rounded-xl border border-stone-200/80 text-xs space-y-1">
                  <span className="font-bold text-amber-700">#{idx + 1} · {pin.korean_note}</span>
                  {pin.suggested_revision && (
                    <p className="text-stone-600">💡 {pin.suggested_revision}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 3. 부족한 경험·역량 보완 방법 & 이력서 근거 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white rounded-3xl border border-stone-200/90 p-6 md:p-8 shadow-xs space-y-4">
          <h2 className="text-lg font-extrabold text-stone-900 flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-amber-500" />
            <span>부족한 경험 및 역량 보완 가이드</span>
          </h2>
          <p className="text-xs text-stone-500">
            공고 요구 조건 대비 현재 이력서에서 보완하거나 구체화해야 할 실행 항목입니다.
          </p>

          {analysis.recommendations?.length > 0 ? (
            <div className="space-y-3">
              {analysis.recommendations.map((rec, idx) => (
                <div key={idx} className="p-4 rounded-2xl bg-amber-50/60 border border-amber-200/80 flex items-start justify-between gap-3">
                  <p className="text-xs text-stone-800 leading-relaxed flex-1">• {rec}</p>
                  <button
                    type="button"
                    onClick={() => handleCopy(rec, idx)}
                    className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 bg-white hover:bg-stone-100 border border-stone-200 rounded-lg text-[11px] font-bold text-stone-600 cursor-pointer"
                  >
                    {copiedIdx === idx ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedIdx === idx ? '복사됨' : '복사'}</span>
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-stone-500 bg-[#FAF8F5] p-4 rounded-2xl">
              모든 필수 요구 기술이 이력서에 반영되어 있습니다. 프로젝트의 정량적 성과 수치를 더해 경쟁력을 높여보세요.
            </p>
          )}
        </section>

        <section className="bg-white rounded-3xl border border-stone-200/90 p-6 md:p-8 shadow-xs space-y-4">
          <h2 className="text-lg font-extrabold text-stone-900 flex items-center gap-2">
            <Layers className="w-5 h-5 text-emerald-600" />
            <span>이력서에서 확인된 역량 근거</span>
          </h2>
          <p className="text-xs text-stone-500">
            채용 공고의 요구 역량과 일치하는 이력서 내 실제 기술 및 경험 근거입니다.
          </p>

          {analysis.evidence?.length > 0 ? (
            <div className="space-y-3">
              {analysis.evidence.map((ev, idx) => (
                <div key={idx} className="p-4 rounded-2xl bg-[#FAF8F5] border border-stone-200/80 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
                      {ev.skill}
                    </span>
                    <span className="text-[11px] text-stone-400">출처 섹션: {ev.source_section}</span>
                  </div>
                  <p className="text-xs text-stone-700 leading-relaxed">{ev.resume_evidence}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-stone-500 bg-[#FAF8F5] p-4 rounded-2xl">
              이력서 본문과 직접 매칭된 상세 문장 근거가 아직 없습니다. 보유 기술 스택과 프로젝트 설명을 보강해 보세요.
            </p>
          )}
        </section>
      </div>

      {/* 4. 실제 공고 내용 vs 외부 기업 정보 구분 요약 */}
      {job && (
        <section className="bg-white rounded-3xl border border-stone-200/90 p-6 md:p-8 shadow-xs space-y-4">
          <h2 className="text-lg font-extrabold text-stone-900 flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-stone-700" />
            <span>분석 기준 정보 (공고 원문 · 외부 기업 정보 구분)</span>
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-2xl bg-[#FAF8F5] border border-stone-200/80 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-stone-800 text-white font-bold">
                  <FileText className="w-3 h-3" /> 실제 채용 공고 원문 기준
                </span>
                {job.source_checked_at && (
                  <span className="text-stone-500">확인일: {formatDate(job.source_checked_at)}</span>
                )}
              </div>
              <p className="text-xs text-stone-700 leading-relaxed">{job.description || '공고 설명 미기재'}</p>
            </div>

            <div className="p-4 rounded-2xl bg-blue-50/40 border border-blue-200/70 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-600 text-white font-bold">
                  <Globe className="w-3 h-3" /> 외부 사이트 기업 정보 (참고용)
                </span>
                {job.company_info_checked_at && (
                  <span className="text-stone-500">확인일: {formatDate(job.company_info_checked_at)}</span>
                )}
              </div>
              <p className="text-xs text-stone-700 leading-relaxed">
                {job.company_info || '외부 기업 정보가 등록되지 않았습니다.'}
              </p>
              {job.company_info_status !== 'verified' && (
                <p className="text-[11px] text-amber-800 bg-amber-50 px-2.5 py-1.5 rounded-lg border border-amber-200">
                  {job.company_info_status === 'mismatch'
                    ? '※ 공고 원문과 외부 사이트 간 일부 정보 차이가 확인되어 주의가 필요합니다.'
                    : '※ 일부 외부 기업 정보는 공개 자료가 부족하여 미확인 항목이 포함되어 있습니다.'}
                </p>
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
