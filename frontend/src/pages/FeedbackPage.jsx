import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, BriefcaseBusiness, CheckCircle2, ChevronDown, FileText, Loader2, LogIn, Minus, PenTool, Sparkles } from 'lucide-react';
import { apiRequest } from '../api.js';
import { fromBackendRecord } from '../api/resumeApi.js';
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
  const companyInfo = String(job.company_info || '').trim();
  return [
    job.company && `회사: ${job.company}`,
    job.title && `직무: ${job.title}`,
    (job.description || job.content) && `주요 업무:\n${job.description || job.content}`,
    job.required_experience && `필요 경력: ${job.required_experience}`,
    job.required_skills?.length && `필수 역량: ${job.required_skills.join(', ')}`,
    job.required_qualifications?.length && `필수 자격요건: ${job.required_qualifications.join(', ')}`,
    job.preferred_qualifications?.length && `우대사항: ${job.preferred_qualifications.join(', ')}`,
    companyInfo && job.company_info_status === 'verified'
      ? `확인된 기업 정보(연봉·복지·기업 정보):\n${companyInfo}`
      : companyInfo
        ? `출처 확인이 필요한 참고 기업 정보(사실로 단정하지 않음):\n${companyInfo}`
        : '',
  ]
    .filter(Boolean)
    .join('\n\n')
    .slice(0, 20_000);
}

function deduplicateCoverLetterDocuments(records) {
  const newestFirst = [...records].sort((left, right) => {
    const leftTime = Date.parse(left.updated_at || left.created_at || '') || 0;
    const rightTime = Date.parse(right.updated_at || right.created_at || '') || 0;
    return rightTime - leftTime;
  });
  const seen = new Set();
  const uniqueDocuments = [];
  const duplicates = [];

  newestFirst.forEach((document) => {
    const title = String(document.title || '')
      .replace(/^(?:자소서|자기소개서)[:：]\s*/, '')
      .trim()
      .normalize('NFKC')
      .toLocaleLowerCase('ko-KR')
      .replace(/[^\p{L}\p{N}]/gu, '');

    if (!title) {
      uniqueDocuments.push(document);
      return;
    }

    const groupKey =
      document.cover_letter_group_id || document.cover_letter_title || '';
    const dedupeKey = groupKey ? `${groupKey}::${title}` : title;

    if (seen.has(dedupeKey)) duplicates.push(document);
    else {
      seen.add(dedupeKey);
      uniqueDocuments.push(document);
    }
  });

  return { uniqueDocuments, duplicates };
}

function getCoverLetterAnchors(text) {
  const parts = text.split(/(?<=[.!?。？！])(?=\s)|(?<=\n)/u);
  let anchorId = 0;
  const anchors = [];
  let pendingWhitespace = '';

  parts.forEach((displayText) => {
    const anchorText = displayText.trim();
    if (!anchorText) {
      pendingWhitespace += displayText;
      return;
    }
    anchorId += 1;
    anchors.push({
      anchor_id: anchorId,
      text: `${pendingWhitespace}${anchorText}`.trim().slice(0, 1_200),
      display_text: `${pendingWhitespace}${displayText}`,
    });
    pendingWhitespace = '';
  });

  if (pendingWhitespace && anchors.length) {
    anchors[anchors.length - 1].display_text += pendingWhitespace;
  }

  if (!anchors.length) return [];

  const groupSize = Math.ceil(anchors.length / 80);
  return Array.from({ length: Math.ceil(anchors.length / groupSize) }, (_, index) => {
    const group = anchors.slice(index * groupSize, (index + 1) * groupSize);
    return {
      anchor_id: index + 1,
      text: group.map((anchor) => anchor.text).join(' ').slice(0, 1_200),
      display_text: group.map((anchor) => anchor.display_text).join(''),
    };
  });
}

