import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BriefcaseBusiness, ChevronDown, FileText, Loader2, LogIn, PenTool, Sparkles } from 'lucide-react';
import { apiRequest } from '../api.js';
import ReportPage from '../components/ReportPage.jsx';
import CoverLetterFeedbackReport from '../components/CoverLetterFeedbackReport.jsx';

function collectText(value) {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(collectText);
  if (value && typeof value === 'object') return Object.values(value).flatMap(collectText);
  return [];
}

function getResumeText(resume) {
  if (!resume) return '';
  return [
    resume.headline,
    resume.summary,
    resume.content,
    ...(resume.skills || []),
    ...collectText(resume.sections),
  ]
    .filter((text) => typeof text === 'string' && text.trim())
    .join('\n');
}

function getJobText(job) {
  if (!job) return '';
  return [
    job.company && `회사: ${job.company}`,
    job.title && `직무: ${job.title}`,
    job.description && `주요 업무:\n${job.description}`,
    job.required_experience && `필요 경력: ${job.required_experience}`,
    job.required_skills?.length && `필수 역량: ${job.required_skills.join(', ')}`,
    job.required_qualifications?.length && `필수 자격요건: ${job.required_qualifications.join(', ')}`,
    job.preferred_qualifications?.length && `우대사항: ${job.preferred_qualifications.join(', ')}`,
  ]
    .filter(Boolean)
    .join('\n\n')
    .slice(0, 20_000);
}