function getResumeSectionAnchors(resume) {
  const sections = resume?.sections || {};
  const contentTag = (tag) => resume?.content?.match(new RegExp(`^\\[${tag}\\]\\s*(.*)$`, 'm'))?.[1] || '';
  const militaryFields = resume?.content?.match(/^\[병역\]\s*(.*)$/m)?.[1]?.split('|').map((field) => field.trim()) || [];
  const formatDates = (section) => [section.start_date, section.end_date].filter(Boolean).join(' ~ ');
  const sectionTexts = [
    {
      section_key: 'profile',
      text: [
        contentTag('지원기업') && `지원기업: ${contentTag('지원기업')}`,
        contentTag('희망직무') && `희망직무: ${contentTag('희망직무')}`,
      ].filter(Boolean).join('\n'),
    },
    {
      section_key: 'education',
      text: (sections.education || [])
        .map((item) => [formatDates(item), item.school, item.field_of_study, item.degree].filter(Boolean).join(' · '))
        .join('\n'),
    },
    {
      section_key: 'experience',
      text: (sections.experience || [])
        .map((item) => [formatDates(item), item.company, item.role, item.description].filter(Boolean).join(' · '))
        .join('\n'),
    },
    {
      section_key: 'projects',
      text: (sections.projects || [])
        .map((item) => [formatDates(item), item.name, item.organization, item.description].filter(Boolean).join(' · '))
        .join('\n'),
    },
    {
      section_key: 'certifications',
      text: (sections.certifications || [])
        .map((item) => [item.name, item.issued_at, item.issuer].filter(Boolean).join(' · '))
        .join('\n'),
    },
    {
      section_key: 'military',
      text: [militaryFields[0], militaryFields[1], militaryFields[3], militaryFields[4]].filter(Boolean).join(' · '),
    },
    {
      section_key: 'skills',
      text: (resume?.skills || []).join(' · '),
    },
    {
      section_key: 'summary',
      text: resume?.summary || '',
    },
  ];

  return sectionTexts.map((section, index) => ({
    anchor_id: index + 1,
    page: 1,
    x_pct: 95,
    y_pct: 12 + index * 10,
    section_key: section.section_key,
    text: `${section.section_key}: ${section.text.slice(0, 1100) || '(내용 없음)'}`,
  }));
}

const COVER_LETTER_SECTION_ORDER = ['지원 동기', '직무 경험 및 역량', '성장과정'];