export default function FeedbackPage({ user, authLoading, onLogin }) {
  const [resumes, setResumes] = useState([]);
  const [resumeId, setResumeId] = useState('');
  const [coverLetters, setCoverLetters] = useState([]);
  const [coverLetterId, setCoverLetterId] = useState('');
  const [jobs, setJobs] = useState([]);
  const [jobId, setJobId] = useState('');
  const [reportData, setReportData] = useState(null);
  const reportRef = useRef(null);
  const [isLoadingInputs, setIsLoadingInputs] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let active = true;
    if (authLoading) {
      setIsLoadingInputs(true);
      return () => {
        active = false;
      };
    }
    if (!user?.id) {
      setResumes([]);
      setResumeId('');
      setCoverLetters([]);
      setCoverLetterId('');
      setJobs([]);
      setJobId('');
      setIsLoadingInputs(false);
      return () => {
        active = false;
      };
    }

    setIsLoadingInputs(true);
    setErrorMsg('');
    Promise.all([apiRequest('/resumes'), apiRequest('/documents'), apiRequest('/jobs')])
      .then(([resumeRecords, documentRecords, jobRecords]) => {
        if (!active) return;
        const savedResumes = Array.isArray(resumeRecords) ? resumeRecords : [];
        const savedCoverLetters = (Array.isArray(documentRecords) ? documentRecords : []).filter(
          (document) => document.title?.startsWith('자소서: ') && document.content?.trim(),
        );
        setResumes(savedResumes);
        setResumeId('');
        setCoverLetters(savedCoverLetters);
        setCoverLetterId('');
        setJobs(Array.isArray(jobRecords) ? jobRecords : []);
        setJobId('');
      })
      .catch((error) => {
        if (active) setErrorMsg(error.message || '저장된 이력서, 자소서와 채용 공고를 불러오지 못했습니다.');
      })
      .finally(() => {
        if (active) setIsLoadingInputs(false);
      });

    return () => {
      active = false;
    };
  }, [authLoading, user?.id]);

  const selectedResume = resumes.find((resume) => resume.id === resumeId);
  const selectedResumeText = getResumeText(selectedResume);
  const selectedCoverLetter = coverLetters.find((document) => document.id === coverLetterId);
  const selectedCoverLetterText = selectedCoverLetter?.content?.trim() || '';
  const selectedJob = jobs.find((job) => job.id === jobId);
  const hasResume = Boolean(selectedResumeText.trim());
  const hasCoverLetter = Boolean(selectedCoverLetterText);

  useEffect(() => {
    if (reportData) reportRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [reportData]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setErrorMsg('');
    setReportData(null);

    if (!user?.id) {
      setErrorMsg('로그인 후 AI 코칭을 이용해 주세요.');
      onLogin?.();
      return;
    }

    if (!hasResume && !hasCoverLetter) {
      setErrorMsg('분석할 이력서 또는 자소서 내용을 선택해 주세요.');
      return;
    }

    if (!selectedJob) {
      setErrorMsg('AI 코칭에 사용할 채용 공고를 선택해 주세요.');
      return;
    }

    setIsSubmitting(true);
    try {
      const [analysis, coverLetterAnalysis] = await Promise.all([
        hasResume
          ? apiRequest('/analyses', {
              method: 'POST',
              body: {
                resume_id: selectedResume.id,
                job_id: selectedJob.id,
              },
            })
          : Promise.resolve(null),
        hasCoverLetter
          ? apiRequest('/analyses/cover-letter', {
              method: 'POST',
              body: {
                job_text: getJobText(selectedJob),
                cover_letter_text: selectedCoverLetterText,
              },
            })
          : Promise.resolve(null),
      ]);

      setReportData({
        analysis,
        resume: hasResume ? selectedResume : null,
        job: selectedJob,
        coverLetterAnalysis,
        coverLetter: hasCoverLetter ? selectedCoverLetter : null,
      });
    } catch (error) {
      setErrorMsg(error.message || 'AI 코칭을 완료하지 못했습니다.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-[40vh] flex items-center justify-center gap-2 text-sm font-semibold text-[#546657]">
        <Loader2 className="w-5 h-5 animate-spin text-[#2f6f44]" />
        계정 정보를 확인하고 있어요…
      </div>
    );
  }

  if (!user?.id) {
    return (
      <div className="space-y-10 pb-16">
        <section className="relative overflow-hidden rounded-[28px] border border-emerald-100 bg-gradient-to-br from-[#f1fbf5] via-white to-[#f7f4ff] p-6 sm:p-8">
          <div aria-hidden="true" className="pointer-events-none absolute -right-12 -top-24 h-72 w-72 rounded-full bg-emerald-100/70 blur-3xl" />
          <div className="relative flex flex-wrap items-start justify-between gap-5">
            <div className="max-w-none">
              <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-white/90 px-3 py-1.5 text-xs font-bold text-emerald-800 shadow-sm">
                <Sparkles className="w-4 h-4 text-emerald-700" />
                <span>AI 이력서 · 자소서 맞춤 코칭</span>
              </div>
              <h1 className="text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">
                이력서와 자소서를 <span className="text-emerald-700">채용 공고에 맞춰</span> 개선해 보세요
              </h1>
              <p className="mt-2 text-sm leading-6 text-slate-600 lg:whitespace-nowrap">
                저장된 이력서 또는 자소서와 채용 공고를 선택해 분석합니다. 로그인 후 이용해 주세요.
              </p>
            </div>
          </div>
        </section>

        <section className="rounded-3xl border border-[#d7e2d8] bg-white p-8 text-center shadow-xs space-y-4">
          <h2 className="text-lg font-extrabold text-[#162419]">로그인이 필요합니다</h2>
          <p className="text-sm text-[#546657]">저장된 이력서나 자소서를 선택하려면 먼저 로그인해 주세요.</p>
          <button
            type="button"
            onClick={onLogin}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#2f6f44] px-5 py-3 text-sm font-extrabold text-white transition hover:bg-[#245a36]"
          >
            <LogIn className="w-4 h-4" />
            로그인 / 회원가입
          </button>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-10 pb-16">
      <section className="relative overflow-hidden rounded-[28px] border border-emerald-100 bg-gradient-to-br from-[#f1fbf5] via-white to-[#f7f4ff] p-6 sm:p-8">
        <div aria-hidden="true" className="pointer-events-none absolute -right-12 -top-24 h-72 w-72 rounded-full bg-emerald-100/70 blur-3xl" />
        <div className="relative flex flex-wrap items-start justify-between gap-5">
          <div className="max-w-none">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-white/90 px-3 py-1.5 text-xs font-bold text-emerald-800 shadow-sm">
              <Sparkles className="w-4 h-4 text-emerald-700" />
              <span>AI 이력서 · 자소서 맞춤 코칭</span>
            </div>
            <h1 className="text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">
              이력서와 자소서를 <span className="text-emerald-700">채용 공고에 맞춰</span> 개선해 보세요
            </h1>
            <p className="mt-2 text-sm leading-6 text-slate-600 lg:whitespace-nowrap">
              이력서 또는 자소서와 저장된 채용 공고를 선택하면, 선택한 자료에 대해서만 AI 맞춤 피드백을 제공합니다.
            </p>
          </div>
        </div>
      </section>

      {errorMsg && (
        <div role="alert" className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-semibold">
          {errorMsg}
        </div>
      )}

      <form onSubmit={handleSubmit} className="bg-white rounded-3xl border border-[#d7e2d8] p-6 md:p-8 shadow-xs space-y-6">
        <div className="space-y-2">
          <label htmlFor="job-posting" className="flex items-center gap-2 text-sm font-extrabold text-[#162419]">
            <BriefcaseBusiness className="h-4 w-4 text-[#2f6f44]" />
            채용 공고
          </label>
          <div className="relative">
            <select
              id="job-posting"
              value={jobId}
              onChange={(event) => setJobId(event.target.value)}
              disabled={isLoadingInputs}
              className="w-full appearance-none rounded-xl border border-[#c7d6c9] bg-[#fbfdfb] py-3 pl-4 pr-12 text-sm text-[#162419] outline-none focus:border-[#2f6f44] disabled:cursor-not-allowed disabled:opacity-60"
              required
            >
              <option value="">저장된 채용 공고 선택</option>
              {jobs.map((job) => (
                <option key={job.id} value={job.id}>
                  {job.company} · {job.title}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#718174]" />
          </div>
          {jobs.length === 0 && !isLoadingInputs ? (
            <p className="text-xs text-[#718174]">
              저장된 채용 공고가 없습니다.{' '}
              <Link to="/mypage" className="font-bold text-[#2f6f44] underline">
                마이페이지에서 등록
              </Link>
            </p>
          ) : (
            <p className="text-xs text-[#718174]">마이페이지에 저장된 공고 중 하나를 선택해 주세요.</p>
          )}
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          <div className="space-y-4">
            <div className="space-y-2">
              <label htmlFor="resume-selection" className="flex items-center gap-2 text-sm font-extrabold text-[#162419]">
                <FileText className="h-4 w-4 text-[#2f6f44]" />
                이력서
              </label>
              {isLoadingInputs ? (
                <div className="flex items-center gap-2 py-3 text-sm text-[#546657]">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  저장된 이력서를 불러오는 중…
                </div>
              ) : resumes.length ? (
                <div className="relative">
                  <select
                    id="resume-selection"
                    value={resumeId}
                    onChange={(event) => setResumeId(event.target.value)}
                    className="w-full appearance-none rounded-xl border border-[#c7d6c9] bg-[#fbfdfb] py-3 pl-4 pr-12 text-sm text-[#162419] outline-none focus:border-[#2f6f44]"
                  >
                    <option value="">이력서 선택 안 함</option>
                    {resumes.map((resume) => (
                      <option key={resume.id} value={resume.id}>
                        {resume.headline || resume.name || '제목 없는 이력서'}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    aria-hidden="true"
                    className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#546657]"
                  />
                </div>
              ) : (
                <div className="rounded-2xl bg-[#f4f7f4] p-4 text-sm text-[#546657]">
                  저장된 이력서가 없습니다. 자소서만으로도 분석할 수 있습니다.
                  <Link to="/resume-builder" className="ml-2 inline-flex items-center gap-1 font-bold text-[#2f6f44] hover:underline">
                    이력서 작성하기 <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              )}
            </div>

            {selectedResume && (
              <div className="space-y-2 rounded-2xl border border-[#e3f0e5] bg-[#f4f7f4] p-4">
                <div className="flex items-center gap-2 text-sm font-extrabold text-[#162419]">
                  <FileText className="h-4 w-4 text-[#2f6f44]" />
                  {selectedResume.headline || selectedResume.name || '선택한 이력서'}
                </div>
                {selectedResume.summary && (
                  <p className="text-xs leading-relaxed text-[#546657]">{selectedResume.summary}</p>
                )}
                {selectedResume.skills?.length > 0 && (
                  <p className="text-xs text-[#546657]">
                    보유 역량: {selectedResume.skills.join(', ')}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="space-y-4">
            <div className="space-y-2">
              <label htmlFor="cover-letter-selection" className="flex items-center gap-2 text-sm font-extrabold text-[#162419]">
                <PenTool className="h-4 w-4 text-[#2f6f44]" />
                자소서
              </label>
              {isLoadingInputs ? (
                <div className="flex items-center gap-2 py-3 text-sm text-[#546657]">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  저장된 자소서를 불러오는 중…
                </div>
              ) : coverLetters.length ? (
                <div className="relative">
                  <select
                    id="cover-letter-selection"
                    value={coverLetterId}
                    onChange={(event) => setCoverLetterId(event.target.value)}
                    className="w-full appearance-none rounded-xl border border-[#c7d6c9] bg-[#fbfdfb] py-3 pl-4 pr-12 text-sm text-[#162419] outline-none focus:border-[#2f6f44]"
                  >
                    <option value="">자소서 선택 안 함</option>
                    {coverLetters.map((document) => (
                      <option key={document.id} value={document.id}>
                        {document.title.replace(/^자소서:\s*/, '')}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    aria-hidden="true"
                    className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#546657]"
                  />
                </div>
              ) : (
                <div className="rounded-2xl bg-[#f4f7f4] p-4 text-sm text-[#546657]">
                  저장된 자소서가 없습니다.
                  <Link to="/cover-letter" className="ml-2 inline-flex items-center gap-1 font-bold text-[#2f6f44] hover:underline">
                    자소서 작성하기 <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              )}
            </div>

            {selectedCoverLetter && (
              <div className="space-y-2 rounded-2xl border border-[#e3f0e5] bg-[#f4f7f4] p-4">
                <div className="flex items-center gap-2 text-sm font-extrabold text-[#162419]">
                  <FileText className="h-4 w-4 text-[#2f6f44]" />
                  {selectedCoverLetter.title.replace(/^자소서:\s*/, '')}
                </div>
                <p className="line-clamp-4 whitespace-pre-wrap break-words text-xs leading-relaxed text-[#546657]">
                  {selectedCoverLetterText}
                </p>
              </div>
            )}
          </div>
        </div>

        <button
          type="submit"
          disabled={isLoadingInputs || !jobId || (!resumeId && !coverLetterId) || isSubmitting}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#2f6f44] px-5 py-3.5 text-sm font-extrabold text-white transition hover:bg-[#245a36] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              공고와 선택한 자료를 분석하고 있어요…
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              AI 맞춤 코칭 받기
            </>
          )}
        </button>
      </form>

      {isSubmitting && (
        <div
          role="status"
          aria-live="polite"
          aria-label="AI 맞춤 코칭 분석 중"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs print:hidden"
        >
          <div className="w-full max-w-md space-y-5 rounded-3xl border border-[#b5d9be] bg-[#fbfdfb] p-7 text-center shadow-2xl">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#e3f0e5] text-[#2f6f44]">
              <Loader2 className="h-8 w-8 animate-spin" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-base font-black text-[#162419]">AI 맞춤 코칭을 준비하고 있습니다</h3>
              <p className="text-xs leading-relaxed text-[#546657]">
                선택한 이력서·자소서와 채용 공고의 조건을 대조하고 있어요.
              </p>
            </div>
            <div className="space-y-2 rounded-2xl border border-[#dfeadf] bg-[#f4f7f4] p-4 text-left text-xs">
              <p className="flex items-center gap-2 font-bold text-[#2f6f44]">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#dfeadf] text-[10px]">1</span>
                선택한 자료를 확인하고 있어요
              </p>
              <p className="flex items-center gap-2 font-bold text-[#546657]">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white text-[10px]">2</span>
                공고 요건과의 매칭 항목을 분석하고 있어요
              </p>
              <p className="flex items-center gap-2 font-bold text-[#546657]">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white text-[10px]">3</span>
                맞춤 개선 피드백을 생성하고 있어요
              </p>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#e3f0e5]">
              <div className="h-full w-2/3 animate-pulse rounded-full bg-[#2f6f44]" />
            </div>
          </div>
        </div>
      )}

      {reportData?.analysis && (
        <div ref={reportRef} className="scroll-mt-44">
          <ReportPage
            key={reportData.analysis.id}
            reportData={reportData}
            onReset={() => setReportData(null)}
          />
        </div>
      )}
      {reportData?.coverLetterAnalysis && (
        <div ref={!reportData.analysis ? reportRef : undefined} className="scroll-mt-44">
          <CoverLetterFeedbackReport
            report={reportData.coverLetterAnalysis}
            job={reportData.job}
            coverLetter={reportData.coverLetter}
          />
        </div>
      )}
    </div>
  );
}