function getCoverLetterSectionTitle(document) {
  return (document.title || '').replace(/^(?:자소서|자기소개서)[:：]\s*/, '').trim() || '자기소개서';
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function formatCombinedCoverLetterText(sections) {
  return sections
    .map((section, index) => `${index + 1}. ${section.title} (${section.content.length}자)\n${section.content}`)
    .join('\n\n');
}

function buildCombinedCoverLetter(documents) {
  const sections = documents
    .map((document, index) => ({
      document,
      documentId: document.id,
      index,
      title: getCoverLetterSectionTitle(document),
      content: document.content?.trim() || '',
    }))
    .filter((section) => section.content)
    .sort((left, right) => {
      const leftOrder = COVER_LETTER_SECTION_ORDER.indexOf(left.title);
      const rightOrder = COVER_LETTER_SECTION_ORDER.indexOf(right.title);
      const leftRank = leftOrder < 0 ? COVER_LETTER_SECTION_ORDER.length : leftOrder;
      const rightRank = rightOrder < 0 ? COVER_LETTER_SECTION_ORDER.length : rightOrder;
      return leftRank - rightRank || left.index - right.index;
    })
    .map(({ document, documentId, title, content }) => ({ document, documentId, title, content }));
  return { sections, text: formatCombinedCoverLetterText(sections) };
}

function groupCoverLetterDocuments(documents) {
  const groups = [];
  const groupsByKey = new Map();

  documents.forEach((document) => {
    const groupId = String(document.cover_letter_group_id || '').trim();
    const coverLetterTitle = String(document.cover_letter_title || '').trim();
    const key = groupId
      ? `group:${groupId}`
      : coverLetterTitle
        ? `title:${coverLetterTitle}`
        : `document:${document.id}`;

    let group = groupsByKey.get(key);
    if (!group) {
      group = {
        key,
        title: coverLetterTitle || getCoverLetterSectionTitle(document),
        hasCoverLetterTitle: Boolean(coverLetterTitle),
        documents: [],
      };
      groupsByKey.set(key, group);
      groups.push(group);
    } else if (coverLetterTitle && !group.hasCoverLetterTitle) {
      group.title = coverLetterTitle;
      group.hasCoverLetterTitle = true;
    }
    group.documents.push(document);
  });

  return groups;
}

function splitCombinedCoverLetterText(text, sections) {
  const lines = text.split('\n');
  const headings = sections.map((section, index) => ({
    section,
    index,
    lineIndex: -1,
    pattern: new RegExp(`^\\d+\\.\\s+${escapeRegExp(section.title)}\\s*\\(\\d+자\\)\\s*$`),
  }));
  let searchFrom = 0;
  headings.forEach((heading) => {
    const foundIndex = lines.findIndex(
      (line, lineIndex) => lineIndex >= searchFrom && heading.pattern.test(line.trim()),
    );
    if (foundIndex < 0) {
      throw new Error('문항 제목 형식이 변경되어 문항별로 저장할 수 없습니다. 미리보기 형식의 문항 제목을 유지해 주세요.');
    }
    heading.lineIndex = foundIndex;
    searchFrom = foundIndex + 1;
  });
  return headings.map((heading, headingIndex) => {
    const endIndex = headingIndex + 1 < headings.length ? headings[headingIndex + 1].lineIndex : lines.length;
    return {
      ...heading.section,
      content: lines.slice(heading.lineIndex + 1, endIndex).join('\n').trim(),
    };
  });
}

export default function FeedbackPage({ user, authLoading, onLogin }) {
  const [searchParams] = useSearchParams();
  const requestedJobId = searchParams.get('jobId') || '';
  const [resumes, setResumes] = useState([]);
  const [resumeId, setResumeId] = useState('');
  const [coverLetters, setCoverLetters] = useState([]);
  const [selectedCoverLetterKeys, setSelectedCoverLetterKeys] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [jobId, setJobId] = useState('');
  const [jobUrl, setJobUrl] = useState('');
  const [isLoadingJobUrl, setIsLoadingJobUrl] = useState(false);
  const [jobUrlNotice, setJobUrlNotice] = useState('');
  const [reportData, setReportData] = useState(null);
  const reportRef = useRef(null);
  const coverLetterReportRef = useRef(null);
  const [coverLetterScrollRequest, setCoverLetterScrollRequest] = useState(0);
  const [isLoadingInputs, setIsLoadingInputs] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCoverLetterReanalyzing, setIsCoverLetterReanalyzing] = useState(false);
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
      setSelectedCoverLetterKeys([]);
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
      .then(async ([resumeRecords, documentRecords, jobRecords]) => {
        if (!active) return;
        // Resume and job endpoints return insertion order; reverse them to show newest first.
        const savedResumes = Array.isArray(resumeRecords) ? [...resumeRecords].reverse() : [];
        const coverLetterRecords = (Array.isArray(documentRecords) ? documentRecords : []).filter(
          (document) => /^(?:자소서|자기소개서)[:：]\s*/.test(document.title || '') && document.content?.trim(),
        );
        const { uniqueDocuments, duplicates } = deduplicateCoverLetterDocuments(coverLetterRecords);
        const deleteResults = await Promise.allSettled(
          duplicates.map((document) => apiRequest(`/documents/${encodeURIComponent(document.id)}`, { method: 'DELETE' })),
        );
        const failedIds = new Set(
          deleteResults.flatMap((result, index) =>
            result.status === 'rejected' && result.reason.status !== 404 ? [duplicates[index].id] : [],
          ),
        );
        const savedCoverLetters = [
          ...uniqueDocuments,
          ...duplicates.filter((document) => failedIds.has(document.id)),
        ];
        setResumes(savedResumes);
        setResumeId('');
        setCoverLetters(savedCoverLetters);
        setSelectedCoverLetterKeys([]);
        const savedJobs = Array.isArray(jobRecords) ? [...jobRecords].reverse() : [];
        setJobs(savedJobs);
        setJobId(savedJobs.some((job) => job.id === requestedJobId) ? requestedJobId : '');
        if (failedIds.size) {
          setErrorMsg('중복 자기소개서를 휴지통으로 옮기지 못했습니다. 새로고침 후 다시 확인해 주세요.');
        }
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
  }, [authLoading, requestedJobId, user?.id]);

  const selectedResume = resumes.find((resume) => resume.id === resumeId);
  const selectedResumeText = getResumeText(selectedResume);
  const coverLetterGroups = groupCoverLetterDocuments(coverLetters);
  const selectedCoverLetterGroups = coverLetterGroups.filter((group) => selectedCoverLetterKeys.includes(group.key));
  const combinedCoverLetter = buildCombinedCoverLetter(selectedCoverLetterGroups.flatMap((group) => group.documents));
  const combinedCoverLetterText = combinedCoverLetter.text;
  const combinedCoverLetterAnchors = getCoverLetterAnchors(combinedCoverLetterText);
  const selectedJob = jobs.find((job) => job.id === jobId);
  const hasResume = Boolean(selectedResumeText.trim());
  const hasCoverLetter = Boolean(selectedCoverLetterGroups.length && combinedCoverLetterText);
  const analysisResult = reportData?.analysis;
  const coverLetterAnalysisResult = reportData?.coverLetterAnalysis;

  useEffect(() => {
    if (!analysisResult && !coverLetterAnalysisResult) return;
    if (coverLetterScrollRequest) return;
    const targetRef = analysisResult ? reportRef : coverLetterReportRef;
    targetRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [analysisResult, coverLetterAnalysisResult, coverLetterScrollRequest]);

  useEffect(() => {
    if (coverLetterScrollRequest) {
      coverLetterReportRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [coverLetterScrollRequest]);

  const handleCoverLetterSave = async (content) => {
    const currentSections = reportData?.coverLetterSections;
    if (!currentSections?.length) throw new Error('저장된 자기소개서를 찾을 수 없습니다.');

    const parsedSections = splitCombinedCoverLetterText(content, currentSections);
    if (parsedSections.some((section) => !section.content)) {
      throw new Error('비어 있는 자기소개서 문항이 있습니다. 모든 문항 내용을 입력해 주세요.');
    }

    const updatedSections = [];
    for (const section of parsedSections) {
      const original = currentSections.find((item) => item.documentId === section.documentId);
      if ((original?.content || '').trim() === section.content) {
        updatedSections.push({ documentId: section.documentId, title: section.title, content: section.content });
        continue;
      }
      const updatedDocument = await apiRequest(`/documents/${encodeURIComponent(section.documentId)}`, {
        method: 'PATCH',
        body: { content: section.content },
      });
      setCoverLetters((current) =>
        current.map((document) => (document.id === updatedDocument.id ? updatedDocument : document)),
      );
      updatedSections.push({
        documentId: section.documentId,
        title: section.title,
        content: updatedDocument.content?.trim() || section.content,
      });
    }

    const updatedText = formatCombinedCoverLetterText(updatedSections);
    const updatedCoverLetter = {
      id: 'combined-cover-letter',
      title: reportData?.coverLetter?.title || '전체 자기소개서',
      content: updatedText,
    };
    setReportData((current) =>
      current
        ? {
            ...current,
            coverLetter: updatedCoverLetter,
            coverLetterAnchors: getCoverLetterAnchors(updatedText),
            coverLetterSections: updatedSections,
          }
        : current,
    );
    return updatedCoverLetter;
  };

  const handleCoverLetterReanalyze = async (contentOverride) => {
    const currentReport = reportData;
    const currentCoverLetter = currentReport?.coverLetter;
    const currentJob = currentReport?.job;
    const coverLetterText = (
      typeof contentOverride === 'string' ? contentOverride : currentCoverLetter?.content || ''
    ).trim();
    if (!currentCoverLetter?.content || !coverLetterText || !currentJob) {
      throw new Error('다시 분석할 자기소개서와 채용 공고를 찾을 수 없습니다.');
    }

    const currentAnchors = getCoverLetterAnchors(coverLetterText);
    setIsCoverLetterReanalyzing(true);
    try {
      const analysis = await apiRequest('/analyses/cover-letter', {
        method: 'POST',
        body: {
          job_text: getJobText(currentJob),
          cover_letter_text: coverLetterText,
          anchors: currentAnchors.map(({ anchor_id, text }) => ({ anchor_id, text })),
        },
      });

      setReportData((current) =>
        current?.coverLetter && current?.job?.id === currentJob.id
          ? {
              ...current,
              coverLetterAnalysis: analysis,
              coverLetterAnchors: currentAnchors,
            }
          : current,
      );
      setCoverLetterScrollRequest((current) => current + 1);
      return analysis;
    } finally {
      setIsCoverLetterReanalyzing(false);
    }
  };

  const refreshAndSelectSavedJob = async (parsedJob) => {
    const savedJobs = await apiRequest('/jobs');
    const orderedJobs = Array.isArray(savedJobs) ? [...savedJobs].reverse() : [];
    const { uniqueJobs } = deduplicateJobs(orderedJobs, { newestFirst: true });
    const savedJob = uniqueJobs.find((item) => item.id === parsedJob.id)
      || uniqueJobs.find((item) => sameJob(item, parsedJob));
    if (!savedJob) {
      throw new Error('공고 분석은 완료됐지만 마이페이지 저장 목록에서 확인되지 않았습니다. 로그인 상태를 확인하고 다시 시도해 주세요.');
    }
    setJobs((current) => [
      ...uniqueJobs,
      ...current.filter((item) => String(item.id).startsWith('draft:') && !sameJob(item, savedJob)),
    ]);
    setJobId(savedJob.id);
    setJobUrl('');
    return savedJob;
  };

  const loadJobUrl = async () => {
    const rawUrl = jobUrl.trim().replace(/[.,;)]*$/, '');
    if (!rawUrl) {
      setErrorMsg('채용 공고 URL을 입력해 주세요.');
      return;
    }
    let parsedUrl;
    try {
      parsedUrl = new URL(rawUrl.startsWith('//')
        ? `https:${rawUrl}`
        : /^[a-z][a-z0-9+.-]*:\/\//i.test(rawUrl)
          ? rawUrl
          : `https://${rawUrl}`);
    } catch {
      setErrorMsg('채용 공고 주소를 확인해 주세요. 예: https://www.saramin.co.kr/...');
      return;
    }
    if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
      setErrorMsg('채용 공고 URL은 http 또는 https 주소여야 합니다.');
      return;
    }

    setErrorMsg('');
    setJobUrlNotice('URL에서 공고를 불러오는 중…');
    setIsLoadingJobUrl(true);
    try {
      const extracted = await apiRequest('/jobs/extract-url', {
        method: 'POST',
        body: { url: parsedUrl.toString() },
      });
      const sourceUrl = extracted.source_url || parsedUrl.toString();
      const sourceHost = (() => { try { return new URL(sourceUrl).hostname.replace(/^www\./, ''); } catch { return ''; } })();
      const draftJob = {
        id: `draft:${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`}`,
        company: extracted.company || sourceHost || '회사명 확인 필요',
        title: extracted.title || '모집 직무 확인 필요',
        description: String(extracted.description || '').slice(0, 5_000),
        content: String(extracted.description || '').slice(0, 5_000),
        source_url: sourceUrl,
        required_skills: [],
        required_qualifications: [],
        preferred_qualifications: [],
      };
      const existingSavedJob = jobs.find((item) => !String(item.id).startsWith('draft:') && sameJob(item, draftJob));
      if (existingSavedJob) {
        setJobId(existingSavedJob.id);
        setJobUrl('');
        setJobUrlNotice('이미 저장된 공고를 선택했습니다. 새 저장은 하지 않았어요.');
      } else {
        const existingDraft = jobs.find((item) => String(item.id).startsWith('draft:') && sameJob(item, draftJob));
        if (existingDraft) {
          setJobId(existingDraft.id);
          setJobUrl(existingDraft.source_url || parsedUrl.toString());
          setJobUrlNotice('이미 목록에 있는 URL 미리보기를 선택했습니다. AI 맞춤 코칭을 완료하면 마이페이지에 저장됩니다.');
        } else {
          setJobs((current) => [draftJob, ...current]);
          setJobId(draftJob.id);
          setJobUrl(parsedUrl.toString());
          setJobUrlNotice('공고 미리보기를 선택했습니다. 이력서·자소서를 고른 뒤 AI 맞춤 코칭을 완료하면 마이페이지에 저장됩니다.');
        }
      }
    } catch (error) {
      setJobUrlNotice('');
      setErrorMsg(error.message || 'URL에서 채용 공고를 불러오지 못했습니다.');
    } finally {
      setIsLoadingJobUrl(false);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setErrorMsg('');
    setCoverLetterScrollRequest(0);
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

    if (!selectedJob && !jobUrl.trim()) {
      setErrorMsg('저장된 공고를 선택하거나 채용 공고 URL을 입력해 주세요.');
      return;
    }

    let parsedUrl = null;
    if (jobUrl.trim()) {
      try {
        const rawUrl = jobUrl.trim().replace(/[.,;)]*$/, '');
        const absoluteUrl = rawUrl.startsWith('//')
          ? `https:${rawUrl}`
          : /^[a-z][a-z0-9+.-]*:\/\//i.test(rawUrl)
            ? rawUrl
            : `https://${rawUrl}`;
        parsedUrl = new URL(absoluteUrl);
      } catch {
        setErrorMsg('채용 공고 주소를 확인해 주세요. 예: https://www.saramin.co.kr/...');
        return;
      }
      if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
        setErrorMsg('채용 공고 URL은 http 또는 https 주소여야 합니다.');
        return;
      }
      setJobUrl(parsedUrl.toString());
    }

    setIsSubmitting(true);
    let jobIdToRollback = '';
    let analysisIdToRollback = '';
    try {
      let coachingJob = selectedJob;
      if (parsedUrl) {
        const parsedPosting = await apiRequest('/jobs/parse-url', {
          method: 'POST',
          body: {
            url: parsedUrl.toString(),
            resume_skills: selectedResume?.skills || [],
            resume_summary: selectedResume?.summary || selectedResume?.content || combinedCoverLetterText.slice(0, 4_000),
          },
        });
        coachingJob = parsedPosting.job;
        jobIdToRollback = coachingJob.id;
      }
      if (!coachingJob) throw new Error('채용 공고를 불러오지 못했습니다.');

      const [analysisResult, coverLetterResult] = await Promise.allSettled([
        hasResume
          ? apiRequest('/analyses', {
              method: 'POST',
              body: {
                resume_id: selectedResume.id,
                job_id: coachingJob.id,
              },
            })
          : Promise.resolve(null),
        hasCoverLetter
          ? apiRequest('/analyses/cover-letter', {
              method: 'POST',
              body: {
                job_text: getJobText(coachingJob),
                cover_letter_text: combinedCoverLetterText,
                anchors: combinedCoverLetterAnchors.map(({ anchor_id, text }) => ({ anchor_id, text })),
              },
            })
          : Promise.resolve(null),
      ]);
      const analysis = analysisResult.status === 'fulfilled' ? analysisResult.value : null;
      const coverLetterAnalysis = coverLetterResult.status === 'fulfilled' ? coverLetterResult.value : null;
      if (jobIdToRollback && analysis?.id) analysisIdToRollback = analysis.id;
      const failedAnalysis = [analysisResult, coverLetterResult].find((result) => result.status === 'rejected');
      if (failedAnalysis) throw failedAnalysis.reason;

      if (jobIdToRollback) {
        try {
          coachingJob = await refreshAndSelectSavedJob(coachingJob);
        } catch {
          setJobs((current) => [coachingJob, ...current.filter((item) => item.id !== coachingJob.id && !String(item.id).startsWith('draft:'))]);
          setJobId(coachingJob.id);
          setJobUrl('');
        }
        setJobUrlNotice(`${coachingJob.company} · ${coachingJob.title} 공고의 AI 맞춤 코칭을 완료해 마이페이지에 저장했습니다.`);
        jobIdToRollback = '';
        analysisIdToRollback = '';
      }

      setReportData({
        analysis,
        resume: hasResume ? selectedResume : null,
        visualResume: hasResume ? fromBackendRecord(selectedResume) : null,
        visualResumeAnchors: hasResume ? getResumeSectionAnchors(selectedResume) : [],
        job: coachingJob,
        coverLetterAnalysis,
        coverLetter: hasCoverLetter
          ? {
              id: 'combined-cover-letter',
              title: selectedCoverLetterGroups.map((group) => group.title).join(' · ') || '전체 자기소개서',
              content: combinedCoverLetterText,
            }
          : null,
        coverLetterAnchors: hasCoverLetter ? combinedCoverLetterAnchors : [],
        coverLetterSections: hasCoverLetter
          ? combinedCoverLetter.sections.map(({ documentId, title, content }) => ({ documentId, title, content }))
          : [],
      });
    } catch (error) {
      if (analysisIdToRollback) {
        await apiRequest(`/analyses/${encodeURIComponent(analysisIdToRollback)}`, { method: 'DELETE' }).catch(() => {});
      }
      if (jobIdToRollback) {
        try {
          await apiRequest(`/jobs/${encodeURIComponent(jobIdToRollback)}`, { method: 'DELETE' });
          setJobs((current) => current.filter((item) => item.id !== jobIdToRollback));
        } catch {
          setErrorMsg(`${error.message || 'AI 코칭을 완료하지 못했습니다.'} 공고 저장을 취소하지 못했으니 마이페이지에서 확인해 주세요.`);
          return;
        }
      }
      setErrorMsg(error.message || 'AI 코칭을 완료하지 못했습니다.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (authLoading) {
    return (
      <div className="page-loading-state min-h-[40vh] flex items-center justify-center gap-2 text-sm font-semibold text-[#546657]">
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
          <div className="flex items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <select
                id="job-posting"
                value={jobId}
                onChange={(event) => {
                  const value = event.target.value;
                  setJobId(value);
                  const draftJob = jobs.find((item) => item.id === value && String(item.id).startsWith('draft:'));
                  if (draftJob) {
                    setJobUrl(draftJob.source_url || '');
                    setJobUrlNotice('공고 미리보기입니다. AI 맞춤 코칭을 완료하면 마이페이지에 저장됩니다.');
                  } else {
                    setJobUrl('');
                    setJobUrlNotice('');
                  }
                }}
                disabled={isLoadingInputs}
                className="w-full appearance-none rounded-xl border border-[#c7d6c9] bg-[#fbfdfb] py-3 pl-4 pr-12 text-sm text-[#162419] outline-none focus:border-[#2f6f44] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <option value="">저장된 공고 또는 URL 미리보기 선택</option>
                {jobs.map((job) => (
                  <option key={job.id} value={job.id}>
                    {String(job.id).startsWith('draft:') ? '미리보기 · ' : '저장됨 · '}{job.company} · {job.title}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#718174]" />
            </div>
            {selectedJob && String(selectedJob.id).startsWith('draft:') && <button type="button" onClick={() => { setJobs((current) => current.filter((item) => item.id !== selectedJob.id)); setJobId(''); setJobUrl(''); setJobUrlNotice('URL 미리보기를 선택 목록에서 삭제했습니다.'); }} aria-label="선택한 URL 미리보기 삭제" title="선택한 URL 미리보기 삭제" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-rose-200 bg-white text-xl font-medium leading-none text-rose-600 transition hover:bg-rose-50">−</button>}
          </div>
          {jobs.length === 0 && !isLoadingInputs ? (
            <p className="text-xs text-[#718174]">
              저장된 채용 공고가 없습니다. URL을 입력해 분석할 수 있습니다.{' '}
              <Link to="/mypage" className="font-bold text-[#2f6f44] underline">
                마이페이지에서 등록
              </Link>
            </p>
          ) : (
            <p className="text-xs leading-5 text-[#718174]">URL 미리보기 공고는 임시 선택 목록에 남습니다. AI 맞춤 코칭을 완료한 공고만 마이페이지에 저장되며, 미완료 항목은 − 버튼으로 삭제할 수 있어요.</p>
          )}
          <div className="flex gap-2">
            <input
              id="job-posting-url"
              type="url"
              value={jobUrl}
              onChange={(event) => { setJobUrl(event.target.value); setJobUrlNotice(''); if (event.target.value) setJobId(''); }}
              placeholder="또는 채용 공고 URL을 입력하세요"
              disabled={isLoadingInputs}
              className="min-w-0 flex-1 rounded-xl border border-[#c7d6c9] bg-[#fbfdfb] px-4 py-3 text-sm text-[#162419] outline-none focus:border-[#2f6f44] disabled:cursor-not-allowed disabled:opacity-60"
            />
            <button type="button" onClick={() => void loadJobUrl()} disabled={isLoadingInputs || isLoadingJobUrl || !jobUrl.trim()} className="shrink-0 rounded-xl bg-[#eaf4ec] px-4 py-3 text-xs font-extrabold text-[#2f6f44] transition hover:bg-[#dceee0] disabled:cursor-not-allowed disabled:opacity-50">
              {isLoadingJobUrl ? '불러오는 중…' : 'URL 불러와 선택'}
            </button>
          </div>
          {jobUrlNotice && <p role="status" className="text-xs font-semibold text-[#2f6f44]">{jobUrlNotice}</p>}
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="min-w-0 space-y-4">
            <div className="space-y-2">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="flex items-center gap-2 text-sm font-extrabold text-[#162419]">
                      <FileText className="h-4 w-4 text-[#2f6f44]" />
                      이력서 선택
                    </h2>
                    <p className="mt-1 text-xs leading-5 text-[#718174]">분석할 저장 이력서를 골라 주세요.</p>
                  </div>
                  {resumeId && <button type="button" onClick={() => setResumeId('')} className="shrink-0 rounded-lg border border-[#d7e2d8] bg-white px-2.5 py-1.5 text-xs font-bold text-[#546657] transition hover:border-[#2f6f44] hover:text-[#2f6f44]">선택 해제</button>}
                </div>
              </div>
              {isLoadingInputs ? (
                <div className="flex items-center gap-2 py-3 text-sm text-[#546657]">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  저장된 이력서를 불러오는 중…
                </div>
              ) : resumes.length ? (
                <div className="space-y-2 rounded-2xl border border-[#e3ebe4] bg-[#f8fbf8] p-3">
                  <h3 className="flex items-center justify-between text-[11px] font-extrabold text-[#536958]"><span>저장된 이력서</span><span className="rounded-full bg-white px-2 py-0.5 text-[10px] text-[#718174]">{resumes.length}</span></h3>
                  <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
                    {resumes.map((resume) => {
                      const selected = resumeId === resume.id;
                      return <button key={resume.id} type="button" aria-pressed={selected} onClick={() => setResumeId((current) => current === resume.id ? '' : resume.id)} className={`flex w-full items-start gap-2.5 rounded-xl border p-2.5 text-left transition ${selected ? 'border-[#2f6f44] bg-[#edf7ef] ring-1 ring-[#2f6f44]/15' : 'border-[#e5ebe5] bg-white hover:border-[#9fc4a6] hover:bg-[#f7fbf7]'}`}>
                        <FileText className={`mt-0.5 h-4 w-4 shrink-0 ${selected ? 'text-[#2f6f44]' : 'text-[#849487]'}`} />
                        <span className="min-w-0 flex-1"><b className="block truncate text-xs font-bold text-[#24372a]">{resume.headline || resume.name || '제목 없는 이력서'}</b><small className="mt-1 block line-clamp-2 break-words text-[10px] leading-4 text-[#718174]">{resume.summary || resume.content || '저장된 이력서 내용으로 분석합니다.'}</small>{resume.skills?.length > 0 && <small className="mt-1 block truncate text-[10px] text-[#547b5c]">보유 역량 · {resume.skills.join(', ')}</small>}</span>
                        {selected && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#2f6f44]" />}
                      </button>;
                    })}
                  </div>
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

          </div>

          <div className="min-w-0 space-y-4">
            <div className="space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-extrabold text-[#162419]">
                    <PenTool className="h-4 w-4 text-[#2f6f44]" />
                    자소서 선택
                  </h2>
                  <p className="mt-1 text-xs leading-5 text-[#718174]">기업명으로 저장한 자기소개서를 여러 개 선택하면 선택한 문항을 모두 합쳐 분석합니다.</p>
                </div>
                {selectedCoverLetterGroups.length > 0 && <button type="button" onClick={() => setSelectedCoverLetterKeys([])} className="shrink-0 rounded-lg border border-[#d7e2d8] bg-white px-2.5 py-1.5 text-xs font-bold text-[#546657] transition hover:border-[#2f6f44] hover:text-[#2f6f44]">선택 해제</button>}
              </div>
              {isLoadingInputs ? (
                <div className="flex items-center gap-2 py-3 text-sm text-[#546657]">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  저장한 자료를 불러오는 중…
                </div>
              ) : coverLetters.length ? (
                <div className="space-y-3 rounded-2xl border border-[#e3ebe4] bg-[#f8fbf8] p-3">
                  <section>
                    <h3 className="mb-2 flex items-center justify-between text-[11px] font-extrabold text-[#536958]"><span>저장된 자기소개서</span><span className="rounded-full bg-white px-2 py-0.5 text-[10px] text-[#718174]">{coverLetterGroups.length}개 자기소개서</span></h3>
                    <div className="space-y-2">
                      {coverLetterGroups.map((group) => {
                        const isSelected = selectedCoverLetterKeys.includes(group.key);
                        const groupSections = buildCombinedCoverLetter(group.documents).sections;
                        return (
                          <button key={group.key} type="button" aria-pressed={isSelected} onClick={() => setSelectedCoverLetterKeys((current) => isSelected ? current.filter((key) => key !== group.key) : [...current, group.key])} className={`flex w-full items-start gap-2.5 rounded-xl border p-2.5 text-left transition ${isSelected ? 'border-[#2f6f44] bg-[#edf7ef] ring-1 ring-[#2f6f44]/15' : 'border-[#e5ebe5] bg-white hover:border-[#9fc4a6] hover:bg-[#f7fbf7]'}`}>
                            <PenTool className={`mt-0.5 h-4 w-4 shrink-0 ${isSelected ? 'text-[#2f6f44]' : 'text-[#849487]'}`} />
                            <span className="min-w-0 flex-1"><b className="block break-words text-xs font-bold text-[#24372a]">{group.title}</b><small className="mt-1 block whitespace-pre-wrap break-words text-[10px] leading-4 text-[#718174]">{groupSections.map((section, index) => `${index + 1}. ${section.title} (${section.content.length}자)`).join('\n')}</small></span>
                            {isSelected && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#2f6f44]" />}
                          </button>
                        );
                      })}
                    </div>
                  </section>
                </div>
              ) : (
                <div className="rounded-2xl bg-[#f4f7f4] p-4 text-sm text-[#546657]">
                  저장된 자기소개서가 없습니다.
                  <Link to="/cover-letter" className="ml-2 inline-flex items-center gap-1 font-bold text-[#2f6f44] hover:underline">
                    자소서 작성하기 <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              )}
            </div>

          </div>
        </div>

        <button
          type="submit"
          disabled={
            isLoadingInputs ||
            (!jobId && !jobUrl.trim()) ||
            (!resumeId && !selectedCoverLetterGroups.length) ||
            isSubmitting ||
            isCoverLetterReanalyzing
          }
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#2f6f44] px-5 py-3.5 text-sm font-extrabold text-white transition hover:bg-[#245a36] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isSubmitting || isCoverLetterReanalyzing ? (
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

      {(isSubmitting || isCoverLetterReanalyzing) && (
        <div
          role="status"
          aria-live="polite"
          aria-label={isCoverLetterReanalyzing ? '자기소개서 재분석 중' : 'AI 맞춤 코칭 분석 중'}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs print:hidden"
        >
          <div className="w-full max-w-md space-y-5 rounded-3xl border border-[#b5d9be] bg-[#fbfdfb] p-7 text-center shadow-2xl">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#e3f0e5] text-[#2f6f44]">
              <Loader2 className="h-8 w-8 animate-spin" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-base font-black text-[#162419]">
                {isCoverLetterReanalyzing
                  ? '자기소개서를 다시 분석하고 있습니다'
                  : 'AI 맞춤 코칭을 준비하고 있습니다'}
              </h3>
              <p className="text-xs leading-relaxed text-[#546657]">
                {isCoverLetterReanalyzing
                  ? '저장된 자기소개서를 채용 공고와 다시 대조하고 있어요.'
                  : '선택한 이력서·자소서와 채용 공고의 조건을 대조하고 있어요.'}
              </p>
            </div>
            <div className="space-y-2 rounded-2xl border border-[#dfeadf] bg-[#f4f7f4] p-4 text-left text-xs">
              <p className="flex items-center gap-2 font-bold text-[#546657]">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white text-[10px]">1</span>
                {isCoverLetterReanalyzing ? '저장된 자기소개서를 확인하고 있어요' : '선택한 자료를 확인하고 있어요'}
              </p>
              <p className="flex items-center gap-2 font-bold text-[#546657]">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white text-[10px]">2</span>
                {isCoverLetterReanalyzing ? '채용 공고 요건과 다시 비교하고 있어요' : '공고 요건과의 매칭 항목을 분석하고 있어요'}
              </p>
              <p className="flex items-center gap-2 font-bold text-[#546657]">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white text-[10px]">3</span>
                {isCoverLetterReanalyzing ? '새로운 자소서 피드백을 만들고 있어요' : '맞춤 개선 피드백을 생성하고 있어요'}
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
            embedded
          />
        </div>
      )}
      {reportData?.coverLetterAnalysis && (
        <div ref={coverLetterReportRef} className="scroll-mt-44">
          <CoverLetterFeedbackReport
            report={reportData.coverLetterAnalysis}
            job={reportData.job}
            coverLetter={reportData.coverLetter}
            anchors={reportData.coverLetterAnchors}
            onSaveCoverLetter={handleCoverLetterSave}
            onReanalyze={handleCoverLetterReanalyze}
          />
        </div>
      )}
    </div>
  );
}
