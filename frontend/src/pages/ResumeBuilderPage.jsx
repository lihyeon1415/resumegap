import CustomTemplateSheet from '../components/CustomTemplateSheet';
import NoticeDialog from '../components/NoticeDialog';
import { useState, useEffect, useRef, useCallback } from 'react';
import {
  FileText, Save, FolderOpen, Plus, Trash2, Printer, Sparkles,
  CheckCircle2, AlertCircle, User, GraduationCap, Briefcase, Award, X,
  Upload, Wand2, ArrowUpRight, Shield, Laptop, Compass, RefreshCw, Loader2,
  ChevronDown, ChevronUp, Building2, Download,
} from 'lucide-react';
import { useCareer } from '../App';
import { useSearchParams } from 'react-router-dom';
import {
  saveResumeApi,
  fetchResumesApi,
  deleteResumeApi,
  diagnoseResumeApi,
  suggestResumeTitlesApi,
  extractPdfResumeApi,
  toBackendPayload,
} from '../api/resumeApi';
import { printWindowContent } from '../utils/printWindow';
import { apiUrl } from '../api';

const INITIAL_STATE = {
  id: null,
  title: '직무 역량과 성과 중심의 표준 이력서',
  profile: {
    name: '',
    birth: '',
    phone: '',
    email: '',
    address: '',
    targetCompany: '',
    targetRole: '',
    photo: '',
  },
  educations: [{ school: '', major: '', period: '', status: '졸업' }],
  careers: [{ company: '', role: '', period: '', duties: '' }],
  activities: [{ period: '', title: '', content: '', org: '' }],
  certificates: [{ name: '', date: '', number: '', issuer: '' }],
  military: { period: '', branch: '', specialty: '', rank: '', status: '군필' },
  programSkills: [
    { name: '', level: '상' },
    { name: '', level: '중' },
  ],
  summary: '',
};

function calcKoreanAge(birthStr) {
  if (!birthStr) return '';
  const m = birthStr.match(/((?:19|20)\d{2})[-./년]?\s*(\d{1,2})?[-./월]?\s*(\d{1,2})?/);
  if (!m) return '';
  const year = parseInt(m[1], 10);
  const month = parseInt(m[2] || '1', 10);
  const day = parseInt(m[3] || '1', 10);
  const today = new Date();
  let age = today.getFullYear() - year;
  if (today.getMonth() + 1 < month || (today.getMonth() + 1 === month && today.getDate() < day)) {
    age -= 1;
  }
  return age > 0 && age < 100 ? '만 ' + age + '세' : '';
}

function maskResidentNumber(value = '') {
  return String(value).replace(/(\d{6})\s*-?\s*[1-8]\d{6}\b/g, '$1-*******');
}

function calcDurationText(periodStr) {
  if (!periodStr) return '';
  const dates = periodStr.match(/((?:19|20)\d{2})[./-]\s*(\d{1,2})/g);
  if (!dates || dates.length === 0) return '';
  const parseYm = (s) => {
    const parts = s.match(/((?:19|20)\d{2})[./-]\s*(\d{1,2})/);
    return parts ? parseInt(parts[1], 10) * 12 + parseInt(parts[2], 10) : null;
  };
  const start = parseYm(dates[0]);
  let end = dates[1] ? parseYm(dates[1]) : null;
  if (!end && /현재|재직|재학/.test(periodStr)) {
    const now = new Date();
    end = now.getFullYear() * 12 + (now.getMonth() + 1);
  }
  if (!start || !end || end < start) return '';
  const diff = end - start + 1;
  const yrs = Math.floor(diff / 12);
  const mos = diff % 12;
  const parts = [];
  if (yrs > 0) parts.push(yrs + '년');
  if (mos > 0) parts.push(mos + '개월');
  return parts.length ? '(' + parts.join(' ') + ')' : '';
}

export default function ResumeBuilderPage() {
  const { user, showToast = () => {}, setSharedData = () => {} } = useCareer() || {};
  const userId = user?.id || user?.username || user?.name || 'guest';
  const fileInputRef = useRef(null);
  const customTemplateInputRef = useRef(null);
  const photoInputRef = useRef(null);
  const previewColRef = useRef(null);
  const requestedResumeIdRef = useRef('');
  const [searchParams, setSearchParams] = useSearchParams();

  const [form, setForm] = useState(INITIAL_STATE);
  const [savedList, setSavedList] = useState([]);
  const [isLoadOpen, setIsLoadOpen] = useState(false);
  const [dialog, setDialog] = useState(null);
  const [previewFixedStyle, setPreviewFixedStyle] = useState(null);
  const openAlert = (message) => setDialog({ message });

  useEffect(() => {
    const updatePosition = () => {
      const col = previewColRef.current;
      if (!col || window.innerWidth < 1280) {
        setPreviewFixedStyle(null);
        return;
      }
      const header = document.querySelector('.main-navigation-header');
      const topOffset = (header ? header.getBoundingClientRect().bottom : 76) + 12;
      const rect = col.getBoundingClientRect();

      if (rect.top < topOffset) {
        setPreviewFixedStyle({
          position: 'fixed',
          top: `${topOffset}px`,
          left: `${rect.left}px`,
          width: `${rect.width}px`,
          maxHeight: `calc(100vh - ${topOffset + 16}px)`,
          overflowY: 'auto',
          zIndex: 20,
        });
      } else {
        setPreviewFixedStyle(null);
      }
    };

    updatePosition();
    window.addEventListener('scroll', updatePosition, { passive: true });
    window.addEventListener('resize', updatePosition);
    return () => {
      window.removeEventListener('scroll', updatePosition);
      window.removeEventListener('resize', updatePosition);
    };
  }, []);

  const handlePhotoUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('이미지 파일(JPG, PNG 등)만 업로드할 수 있습니다.');
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxW = 300;
        const scale = Math.min(1, maxW / img.width);
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.9);

        setForm((prev) => ({
          ...prev,
          profile: { ...prev.profile, photo: dataUrl },
        }));
        showToast('증명사진이 등록되었습니다.');
      };
      img.src = String(event.target?.result || '');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleRemovePhoto = () => {
    setForm((prev) => ({
      ...prev,
      profile: { ...prev.profile, photo: '' },
    }));
    showToast('증명사진이 삭제되었습니다.');
  };

  const loadSavedList = useCallback(async () => {
    if (!user) {
      setSavedList([]);
      return;
    }
    try {
      setSavedList(await fetchResumesApi(userId));
    } catch {
      setSavedList([]);
    }
  }, [user, userId]);

  useEffect(() => {
    void loadSavedList();
  }, [loadSavedList]);

  const [isSaving, setIsSaving] = useState(false);
  const [isDiagnosing, setIsDiagnosing] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractingFileName, setExtractingFileName] = useState('');
  const [diagnosis, setDiagnosis] = useState(null);
  const [appliedPatches, setAppliedPatches] = useState({});
  const [titleSuggestions, setTitleSuggestions] = useState([]);
  const [recommendedFilename, setRecommendedFilename] = useState('');
  const [openSections, setOpenSections] = useState({
    profile: true,
    educations: false,
    careers: false,
    activities: false,
    certificates: false,
    military: false,
    programSkills: false,
  });

  const toggleSection = (key) => {
    setOpenSections((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };
  const [customTemplateFile, setCustomTemplateFile] = useState(null);
  const [customSchema, setCustomSchema] = useState(null);
  const [onlyofficeSession, setOnlyofficeSession] = useState(null);
  const onlyofficeEditorRef = useRef(null);
  const [isConvertingTemplate, setIsConvertingTemplate] = useState(false);

  const handleCustomTemplateUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const lowerName = file.name.toLowerCase();
    if (lowerName.endsWith('.hwp') || lowerName.endsWith('.hwpx')) {
      showToast('한컴오피스(.hwp, .hwpx) 양식은 지원하지 않습니다. 워드(.docx) 또는 엑셀(.xlsx) 양식을 첨부해 주세요.');
      e.target.value = '';
      return;
    }

    setCustomTemplateFile(file);
    setIsConvertingTemplate(true);
    setExtractingFileName(file.name);
    setIsExtracting(true);
    e.target.value = '';

    try {
      const payload = new FormData();
      payload.append('file', file);
      payload.append('resume_data', JSON.stringify(form));

      const response = await fetch(apiUrl('/resume/onlyoffice/prepare'), {
        method: 'POST',
        body: payload,
      });
      if (!response.ok) throw new Error('양식 분석 실패');

      const data = await response.json();
      setOnlyofficeSession(data);
      showToast("'" + file.name + "' 양식이 적용되었습니다. 우측 에디터에서 직접 수정할 수 있습니다!");
    } catch (err) {
      console.error(err);
      showToast('기업 양식 에디터 연결 중 오류가 발생했습니다.');
      setCustomTemplateFile(null);
      setOnlyofficeSession(null);
    } finally {
      setIsConvertingTemplate(false);
      setIsExtracting(false);
      setExtractingFileName('');
    }
  };

  const handleRemoveCustomTemplate = useCallback(() => {
    setCustomTemplateFile(null);
    setCustomSchema(null);
    showToast('기본 표준 이력서 양식으로 복귀했습니다.');
  }, [showToast]);

  const downloadResolverRef = useRef(null);

  useEffect(() => {
    if (!onlyofficeSession?.config) return;
    if (!window.DocsAPI) {
      showToast('ONLYOFFICE 스크립트가 로드되지 않았습니다.');
      return;
    }

    if (onlyofficeEditorRef.current) {
      try {
        onlyofficeEditorRef.current.destroyEditor();
      } catch {}
      onlyofficeEditorRef.current = null;
    }

    const configWithEvents = {
      ...onlyofficeSession.config,
      events: {
        onDownloadAs: (event) => {
          if (downloadResolverRef.current) {
            const fileUrl = typeof event.data === 'string' ? event.data : event.data?.url;
            downloadResolverRef.current(fileUrl);
            downloadResolverRef.current = null;
          }
        },
      },
    };

    onlyofficeEditorRef.current = new window.DocsAPI.DocEditor(
      'onlyoffice-editor-container',
      configWithEvents
    );

    return () => {
      if (onlyofficeEditorRef.current) {
        try {
          onlyofficeEditorRef.current.destroyEditor();
        } catch {}
        onlyofficeEditorRef.current = null;
      }
    };
  }, [onlyofficeSession, showToast]);

  const handlePrintOrDownload = async () => {
    if (onlyofficeSession?.docKey) {
      const editorExt = onlyofficeSession.fileName.includes('.')
        ? onlyofficeSession.fileName.substring(onlyofficeSession.fileName.lastIndexOf('.')).toLowerCase()
        : '.docx';
      const originalExt = customTemplateFile?.name?.includes('.')
        ? customTemplateFile.name.substring(customTemplateFile.name.lastIndexOf('.')).toLowerCase()
        : editorExt;
      const defaultFileName = `${form.profile.targetCompany || '입사지원서'}_${form.profile.name || '지원자'}${originalExt}`;

      let fileHandle = null;
      if (window.showSaveFilePicker) {
        try {
          fileHandle = await window.showSaveFilePicker({
            suggestedName: defaultFileName,
            types: [
              {
                description: '기업 입사지원서 파일',
                accept: {
                  'application/octet-stream': [editorExt],
                },
              },
            ],
          });
        } catch (pickerErr) {
          if (pickerErr.name === 'AbortError') {
            showToast('파일 저장이 취소되었습니다.');
            return;
          }
        }
      }

      try {
        showToast('편집된 기업 양식 파일을 생성하고 있습니다...');
        const downloadUrl = await new Promise((resolve, reject) => {
          downloadResolverRef.current = resolve;
          onlyofficeEditorRef.current.downloadAs();
          setTimeout(() => reject(new Error('에디터 파일 생성 시간 초과')), 15000);
        });

        const formData = new FormData();
        formData.append('url', downloadUrl);
        formData.append('target_ext', editorExt);
        formData.append('resume_data', JSON.stringify(form));

        const response = await fetch(apiUrl('/resume/onlyoffice/proxy-download'), {
          method: 'POST',
          body: formData,
        });

        if (!response.ok) {
          const errObj = await response.json().catch(() => ({}));
          throw new Error(errObj.detail || '편집된 파일 내려받기 실패');
        }
        const blob = await response.blob();

        if (fileHandle) {
          const writable = await fileHandle.createWritable();
          await writable.write(blob);
          await writable.close();
          showToast(`선택한 폴더에 기업 양식(${editorExt}) 파일이 저장되었습니다!`);
        } else {
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = defaultFileName;
          link.click();
          URL.revokeObjectURL(url);
          showToast(`기업 양식(${editorExt}) 파일이 저장되었습니다!`);
        }
      } catch (err) {
        console.error(err);
        showToast(err instanceof Error ? err.message : '기업 양식 파일 저장 중 오류가 발생했습니다.');
      }
    } else {
      const previewEl = document.getElementById('resume-a4-sheet');
      if (previewEl) printWindowContent(previewEl.innerHTML, '이력서 인쇄');
    }
  };

  const handleDownloadLocal = async () => {
    if (onlyofficeSession?.docKey) {
      await handlePrintOrDownload();
      return;
    }

    const previewEl = document.getElementById('resume-a4-sheet');
    if (!previewEl) {
      openAlert('저장할 이력서 미리보기 내용을 찾을 수 없습니다.');
      return;
    }

    const docTitle =
      (form.title || '').trim() ||
      `${form.profile.targetCompany ? `${form.profile.targetCompany}_` : ''}${form.profile.name || '이력서'}`;
    const safeFileName = `${docTitle.replace(/[\\/:*?"<>|]/g, '_')}.doc`;

    const htmlDocument = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office"
            xmlns:w="urn:schemas-microsoft-com:office:word"
            xmlns="http://w3.org">
      <head>
        <meta charset="utf-8" />
        <title>${docTitle}</title>
        <style>
          @page { size: A4 portrait; margin: 12mm; }
          body { font-family: 'Malgun Gothic', '맑은 고딕', sans-serif; color: #162419; }
          table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
          th, td { border: 1px solid #44403c; padding: 5px 8px; font-size: 11px; }
        </style>
      </head>
      <body>
        ${previewEl.innerHTML}
      </body>
      </html>
    `;

    const blob = new Blob([`\uFEFF${htmlDocument}`], {
      type: 'application/msword;charset=utf-8;',
    });

    if (typeof window !== 'undefined' && 'showSaveFilePicker' in window) {
      try {
        const fileHandle = await window.showSaveFilePicker({
          suggestedName: safeFileName,
          types: [
            {
              description: 'Word 문서 (.doc)',
              accept: {
                'application/msword': ['.doc'],
              },
            },
          ],
        });
        const writable = await fileHandle.createWritable();
        await writable.write(blob);
        await writable.close();
        showToast('지정한 폴더에 이력서 파일(.doc)을 저장했습니다!');
        return;
      } catch (err) {
        if (err?.name === 'AbortError') {
          showToast('파일 저장이 취소되었습니다.');
          return;
        }
      }
    }

    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = safeFileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('이력서 파일(.doc)을 저장했습니다!');
  };

  const handleSave = async () => {
    if (!user) {
      openAlert('회원 전용 기능입니다. 로그인 후 이용해 주세요.');
      showToast('로그인 후 이력서를 저장할 수 있습니다.');
      return;
    }
    if (!form.profile.name.trim()) {
      openAlert('이력서에 성명을 입력해 주세요.');
      showToast('이력서에 성명을 입력해 주세요.');
      return;
    }

    const normalizeStr = (s) => String(s || '').replace(/\s+/g, ' ').trim();
    const currentPayload = toBackendPayload(form);

    const isDuplicate = savedList.some((savedItem) => {
      const savedPayload = toBackendPayload(savedItem);
      return (
        normalizeStr(savedPayload.headline) === normalizeStr(currentPayload.headline) &&
        normalizeStr(savedPayload.content) === normalizeStr(currentPayload.content)
      );
    });

    if (isDuplicate) {
      openAlert('이미 동일한 내용의 이력서가 저장되어 있습니다. 제목이나 내용을 수정한 후 저장해 주세요.');
      return;
    }

    setIsSaving(true);
    try {
      const saved = await saveResumeApi(userId, { ...form, id: null });
      setForm((prev) => ({ ...prev, id: saved.id }));
      setSharedData((prev) => ({
        ...prev,
        candidateName: form.profile.name,
        targetPosition: form.profile.targetRole,
        projectDesc: form.careers.map((c) => c.company + ' (' + c.role + '): ' + c.duties).join('\n'),
      }));
      await loadSavedList();
      openAlert('저장되었습니다.');
    } catch (error) {
      openAlert(error?.message || '이력서 저장 중 오류가 발생했습니다.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleOpenSavedModal = async () => {
    if (!user) {
      openAlert('회원 전용 기능입니다. 로그인 후 이용해 주세요.');
      showToast('로그인 후 내 이력서를 불러올 수 있습니다.');
      return;
    }
    await loadSavedList();
    setIsLoadOpen(true);
  };

  const handleSelectSaved = useCallback((item) => {
    handleRemoveCustomTemplate();
    setForm({
      ...INITIAL_STATE,
      ...item,
      profile: { ...INITIAL_STATE.profile, ...(item.profile || {}) },
      educations: item.educations?.length ? item.educations : INITIAL_STATE.educations,
      careers: item.careers?.length ? item.careers : INITIAL_STATE.careers,
      activities: item.activities?.length ? item.activities : INITIAL_STATE.activities,
      certificates: item.certificates?.length
        ? item.certificates.map((c) => ({ number: '', ...c }))
        : INITIAL_STATE.certificates,
      military: item.military || INITIAL_STATE.military,
      programSkills: item.programSkills?.length ? item.programSkills : INITIAL_STATE.programSkills,
    });
    setIsLoadOpen(false);
    showToast("'" + item.title + "' 이력서를 불러왔습니다.");
  }, [handleRemoveCustomTemplate, showToast]);

  useEffect(() => {
    const requestedResumeId = searchParams.get('resumeId');
    if (!requestedResumeId || !user || requestedResumeIdRef.current === requestedResumeId) return;
    requestedResumeIdRef.current = requestedResumeId;
    void (async () => {
      try {
        const list = await fetchResumesApi(userId);
        setSavedList(list);
        const found = list.find((item) => item.id === requestedResumeId);
        if (found) {
          handleSelectSaved(found);
        } else {
          showToast('연결된 이력서를 찾을 수 없습니다.');
        }
      } catch {
        showToast('저장된 이력서를 불러오지 못했습니다.');
      }
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('resumeId');
      setSearchParams(nextParams, { replace: true });
    })();
  }, [handleSelectSaved, searchParams, setSearchParams, showToast, user, userId]);

  const handleDeleteSaved = (e, id) => {
    e.stopPropagation();
    setDialog({
      message: '저장된 이력서를 삭제하시겠습니까?',
      onConfirm: async () => {
        try {
          await deleteResumeApi(userId, id);
          if (form.id === id) setForm((prev) => ({ ...prev, id: null }));
          await loadSavedList();
          openAlert('삭제되었습니다.');
        } catch (error) {
          openAlert(error?.message || '이력서 삭제 중 오류가 발생했습니다.');
        }
      },
    });
  };

  const handleSuggestTitle = async () => {
    try {
      const res = await suggestResumeTitlesApi(form);
      setTitleSuggestions(res.suggestions || []);
      setRecommendedFilename(res.recommended_filename || '');
      showToast('직무 기술·성과 기반 타이틀과 권장 PDF 파일명을 생성했습니다.');
    } catch {
      showToast('제목 추천 중 오류가 발생했습니다.');
    }
  };

  const hasText = (values) => values.some((v) => String(v || '').trim());
  const hasResumeContent = Boolean(
    hasText(Object.values(form.profile || {})) ||
    (form.educations || []).some((e) => hasText([e.school, e.major, e.period])) ||
    (form.careers || []).some((c) => hasText([c.company, c.role, c.period, c.duties])) ||
    (form.activities || []).some((a) => hasText([a.period, a.title, a.content, a.org])) ||
    (form.certificates || []).some((c) => hasText([c.name, c.date, c.number, c.issuer])) ||
    hasText([form.military?.period, form.military?.branch, form.military?.specialty, form.military?.rank]) ||
    (form.programSkills || []).some((p) => hasText([p.name])) ||
    String(form.summary || '').trim(),
  );

  const handleDiagnose = async () => {
    if (!hasResumeContent || isDiagnosing) return;
    setIsDiagnosing(true);
    setAppliedPatches({});
    try {
      const res = await diagnoseResumeApi(form);
      setDiagnosis(res);
      showToast('AI 이력서 정밀 진단이 완료되었습니다.');
    } catch {
      showToast('백엔드 진단 연결을 확인해 주세요.');
    } finally {
      setIsDiagnosing(false);
    }
  };

  const handleApplyImprovement = (imp, idx) => {
    const fixTypo = (str) =>
      (str || '')
        .replace(/고등학(?!교)/g, '고등학교')
        .replace(/산업기(?!사)/g, '산업기사');

    const normalizeDateStr = (str) => {
      const normalizeYearMonth = (year, month) => {
        const numericYear = Number(year);
        const numericMonth = Number(month);
        if (numericMonth < 1 || numericMonth > 12) return null;
        const fullYear = year.length === 2 ? `${numericYear > 30 ? '19' : '20'}${year}` : year;
        return `${fullYear}.${String(numericMonth).padStart(2, '0')}`;
      };
      return String(str || '')
        .replace(/(?<!\d)(\d{2,4})\s*년\s*(\d{1,2})\s*월(?:\s*\d{1,2}\s*일)?/g, (match, year, month) => normalizeYearMonth(year, month) || match)
        .replace(/(?<!\d)(\d{2,4})\s*[./-]\s*(\d{1,2})(?:\s*[./-]\s*\d{1,2})?(?!\d)/g, (match, year, month) => normalizeYearMonth(year, month) || match);
    };

    setForm((prev) => {
      switch (imp.actionType) {
        case 'remove_rrn':
        case 'mask_rrn':
          return {
            ...prev,
            profile: {
              ...prev.profile,
              birth: maskResidentNumber(prev.profile.birth),
            },
          };
        case 'fix_typos':
          return {
            ...prev,
            educations: prev.educations.map((e) => ({ ...e, school: fixTypo(e.school), major: fixTypo(e.major) })),
            certificates: prev.certificates.map((c) => ({ ...c, name: fixTypo(c.name) })),
          };
        case 'normalize_dates':
          return {
            ...prev,
            educations: prev.educations.map((e) => ({ ...e, period: normalizeDateStr(e.period) })),
            careers: prev.careers.map((c) => ({ ...c, period: normalizeDateStr(c.period) })),
            activities: prev.activities.map((item) => ({ ...item, period: normalizeDateStr(item.period) })),
            military: { ...prev.military, period: normalizeDateStr(prev.military.period) },
            certificates: prev.certificates.map((c) => ({ ...c, date: normalizeDateStr(c.date) })),
          };
        case 'reorder_education': {
          setOpenSections((s) => ({ ...s, educations: true }));
          const eduKey = (p) => {
            const m = (p || '').match(/(\d{4}|\d{2})[.\-/년]\s*(\d{1,2})?/);
            if (!m) return 0;
            let y = Number(m[1]);
            if (y < 100) y += 2000;
            return y * 100 + (m[2] ? Number(m[2]) : 1);
          };
          return {
            ...prev,
            educations: [...prev.educations].sort((a, b) => eduKey(b.period) - eduKey(a.period)),
          };
        }
        case 'reorder_career': {
          setOpenSections((s) => ({ ...s, careers: true }));
          const careerKey = (p) => {
            const m = (p || '').match(/(\d{4}|\d{2})[.\-/년]\s*(\d{1,2})?/);
            if (!m) return 0;
            let y = Number(m[1]);
            if (y < 100) y += 2000;
            return y * 100 + (m[2] ? Number(m[2]) : 1);
          };
          return {
            ...prev,
            careers: [...prev.careers].sort((a, b) => careerKey(b.period) - careerKey(a.period)),
          };
        }
        case 'fill_cert_info':
          setOpenSections((s) => ({ ...s, certificates: true }));
          return {
            ...prev,
            certificates: prev.certificates.map((c) => ({
              ...c,
              date: c.date || 'YYYY.MM',
              issuer: c.issuer || '발행기관명',
            })),
          };
        case 'fill_skill_level':
          setOpenSections((s) => ({ ...s, programSkills: true }));
          return {
            ...prev,
            programSkills: prev.programSkills.map((p) => ({ ...p, level: p.level || '중' })),
          };
        case 'fill_profile':
          return {
            ...prev,
            profile: {
              ...prev.profile,
              targetRole: prev.profile.targetRole || imp.patchText || '직무 분야 입력',
              birth: prev.profile.birth || '1997.01.01',
              phone: prev.profile.phone || '010-0000-0000',
              email: prev.profile.email || 'user@example.com',
              address: prev.profile.address || '거주지 시/구 입력',
            },
          };
        case 'quantify_career':
        case 'add_action_verb':
          setOpenSections((s) => ({ ...s, careers: true }));
          return {
            ...prev,
            careers: prev.careers.map((c, cIdx) =>
              cIdx === 0
                ? { ...c, duties: (c.duties ? c.duties + ' ' : '') + (imp.patchText || '') }
                : c
            ),
          };
        default:
          return prev;
      }
    });

    setAppliedPatches((prev) => ({ ...prev, [idx]: true }));
    showToast('AI 교정 제안이 이력서에 즉시 반영되었습니다.');
  };

  const handleFileExtract = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setExtractingFileName(file.name);
    setIsExtracting(true);
    try {
      const res = await extractPdfResumeApi(file);
      const ext = res?.extracted || res?.data || res || {};
      const extProfile = ext.profile || {};

      const nextProfile = {
        name: extProfile.name || ext.name || '',
        birth: extProfile.birth || ext.birth || '',
        phone: extProfile.phone || ext.phone || '',
        email: extProfile.email || ext.email || '',
        address: extProfile.address || ext.address || '',
        targetCompany:
          extProfile.targetCompany ||
          extProfile.target_company ||
          ext.target_company ||
          ext.targetCompany ||
          '',
        targetRole:
          extProfile.targetRole ||
          extProfile.target_role ||
          ext.target_role ||
          ext.targetRole ||
          '',
        photo: extProfile.photo || ext.photo || '',
      };

      const nextEducations =
        Array.isArray(ext.educations) && ext.educations.length > 0 ? ext.educations : null;
      const nextCareers =
        Array.isArray(ext.careers) && ext.careers.length > 0 ? ext.careers : null;
      const nextActivities =
        Array.isArray(ext.activities) && ext.activities.length > 0 ? ext.activities : null;
      const nextCertificates =
        Array.isArray(ext.certificates) && ext.certificates.length > 0
          ? ext.certificates.map((c) => ({ number: '', ...c }))
          : null;
      const rawSkills = ext.programSkills || ext.program_skills;
      const nextSkills =
        Array.isArray(rawSkills) && rawSkills.length > 0
          ? rawSkills
          : Array.isArray(ext.skills) && ext.skills.length > 0
            ? ext.skills.map((s) => (typeof s === 'string' ? { name: s, level: '중' } : s))
            : null;

      setForm((prev) => ({
        ...prev,
        title: ext.title || prev.title,
        profile: {
          ...prev.profile,
          ...Object.fromEntries(
            Object.entries(nextProfile).filter(([, v]) => String(v || '').trim() !== '')
          ),
        },
        educations: nextEducations || prev.educations,
        careers: nextCareers || prev.careers,
        activities: nextActivities || prev.activities,
        certificates: nextCertificates || prev.certificates,
        military: ext.military || prev.military,
        programSkills: nextSkills || prev.programSkills,
        summary: ext.summary || prev.summary,
      }));

      setOpenSections((prev) => ({
        ...prev,
        profile: true,
        educations: Boolean(nextEducations) || prev.educations,
        careers: Boolean(nextCareers) || prev.careers,
        activities: Boolean(nextActivities) || prev.activities,
        certificates: Boolean(nextCertificates) || prev.certificates,
        programSkills: Boolean(nextSkills) || Boolean(ext.summary) || prev.programSkills,
      }));

      showToast("'" + file.name + "' 문서에서 이력서 항목을 추출했습니다.");
    } catch (err) {
      console.error('이력서 추출 오류:', err);
      showToast('파일 분석 중 오류가 발생했습니다.');
    } finally {
      setIsExtracting(false);
      setExtractingFileName('');
      e.target.value = '';
    }
  };

  const handleRegenerateSummary = () => {
    const skills = form.programSkills.filter((p) => p.name.trim()).map((p) => `${p.name}(${p.level})`).join(', ');
    const role = form.profile.targetRole || '지원 직무';
    const topCareer = form.careers.find((c) => c.company || c.duties);
    const careerSnippet = topCareer ? `${topCareer.company} ${topCareer.role} 경험을 바탕으로 ` : '';
    const nextSummary = `${careerSnippet}${role} 분야에서 ${skills ? `${skills} 활용 역량과 ` : ''}데이터 기반 문제 해결 능력으로 공정·업무 효율을 개선하는 실무형 인재입니다.`;
    setForm((prev) => ({ ...prev, summary: nextSummary }));
    showToast('보유 프로그램과 경력을 반영해 핵심 요약을 재생성했습니다.');
  };

  const addArrayItem = (field, template) => {
    setOpenSections((prev) => ({ ...prev, [field]: true }));
    setForm((prev) => ({ ...prev, [field]: [...prev[field], template] }));
  };

  const updateArrayItem = (field, idx, key, value) => {
    setForm((prev) => ({
      ...prev,
      [field]: prev[field].map((item, i) => (i === idx ? { ...item, [key]: value } : item)),
    }));
  };

  const removeArrayItem = (field, idx) => {
    setForm((prev) => ({
      ...prev,
      [field]: prev[field].length > 1 ? prev[field].filter((_, i) => i !== idx) : prev[field],
    }));
  };

  const computedAge = calcKoreanAge(form.profile.birth);
  return (
    <div className="space-y-6 pb-16 print:pb-0 print:space-y-0">
      <style>{
        '@media print {' +
        '  @page { size: A4 portrait; margin: 8mm 10mm; }' +
        '  body { background: #ffffff !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }' +
        '  header, nav, footer { display: none !important; }' +
        '  #resume-a4-sheet { width: 100% !important; max-width: 100% !important; padding: 0 !important; margin: 0 !important; border: none !important; box-shadow: none !important; font-size: 10.5px !important; line-height: 1.3 !important; }' +
        '  #resume-a4-sheet h1 { font-size: 18px !important; margin-bottom: 2px !important; }' +
        '  #resume-a4-sheet h2 { font-size: 11px !important; margin-bottom: 2px !important; }' +
        '  #resume-a4-sheet table th, #resume-a4-sheet table td { padding: 3px 5px !important; font-size: 10px !important; }' +
        '}'
      }</style>

      {isExtracting && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4 print:hidden h-screen w-screen">
          <div className="bg-[#fbfdfb] w-full max-w-sm rounded-3xl border border-[#b5d9be] p-7 text-center shadow-2xl space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-[#e3f0e5] text-[#2f6f44] flex items-center justify-center mx-auto">
              <Loader2 className="w-8 h-8 animate-spin" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-base font-black text-[#162419]">이력서를 분석하고 있습니다</h3>
              <p className="text-xs text-[#546657] leading-relaxed">
                {extractingFileName ? "'" + extractingFileName + "' 문서에서 " : '첨부된 문서에서 '}
                인적사항·학력·경력·자격증을 추출 중입니다.
              </p>
            </div>
            <div className="w-full bg-[#e3f0e5] h-1.5 rounded-full overflow-hidden relative">
              <div className="template-loading-bar-fill" />
            </div>
          </div>
        </div>
      )}

      <input ref={fileInputRef} type="file" accept=".pdf,.hwp,.hwpx,.xlsx,.xls,.docx" onChange={handleFileExtract} className="hidden" />
      <input ref={customTemplateInputRef} type="file" accept="*/*" onChange={handleCustomTemplateUpload} className="hidden" />

      {/* 상단 제목 및 버튼 영역 (내 컴퓨터에 저장 바로 아래 가로 구분선 적용) */}
      <div className="space-y-4 print:hidden">
        <div className="space-y-2.5 border-b border-[#d7e2d8] pb-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-2xl font-black text-[#162419]">이력서 작성</h1>

            <button
              type="button"
              onClick={() => {
                const previewEl = document.getElementById('resume-a4-sheet');
                if (previewEl) printWindowContent(previewEl.innerHTML, '이력서 인쇄');
              }}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-[#2f6f44] hover:bg-[#245735] text-white rounded-xl text-xs font-extrabold shadow-xs transition cursor-pointer shrink-0"
            >
              <Printer className="w-4 h-4" />
              <span>인쇄하기</span>
            </button>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <p className="text-xs text-[#546657]">
              기존 이력서를 첨부하거나 항목을 입력하고, AI 교정 진단 및 A4 1페이지 출력을 진행하세요.
            </p>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="inline-flex items-center bg-white border border-[#b5d9be] rounded-xl p-1 2xl:fixed 2xl:top-40 2xl:right-2 min-[1650px]:right-auto min-[1650px]:left-[calc(50%+39.5rem)] 2xl:z-30 2xl:w-48 2xl:flex-col 2xl:items-stretch 2xl:gap-1.5 2xl:bg-[#fbfdfb] 2xl:border-[#d7e2d8] 2xl:p-2.5 2xl:rounded-2xl 2xl:shadow-xs">
                <div className="hidden 2xl:flex items-center justify-between gap-2 px-1.5 py-1 text-xs">
                  <span className="inline-flex items-center gap-1.5 min-w-0 font-extrabold text-[#162419]">
                    <User className="w-3.5 h-3.5 text-[#2f6f44] shrink-0" />
                    <span className="truncate">{user ? `${user.name}님` : '회원 전용'}</span>
                  </span>
                  <span className="text-[11px] font-bold text-[#2f6f44] shrink-0">
                    {user ? '연동' : '비로그인'}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={handleOpenSavedModal}
                  className="inline-flex items-center justify-start gap-2 px-3 py-1.5 2xl:py-2.5 bg-transparent 2xl:bg-white hover:bg-[#e3f0e5] text-[#162419] 2xl:border 2xl:border-[#d7e2d8] rounded-lg 2xl:rounded-xl text-xs font-extrabold transition cursor-pointer"
                >
                  <FolderOpen className="w-4 h-4 text-[#2f6f44] shrink-0" />
                  <span>내 이력서 보관함 {user ? `(${savedList.length})` : ''}</span>
                </button>

                <span className="w-px h-4 bg-[#d7e2d8] mx-0.5 2xl:hidden" aria-hidden="true" />

                <button
                  type="button"
                  onClick={handleSave}
                  disabled={isSaving}
                  className="inline-flex items-center justify-start gap-2 px-3 py-1.5 2xl:py-2.5 bg-[#f2f8f3] hover:bg-[#e3f0e5] text-[#2f6f44] 2xl:border 2xl:border-[#b5d9be] rounded-lg 2xl:rounded-xl text-xs font-extrabold transition disabled:opacity-60 cursor-pointer"
                >
                  <Save className="w-4 h-4 shrink-0" />
                  <span>{isSaving ? '저장 중…' : '현재 이력서 보관하기'}</span>
                </button>
              </div>

              <button
                type="button"
                onClick={handleDownloadLocal}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-white hover:bg-[#e3f0e5] text-[#162419] border border-[#b5d9be] rounded-xl text-xs font-extrabold transition cursor-pointer"
              >
                <Download className="w-4 h-4 text-[#2f6f44]" />
                <span>내 컴퓨터에 저장</span>
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
          <div className="lg:col-span-6 bg-[#e3f0e5] rounded-2xl border-2 border-dashed border-[#2f6f44] p-4 flex flex-col justify-between gap-2.5">
            <div>
              <p className="text-xs font-black text-[#162419]">이력서 및 기업 양식 첨부</p>
              <p className="text-[11px] text-[#2f6f44] mt-0.5">.xlsx, .docx을 지원합니다. (.hwp 미지원) </p>
            </div>
            <div className="resume-upload-actions flex items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isExtracting}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-white hover:bg-[#f2f8f3] text-[#2f6f44] border border-[#b5d9be] rounded-xl text-xs font-extrabold transition cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-[#2f6f44]" />
                <span>{isExtracting ? '분석 중...' : '이력서 첨부'}</span>
              </button>
              <button
                type="button"
                onClick={() => customTemplateInputRef.current?.click()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-[#2f6f44] hover:bg-[#245735] text-white rounded-xl text-xs font-extrabold transition cursor-pointer"
              >
                <Building2 className="w-3.5 h-3.5" />
                <span>기업 이력서 양식 첨부</span>
              </button>
            </div>

            {customTemplateFile && (
              <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-white rounded-lg border border-[#b5d9be] text-[11px]">
                <span className="font-bold text-[#2f6f44] truncate">
                  적용 양식: {customTemplateFile.name}
                </span>
                <button
                  type="button"
                  onClick={handleRemoveCustomTemplate}
                  className="text-rose-500 hover:underline font-extrabold shrink-0 cursor-pointer"
                >
                  해제 ✕
                </button>
              </div>
            )}
          </div>

          <div className="lg:col-span-6 bg-[#162419] text-white rounded-2xl border border-[#2f6f44] ring-2 ring-[#2f6f44]/20 shadow-md p-4 flex flex-col justify-between gap-2.5">
            <div>
              <p className="text-xs font-black text-white flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[#f7d21e]" />
                <span>AI 문장 · 표기 교정</span>
              </p>
              <p className="text-[11px] text-stone-300 mt-0.5">이력서 내용의 보완점을 점검합니다.</p>
            </div>
            <button
              type="button"
              onClick={handleDiagnose}
              disabled={isDiagnosing || !hasResumeContent}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 bg-[#2f6f44] hover:bg-[#3a8553] disabled:opacity-50 text-white rounded-xl text-xs font-extrabold shadow-xs transition cursor-pointer disabled:cursor-not-allowed"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#f7d21e]" />
              <span>{isDiagnosing ? '진단 중...' : '이력서 작성 후 AI 교정 진단 실행'}</span>
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start print:block">
        <div className="xl:col-span-6 space-y-3.5 print:hidden">
          <div className="bg-[#fbfdfb] rounded-3xl border border-[#d7e2d8] px-6 py-4 flex flex-col justify-between gap-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black text-[#162419] flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-[#2f6f44]" /> 이력서 제목
              </span>
              <button
                type="button"
                onClick={handleSuggestTitle}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#e3f0e5] hover:bg-[#2f6f44] text-[#2f6f44] hover:text-white rounded-lg text-[11px] font-extrabold transition cursor-pointer"
              >
                <Wand2 className="w-3 h-3" />
                <span>AI 타이틀 추천</span>
              </button>
            </div>
            <input
              type="text"
              value={form.title}
              onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
              placeholder="직무 기술 2개 + 정량적 성과가 담긴 이력서 타이틀"
              className="w-full px-3 py-2 text-xs font-bold text-[#162419] bg-[#f2f6f2] rounded-xl"
            />
          </div>

          {titleSuggestions.length > 0 && (
            <div className="bg-[#fbfdfb] rounded-3xl border border-[#b5d9be] px-6 py-4 space-y-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-extrabold text-[#2f6f44]">추천 타이틀 클릭 적용:</span>
                {titleSuggestions.map((sug, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => {
                      setForm((p) => ({ ...p, title: sug }));
                      setTitleSuggestions([]);
                      setRecommendedFilename('');
                      showToast('이력서 타이틀에 반영했습니다.');
                    }}
                    className="px-3 py-1 bg-[#e3f0e5] hover:bg-[#2f6f44] text-[#162419] hover:text-white rounded-full font-bold transition cursor-pointer"
                  >
                    {sug}
                  </button>
                ))}
              </div>
              {recommendedFilename && (
                <p className="text-[11px] text-[#546657]">
                  <strong className="text-[#2f6f44]">권장 PDF 제출 파일명:</strong>{' '}
                  <code className="bg-[#f2f6f2] px-2 py-0.5 rounded font-bold text-[#162419]">{recommendedFilename}</code>
                </p>
              )}
            </div>
          )}

          {/* 1. 기본 인적사항 (증명사진 업로드 포함) */}
          <section className="bg-[#fbfdfb] rounded-3xl border border-[#d7e2d8] overflow-hidden">
            <button
              type="button"
              onClick={() => toggleSection('profile')}
              className="w-full px-6 py-4 flex items-center justify-between text-left hover:bg-[#f2f6f2]/60 transition cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <User className="w-4 h-4 text-[#2f6f44]" />
                <h2 className="text-sm font-black text-[#162419]">1. 기본 인적사항</h2>
                {form.profile.name && (
                  <span className="px-2 py-0.5 rounded-full bg-[#e3f0e5] text-[#2f6f44] text-[11px] font-bold">
                    {form.profile.name}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 text-[#546657]">
                <span className="hidden sm:inline text-[11px] font-bold">사진 · 생년월일 · 연락처</span>
                {openSections.profile ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </div>
            </button>

            {openSections.profile && (
              <div className="px-6 pb-6 pt-3 border-t border-[#e3f0e5] space-y-3 text-xs">
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />

                <div className="flex items-stretch gap-3.5">
                  <div className="relative w-24 shrink-0">
                    <button
                      type="button"
                      onClick={() => photoInputRef.current?.click()}
                      className="w-full h-full min-h-[124px] rounded-xl bg-[#f2f6f2] hover:bg-[#e3f0e5] border border-dashed border-[#b5d9be] overflow-hidden flex items-center justify-center transition cursor-pointer"
                    >
                      {form.profile.photo ? (
                        <img
                          src={form.profile.photo}
                          alt="증명사진"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span className="text-xs font-extrabold text-[#2f6f44]">사진 첨부</span>
                      )}
                    </button>

                    {form.profile.photo && (
                      <button
                        type="button"
                        onClick={handleRemovePhoto}
                        title="사진 삭제"
                        className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-rose-500 hover:bg-rose-600 text-white flex items-center justify-center shadow-xs transition cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>

                  <div className="flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="min-w-0">
                      <label className="block font-bold text-[#546657] mb-1">성명 *</label>
                      <input
                        value={form.profile.name}
                        onChange={(e) => setForm((p) => ({ ...p, profile: { ...p.profile, name: e.target.value } }))}
                        placeholder="홍길동"
                        className="w-full min-w-0 p-2.5"
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="block font-bold text-[#546657] mb-1">
                        생년월일 {computedAge && <span className="text-[#2f6f44]">({computedAge})</span>}
                      </label>
                      <input
                        value={form.profile.birth}
                        onChange={(e) => setForm((p) => ({ ...p, profile: { ...p.profile, birth: maskResidentNumber(e.target.value) } }))}
                        placeholder="1997.07.14"
                        className="w-full min-w-0 p-2.5"
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="block font-bold text-[#546657] mb-1">연락처</label>
                      <input
                        value={form.profile.phone}
                        onChange={(e) => setForm((p) => ({ ...p, profile: { ...p.profile, phone: e.target.value } }))}
                        placeholder="010-1234-5678"
                        className="w-full min-w-0 p-2.5"
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="block font-bold text-[#546657] mb-1">이메일</label>
                      <input
                        value={form.profile.email}
                        onChange={(e) => setForm((p) => ({ ...p, profile: { ...p.profile, email: e.target.value } }))}
                        placeholder="example@email.com"
                        className="w-full min-w-0 p-2.5"
                      />
                    </div>
                  </div>
                </div>

                <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="min-w-0">
                    <label className="block font-bold text-[#546657] mb-1">지원 업체명</label>
                    <input
                      value={form.profile.targetCompany || ''}
                      onChange={(e) => setForm((p) => ({ ...p, profile: { ...p.profile, targetCompany: e.target.value } }))}
                      placeholder="예: 삼성전자 / (주)굿바이브"
                      className="w-full min-w-0 p-2.5"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="block font-bold text-[#546657] mb-1">지원 직무 / 분야</label>
                    <input
                      value={form.profile.targetRole}
                      onChange={(e) => setForm((p) => ({ ...p, profile: { ...p.profile, targetRole: e.target.value } }))}
                      placeholder="예: 서비스 기획 / 기구설계"
                      className="w-full min-w-0 p-2.5"
                    />
                  </div>
                  <div className="sm:col-span-2 min-w-0">
                    <label className="block font-bold text-[#546657] mb-1">거주지 주소</label>
                    <input
                      value={form.profile.address}
                      onChange={(e) => setForm((p) => ({ ...p, profile: { ...p.profile, address: e.target.value } }))}
                      placeholder="경기도 수원시 팔달구"
                      className="w-full min-w-0 p-2.5"
                    />
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* 2. 학력사항 */}
          <section className="bg-[#fbfdfb] rounded-3xl border border-[#d7e2d8] overflow-hidden">
            <div
              onClick={() => toggleSection('educations')}
              className="px-6 py-4 flex items-center justify-between hover:bg-[#f2f6f2]/60 transition cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <GraduationCap className="w-4 h-4 text-[#2f6f44]" />
                <h2 className="text-sm font-black text-[#162419]">2. 학력사항</h2>
                <span className="px-2 py-0.5 rounded-full bg-[#e3f0e5] text-[#2f6f44] text-[11px] font-bold">
                  {form.educations.filter((e) => e.school).length}건
                </span>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    addArrayItem('educations', { school: '', major: '', period: '', status: '졸업' });
                  }}
                  className="inline-flex items-center gap-1 text-xs font-extrabold text-[#2f6f44] hover:underline cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> 학력 추가
                </button>
                {openSections.educations ? <ChevronUp className="w-4 h-4 text-[#546657]" /> : <ChevronDown className="w-4 h-4 text-[#546657]" />}
              </div>
            </div>

            {openSections.educations && (
              <div className="px-6 pb-6 pt-3 border-t border-[#e3f0e5] space-y-3">
                <p className="text-[11px] text-[#546657]">최종 학력(최근순)부터 고교 졸업 이상까지 YYYY.MM 형식으로 기재</p>
                {form.educations.map((edu, idx) => (
                  <div key={idx} className="p-3.5 bg-[#f2f6f2] rounded-2xl border border-[#d7e2d8] space-y-2.5 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input value={edu.school} onChange={(e) => updateArrayItem('educations', idx, 'school', e.target.value)} placeholder="학교명 (정식 명칭, 예: 한국대학교)" className="w-full min-w-0 p-2.5 bg-white" />
                      <input value={edu.major} onChange={(e) => updateArrayItem('educations', idx, 'major', e.target.value)} placeholder="전공 (예: 기계제어공학과)" className="w-full min-w-0 p-2.5 bg-white" />
                      <input value={edu.period} onChange={(e) => updateArrayItem('educations', idx, 'period', e.target.value)} placeholder="재학기간 (예: 2020.03 ~ 2022.02)" className="w-full min-w-0 p-2.5 bg-white" />
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="relative flex-1 min-w-0">
                          <select
                            value={edu.status}
                            onChange={(e) => updateArrayItem('educations', idx, 'status', e.target.value)}
                            className="w-full min-w-0 p-2.5 pr-9 bg-white appearance-none cursor-pointer"
                          >
                            <option value="졸업">졸업</option>
                            <option value="졸업예정">졸업예정</option>
                            <option value="재학">재학</option>
                            <option value="수료">수료</option>
                          </select>
                          <ChevronDown className="w-4 h-4 text-[#546657] pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2" />
                        </div>
                        <button type="button" onClick={() => removeArrayItem('educations', idx)} className="p-2 text-rose-500 hover:bg-rose-50 rounded-xl shrink-0 cursor-pointer" title="삭제">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 3. 경력사항 */}
          <section className="bg-[#fbfdfb] rounded-3xl border border-[#d7e2d8] overflow-hidden">
            <div
              onClick={() => toggleSection('careers')}
              className="px-6 py-4 flex items-center justify-between hover:bg-[#f2f6f2]/60 transition cursor-pointer select-none"
            >
              <div className="flex items-center gap-2">
                <Briefcase className="w-4 h-4 text-[#2f6f44]" />
                <h2 className="text-sm font-black text-[#162419]">3. 경력사항</h2>
                <span className="px-2 py-0.5 rounded-full bg-[#e3f0e5] text-[#2f6f44] text-[11px] font-bold">
                  {form.careers.filter((c) => c.company).length}건
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    addArrayItem('careers', { company: '', role: '', period: '', duties: '' });
                  }}
                  className="inline-flex items-center gap-1 text-xs font-extrabold text-[#2f6f44] hover:underline cursor-pointer px-2 py-1"
                >
                  <Plus className="w-3.5 h-3.5" /> 경력 추가
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleSection('careers');
                  }}
                  className="p-1.5 rounded-lg hover:bg-[#e3f0e5] text-[#546657] cursor-pointer"
                  aria-label="펼치기/접기"
                >
                  {openSections.careers ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {openSections.careers && (
              <div className="px-6 pb-6 pt-3 border-t border-[#e3f0e5] space-y-3">
                <p className="text-[11px] text-[#546657]">직무 무관 단기직은 제외하고, 신입은 인턴·프로젝트를 상세 기재</p>
                {form.careers.map((car, idx) => (
                  <div key={idx} className="p-3.5 bg-[#f2f6f2] rounded-2xl border border-[#d7e2d8] space-y-2.5 text-xs">
                    <div className="flex items-center gap-2">
                      <div className="flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input value={car.company} onChange={(e) => updateArrayItem('careers', idx, 'company', e.target.value)} placeholder="회사명 / 프로젝트명" className="w-full min-w-0 p-2.5 bg-white" />
                        <input value={car.role} onChange={(e) => updateArrayItem('careers', idx, 'role', e.target.value)} placeholder="직위 / 담당역할" className="w-full min-w-0 p-2.5 bg-white" />
                        <input value={car.period} onChange={(e) => updateArrayItem('careers', idx, 'period', e.target.value)} placeholder="2020.01 ~ 2022.07" className="w-full min-w-0 p-2.5 bg-white" />
                      </div>
                      <button type="button" onClick={() => removeArrayItem('careers', idx)} className="p-2 text-rose-500 hover:bg-rose-50 rounded-xl shrink-0 cursor-pointer" title="삭제">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <textarea rows={2} value={car.duties} onChange={(e) => updateArrayItem('careers', idx, 'duties', e.target.value)} placeholder="담당업무 및 정량적 성과 (예: 생산 라인 불량률 18% 감소)" className="w-full min-w-0 p-2.5 bg-white" />
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 4. 대외 활동 및 교육사항 */}
          <section className="bg-[#fbfdfb] rounded-3xl border border-[#d7e2d8] overflow-hidden">
            <div
              onClick={() => toggleSection('activities')}
              className="px-6 py-4 flex items-center justify-between hover:bg-[#f2f6f2]/60 transition cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <Compass className="w-4 h-4 text-[#2f6f44]" />
                <h2 className="text-sm font-black text-[#162419]">4. 대외 활동 및 교육사항</h2>
                <span className="px-2 py-0.5 rounded-full bg-[#e3f0e5] text-[#2f6f44] text-[11px] font-bold">
                  {form.activities.filter((a) => a.title).length}건
                </span>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    addArrayItem('activities', { period: '', title: '', content: '', org: '' });
                  }}
                  className="inline-flex items-center gap-1 text-xs font-extrabold text-[#2f6f44] hover:underline cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> 활동/교육 추가
                </button>
                {openSections.activities ? <ChevronUp className="w-4 h-4 text-[#546657]" /> : <ChevronDown className="w-4 h-4 text-[#546657]" />}
              </div>
            </div>

            {openSections.activities && (
              <div className="px-6 pb-6 pt-3 border-t border-[#e3f0e5] space-y-3">
                {form.activities.map((act, idx) => (
                  <div key={idx} className="p-3.5 bg-[#f2f6f2] rounded-2xl border border-[#d7e2d8] space-y-2.5 text-xs">
                    <div className="flex items-center gap-2">
                      <div className="flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input value={act.period} onChange={(e) => updateArrayItem('activities', idx, 'period', e.target.value)} placeholder="2023.03 ~ 2023.08" className="w-full min-w-0 p-2.5 bg-white" />
                        <input value={act.title} onChange={(e) => updateArrayItem('activities', idx, 'title', e.target.value)} placeholder="활동명 / 교육과정명" className="w-full min-w-0 p-2.5 bg-white" />
                        <input value={act.org} onChange={(e) => updateArrayItem('activities', idx, 'org', e.target.value)} placeholder="주관 기관명" className="w-full min-w-0 p-2.5 bg-white" />
                      </div>
                      <button type="button" onClick={() => removeArrayItem('activities', idx)} className="p-2 text-rose-500 hover:bg-rose-50 rounded-xl shrink-0 cursor-pointer" title="삭제">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <input value={act.content} onChange={(e) => updateArrayItem('activities', idx, 'content', e.target.value)} placeholder="교육 내용 및 주요 수행 역할" className="w-full min-w-0 p-2.5 bg-white" />
                  </div>
                ))}
              </div>
            )}
          </section>
          {/* 5. 자격증 및 수상경력 */}
          <section className="bg-[#fbfdfb] rounded-3xl border border-[#d7e2d8] overflow-hidden">
            <div
              onClick={() => toggleSection('certificates')}
              className="px-6 py-4 flex items-center justify-between hover:bg-[#f2f6f2]/60 transition cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <Award className="w-4 h-4 text-[#2f6f44]" />
                <h2 className="text-sm font-black text-[#162419]">5. 자격증 및 수상경력</h2>
                <span className="px-2 py-0.5 rounded-full bg-[#e3f0e5] text-[#2f6f44] text-[11px] font-bold">
                  {form.certificates.filter((c) => c.name).length}건
                </span>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    addArrayItem('certificates', { name: '', date: '', number: '', issuer: '' });
                  }}
                  className="inline-flex items-center gap-1 text-xs font-extrabold text-[#2f6f44] hover:underline cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> 자격증 추가
                </button>
                {openSections.certificates ? <ChevronUp className="w-4 h-4 text-[#546657]" /> : <ChevronDown className="w-4 h-4 text-[#546657]" />}
              </div>
            </div>

            {openSections.certificates && (
              <div className="px-6 pb-6 pt-3 border-t border-[#e3f0e5] space-y-3">
                <p className="text-[11px] text-[#546657]">직무 관련도 순서로 기입 (어학 자격증, 운전면허증 포함)</p>
                {form.certificates.map((cert, idx) => (
                  <div key={idx} className="p-3.5 bg-[#f2f6f2] rounded-2xl border border-[#d7e2d8] space-y-2 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="min-w-0">
                        <label className="block text-[11px] font-bold text-[#546657] mb-1">자격증명</label>
                        <input value={cert.name} onChange={(e) => updateArrayItem('certificates', idx, 'name', e.target.value)} placeholder="예: 기계설계산업기사" className="w-full min-w-0 p-2.5 bg-white" />
                      </div>
                      <div className="min-w-0">
                        <label className="block text-[11px] font-bold text-[#546657] mb-1">취득일</label>
                        <input value={cert.date} onChange={(e) => updateArrayItem('certificates', idx, 'date', e.target.value)} placeholder="예: 2019.05" className="w-full min-w-0 p-2.5 bg-white" />
                      </div>
                      <div className="min-w-0">
                        <label className="block text-[11px] font-bold text-[#546657] mb-1">자격증 번호</label>
                        <input value={cert.number || ''} onChange={(e) => updateArrayItem('certificates', idx, 'number', e.target.value)} placeholder="예: 19201023201M" className="w-full min-w-0 p-2.5 bg-white" />
                      </div>
                      <div className="min-w-0">
                        <label className="block text-[11px] font-bold text-[#546657] mb-1">발행기관</label>
                        <div className="flex items-center gap-1.5 min-w-0">
                          <input value={cert.issuer} onChange={(e) => updateArrayItem('certificates', idx, 'issuer', e.target.value)} placeholder="예: 한국산업인력공단" className="flex-1 min-w-0 p-2.5 bg-white" />
                          <button type="button" onClick={() => removeArrayItem('certificates', idx)} className="p-2 text-rose-500 hover:bg-rose-50 rounded-xl shrink-0 cursor-pointer" title="삭제">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 6. 병역사항 */}
          <section className="bg-[#fbfdfb] rounded-3xl border border-[#d7e2d8] overflow-hidden text-xs">
            <button
              type="button"
              onClick={() => toggleSection('military')}
              className="w-full px-6 py-4 flex items-center justify-between text-left hover:bg-[#f2f6f2]/60 transition cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-[#2f6f44]" />
                <h2 className="text-sm font-black text-[#162419]">6. 병역사항</h2>
                <span className="px-2 py-0.5 rounded-full bg-[#e3f0e5] text-[#2f6f44] text-[11px] font-bold">
                  {form.military.status}
                </span>
              </div>
              {openSections.military ? <ChevronUp className="w-4 h-4 text-[#546657]" /> : <ChevronDown className="w-4 h-4 text-[#546657]" />}
            </button>

            {openSections.military && (
              <div className="px-6 pb-6 pt-3 border-t border-[#e3f0e5]">
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  <input value={form.military.period} onChange={(e) => setForm((p) => ({ ...p, military: { ...p.military, period: e.target.value } }))} placeholder="복무기간 (18.03~19.11)" className="col-span-2 w-full min-w-0 p-2.5" />
                  <input value={form.military.branch} onChange={(e) => setForm((p) => ({ ...p, military: { ...p.military, branch: e.target.value } }))} placeholder="군별 (육군)" className="w-full min-w-0 p-2.5" />
                  <input value={form.military.rank} onChange={(e) => setForm((p) => ({ ...p, military: { ...p.military, rank: e.target.value } }))} placeholder="계급 (병장)" className="w-full min-w-0 p-2.5" />
                  <div className="relative w-full min-w-0">
                    <select
                      value={form.military.status}
                      onChange={(e) => setForm((p) => ({ ...p, military: { ...p.military, status: e.target.value } }))}
                      className="w-full min-w-0 p-2.5 pr-9 appearance-none cursor-pointer"
                    >
                      <option value="군필">군필</option>
                      <option value="미필">미필</option>
                      <option value="면제">면제</option>
                      <option value="해당없음">해당없음</option>
                    </select>
                    <ChevronDown className="w-4 h-4 text-[#546657] pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2" />
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* 7. 프로그램 활용 능력 & 핵심요약 */}
          <section className="bg-[#fbfdfb] rounded-3xl border border-[#d7e2d8] overflow-hidden text-xs">
            <div
              onClick={() => toggleSection('programSkills')}
              className="px-6 py-4 flex items-center justify-between hover:bg-[#f2f6f2]/60 transition cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <Laptop className="w-4 h-4 text-[#2f6f44]" />
                <h2 className="text-sm font-black text-[#162419]">7. 프로그램 활용 능력 &amp; 핵심요약</h2>
                <span className="px-2 py-0.5 rounded-full bg-[#e3f0e5] text-[#2f6f44] text-[11px] font-bold">
                  {form.programSkills.filter((p) => p.name).length}개
                </span>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    addArrayItem('programSkills', { name: '', level: '중' });
                  }}
                  className="inline-flex items-center gap-1 text-xs font-extrabold text-[#2f6f44] hover:underline cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> 프로그램 추가
                </button>
                {openSections.programSkills ? <ChevronUp className="w-4 h-4 text-[#546657]" /> : <ChevronDown className="w-4 h-4 text-[#546657]" />}
              </div>
            </div>

            {openSections.programSkills && (
              <div className="px-6 pb-6 pt-3 border-t border-[#e3f0e5] space-y-3">
                <p className="text-[11px] text-[#546657]">프로그램 추가 후 [요약 재생성]을 누르면 보유 툴이 반영된 요약이 생성됩니다</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {form.programSkills.map((prog, idx) => (
                    <div key={idx} className="flex items-center gap-1.5 min-w-0 bg-[#f2f6f2] p-2 rounded-xl border border-[#d7e2d8]">
                      <input value={prog.name} onChange={(e) => updateArrayItem('programSkills', idx, 'name', e.target.value)} placeholder="프로그램명 (예: AutoCAD)" className="flex-1 min-w-0 p-2 bg-white" />
                      <div className="relative w-16 shrink-0">
                        <select
                          value={prog.level}
                          onChange={(e) => updateArrayItem('programSkills', idx, 'level', e.target.value)}
                          className="w-full p-2 pr-6 bg-white font-bold text-center appearance-none cursor-pointer"
                        >
                          <option value="상">상</option>
                          <option value="중">중</option>
                          <option value="하">하</option>
                        </select>
                        <ChevronDown className="w-3.5 h-3.5 text-[#546657] pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
                      </div>
                      <button type="button" onClick={() => removeArrayItem('programSkills', idx)} className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg shrink-0 cursor-pointer" title="삭제">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="pt-2 space-y-1.5">
                  <div className="flex justify-between items-center">
                    <label className="block font-bold text-[#546657]">핵심 역량 요약</label>
                    <button type="button" onClick={handleRegenerateSummary} className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#e3f0e5] hover:bg-[#2f6f44] text-[#2f6f44] hover:text-white rounded-lg text-[11px] font-extrabold transition cursor-pointer">
                      <RefreshCw className="w-3 h-3" />
                      <span>프로그램 반영 요약 재생성</span>
                    </button>
                  </div>
                  <textarea rows={3} value={form.summary} onChange={(e) => setForm((p) => ({ ...p, summary: e.target.value }))} placeholder="직무 기술 2가지와 정량적 성과가 드러나도록 핵심 역량을 요약하세요." className="w-full min-w-0 p-2.5" />
                </div>
              </div>
            )}
          </section>
        </div>

        {/* 우측 미리보기 패널 (상단 '이력서 미리보기' 소제목 및 설명 제거됨) */}
        <div ref={previewColRef} className="xl:col-span-6 print:w-full">
          <div
            style={previewFixedStyle || undefined}
            className="space-y-5 print:static print:w-full print:space-y-0"
          >
            {diagnosis && (
              <div className="bg-[#162419] text-white rounded-3xl p-6 space-y-4 shadow-md print:hidden">
                <div className="flex justify-between items-center">
                  <span className="text-xs font-extrabold text-[#86c297] flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4" /> AI 이력서 교정 · 표기 통일 진단 리포트
                  </span>
                  <span className="px-3 py-1 bg-[#2f6f44] rounded-full text-xs font-black">완성도 {diagnosis.score}점</span>
                </div>
                <div className="space-y-3 text-xs">
                  <div className="bg-white/10 rounded-2xl p-3.5 space-y-1.5">
                    <p className="font-extrabold text-[#9be0b0] flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> 강점 분석
                    </p>
                    {diagnosis.strengths?.map((s, i) => (
                      <p key={i} className="text-stone-200 leading-relaxed">• {s}</p>
                    ))}
                  </div>

                  <div className="bg-white/10 rounded-2xl p-3.5 space-y-2">
                    <div className="flex justify-between items-center">
                      <p className="font-extrabold text-amber-300 flex items-center gap-1">
                        <AlertCircle className="w-3.5 h-3.5" /> AI 수정 및 보완 리스트 (클릭 시 즉시 반영)
                      </p>
                      <button
                        type="button"
                        onClick={handleDiagnose}
                        className="text-[11px] font-bold text-[#9be0b0] hover:underline cursor-pointer"
                      >
                        점수 재측정 ↻
                      </button>
                    </div>

                    {diagnosis.improvements?.map((imp, i) => {
                      const isApplied = Boolean(appliedPatches[i]);
                      return (
                        <div
                          key={i}
                          onClick={() => !isApplied && handleApplyImprovement(imp, i)}
                          className={
                            'p-3 rounded-xl border transition space-y-1 ' +
                            (isApplied
                              ? 'bg-[#2f6f44]/30 border-[#86c297]/50 opacity-80'
                              : 'bg-black/30 hover:bg-black/50 border-white/10 hover:border-[#86c297] cursor-pointer')
                          }
                        >
                          <div className="flex justify-between items-center gap-2">
                            <span className="font-extrabold text-white">{imp.title}</span>
                            <span
                              className={
                                'inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-extrabold shrink-0 ' +
                                (isApplied ? 'bg-[#86c297] text-[#162419]' : 'bg-[#2f6f44] text-white')
                              }
                            >
                              <span>{isApplied ? '반영 완료 ✓' : '클릭하여 반영'}</span>
                              {!isApplied && <ArrowUpRight className="w-3 h-3" />}
                            </span>
                          </div>
                          <p className="text-stone-300 leading-relaxed">{imp.desc}</p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {isConvertingTemplate && (
              <div className="p-6 text-center">
                <div className="text-xs font-bold text-[#2f6f44]">기업 양식에 이력서 내용을 기입하고 에디터를 여는 중입니다...</div>
                <div className="template-loading">
                  <div className="template-loading-bar"><div className="template-loading-bar-fill" /></div>
                </div>
              </div>
            )}
            {onlyofficeSession ? (
              <div className="bg-white rounded-2xl border border-[#d7e2d8] shadow-sm overflow-hidden flex flex-col">
                <div className="flex items-center justify-between px-4 py-2.5 bg-[#f2f8f3] border-b border-[#d7e2d8]">
                  <span className="text-xs font-extrabold text-[#162419]">
                    📄 {onlyofficeSession.fileName} (직접 클릭하여 수정 가능)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setOnlyofficeSession(null);
                      setCustomTemplateFile(null);
                      setCustomSchema(null);
                    }}
                    className="text-[11px] font-bold text-[#546657] hover:text-red-600 cursor-pointer"
                  >
                    기본 양식으로 돌아가기
                  </button>
                </div>
                <div className="w-full h-[820px]">
                  <div id="onlyoffice-editor-container" className="w-full h-full" />
                </div>
              </div>
            ) : (
              <div
                id="resume-a4-sheet"
                className="bg-white rounded-2xl border border-[#d7e2d8] p-6 sm:p-8 shadow-sm text-[#111827] space-y-4 print:border-0 print:shadow-none print:p-0"
              >
                {/* 문서 상단 타이틀 및 지원분야 */}
                <div className="border-b-2 border-stone-800 pb-2.5 flex flex-col items-center">
                  <h1 className="text-2xl font-black tracking-[0.45em] text-stone-900 pl-[0.45em]">이 력 서</h1>
                  <div className="w-full flex justify-between items-center text-[11px] mt-2 px-1 text-stone-700">
                    <span>
                      <strong className="text-stone-900">지원업체 :</strong> {form.profile.targetCompany || '_________________'}
                    </span>
                    <span>
                      <strong className="text-stone-900">지원직무 :</strong> {form.profile.targetRole || '_________________'}
                    </span>
                  </div>
                </div>

                {/* 1. 기본 인적사항 (좌측 3x4cm 증명사진 칸 포함) */}
                <table className="w-full border-collapse border border-stone-700 text-[11px] table-fixed">
                  <tbody>
                    <tr className="border-b border-stone-500">
                      <td
                        rowSpan={4}
                        className="w-[104px] border-r border-stone-700 bg-stone-50 text-center align-middle p-1.5"
                      >
                        {form.profile.photo ? (
                          <img
                            src={form.profile.photo}
                            alt="증명사진"
                            className="w-[88px] h-[116px] object-cover mx-auto block border border-stone-300"
                          />
                        ) : (
                          <div className="w-[88px] h-[116px] mx-auto border border-dashed border-stone-300 flex items-center justify-center text-[10px] text-stone-400 leading-tight">
                            사 진<br />(3×4cm)
                          </div>
                        )}
                      </td>
                      <th className="w-20 bg-stone-100 font-bold py-1.5 px-2 border-r border-stone-500 text-center">성 명</th>
                      <td className="py-1.5 px-2.5 border-r border-stone-500 font-bold text-stone-900">
                        {form.profile.name || ''}
                      </td>
                      <th className="w-20 bg-stone-100 font-bold py-1.5 px-2 border-r border-stone-500 text-center">생년월일</th>
                      <td className="py-1.5 px-2.5">
                        {form.profile.birth || ''} {computedAge && <span className="text-stone-500">({computedAge})</span>}
                      </td>
                    </tr>
                    <tr className="border-b border-stone-500">
                      <th className="bg-stone-100 font-bold py-1.5 px-2 border-r border-stone-500 text-center">연 락 처</th>
                      <td className="py-1.5 px-2.5 border-r border-stone-500">{form.profile.phone || ''}</td>
                      <th className="bg-stone-100 font-bold py-1.5 px-2 border-r border-stone-500 text-center">이 메 일</th>
                      <td className="py-1.5 px-2.5 break-all">{form.profile.email || ''}</td>
                    </tr>
                    <tr className="border-b border-stone-500">
                      <th className="bg-stone-100 font-bold py-1.5 px-2 border-r border-stone-500 text-center">병역사항</th>
                      <td colSpan={3} className="py-1.5 px-2.5">
                        {[
                          form.military?.status,
                          form.military?.branch,
                          form.military?.rank,
                          form.military?.period && `(${form.military.period})`,
                        ]
                          .filter(Boolean)
                          .join(' / ')}
                      </td>
                    </tr>
                    <tr>
                      <th className="bg-stone-100 font-bold py-1.5 px-2 border-r border-stone-500 text-center">현 주 소</th>
                      <td colSpan={3} className="py-1.5 px-2.5">{form.profile.address || ''}</td>
                    </tr>
                  </tbody>
                </table>

                {/* 2. 학력사항 */}
                <div className="space-y-1">
                  <h2 className="text-[11px] font-black text-stone-900 tracking-tight">■ 학력사항</h2>
                  <table className="w-full border-collapse border border-stone-700 text-[11px] table-fixed">
                    <thead>
                      <tr className="bg-stone-100 border-b border-stone-600">
                        <th className="w-32 py-1.5 px-2 border-r border-stone-500 text-center font-bold">재학기간</th>
                        <th className="py-1.5 px-2 border-r border-stone-500 text-center font-bold">학교명</th>
                        <th className="py-1.5 px-2 border-r border-stone-500 text-center font-bold">전공 / 계열</th>
                        <th className="w-20 py-1.5 px-2 text-center font-bold">졸업구분</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(form.educations?.length > 0 ? form.educations : [{}, {}]).map((edu, idx) => (
                        <tr key={idx} className="border-b border-stone-400 h-7">
                          <td className="py-1 px-2 border-r border-stone-500 text-center">{edu.period || ''}</td>
                          <td className="py-1 px-2 border-r border-stone-500 font-medium">{edu.school || ''}</td>
                          <td className="py-1 px-2 border-r border-stone-500">{edu.major || ''}</td>
                          <td className="py-1 px-2 text-center">{edu.status || ''}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* 3. 경력사항 */}
                <div className="space-y-1">
                  <h2 className="text-[11px] font-black text-stone-900 tracking-tight">■ 경력사항</h2>
                  <table className="w-full border-collapse border border-stone-700 text-[11px] table-fixed">
                    <thead>
                      <tr className="bg-stone-100 border-b border-stone-600">
                        <th className="w-32 py-1.5 px-2 border-r border-stone-500 text-center font-bold">근무기간</th>
                        <th className="w-32 py-1.5 px-2 border-r border-stone-500 text-center font-bold">회사명</th>
                        <th className="w-24 py-1.5 px-2 border-r border-stone-500 text-center font-bold">직위 / 직무</th>
                        <th className="py-1.5 px-2 text-center font-bold">담당업무 및 성과</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(form.careers?.length > 0 ? form.careers : [{}, {}]).map((car, idx) => (
                        <tr key={idx} className="border-b border-stone-400 h-7">
                          <td className="py-1 px-2 border-r border-stone-500 text-center">
                            {car.period || ''}
                            {car.period && calcDurationText(car.period) && (
                              <span className="block text-[10px] text-stone-500">{calcDurationText(car.period)}</span>
                            )}
                          </td>
                          <td className="py-1 px-2 border-r border-stone-500 font-medium">{car.company || ''}</td>
                          <td className="py-1 px-2 border-r border-stone-500 text-center">{car.role || ''}</td>
                          <td className="py-1 px-2 leading-snug">{car.duties || ''}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* 4. 대외 활동 및 교육사항 */}
                <div className="space-y-1">
                  <h2 className="text-[11px] font-black text-stone-900 tracking-tight">■ 대외활동 및 교육이수</h2>
                  <table className="w-full border-collapse border border-stone-700 text-[11px] table-fixed">
                    <thead>
                      <tr className="bg-stone-100 border-b border-stone-600">
                        <th className="w-32 py-1.5 px-2 border-r border-stone-500 text-center font-bold">기간</th>
                        <th className="w-36 py-1.5 px-2 border-r border-stone-500 text-center font-bold">활동 / 교육명</th>
                        <th className="w-28 py-1.5 px-2 border-r border-stone-500 text-center font-bold">기관명</th>
                        <th className="py-1.5 px-2 text-center font-bold">주요내용</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(form.activities?.length > 0 ? form.activities : [{}]).map((act, idx) => (
                        <tr key={idx} className="border-b border-stone-400 h-7">
                          <td className="py-1 px-2 border-r border-stone-500 text-center">{act.period || ''}</td>
                          <td className="py-1 px-2 border-r border-stone-500 font-medium">{act.title || ''}</td>
                          <td className="py-1 px-2 border-r border-stone-500 text-center">{act.org || ''}</td>
                          <td className="py-1 px-2">{act.content || ''}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* 5. 자격증 및 어학 */}
                <div className="space-y-1">
                  <h2 className="text-[11px] font-black text-stone-900 tracking-tight">■ 자격증 및 어학</h2>
                  <table className="w-full border-collapse border border-stone-700 text-[11px] table-fixed">
                    <thead>
                      <tr className="bg-stone-100 border-b border-stone-600">
                        <th className="w-28 py-1.5 px-2 border-r border-stone-500 text-center font-bold">취득일</th>
                        <th className="py-1.5 px-2 border-r border-stone-500 text-center font-bold">자격증 / 어학명</th>
                        <th className="w-32 py-1.5 px-2 border-r border-stone-500 text-center font-bold">자격번호</th>
                        <th className="w-32 py-1.5 px-2 text-center font-bold">발행기관</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(form.certificates?.length > 0 ? form.certificates : [{}]).map((cert, idx) => (
                        <tr key={idx} className="border-b border-stone-400 h-7">
                          <td className="py-1 px-2 border-r border-stone-500 text-center">{cert.date || ''}</td>
                          <td className="py-1 px-2 border-r border-stone-500 font-medium">{cert.name || ''}</td>
                          <td className="py-1 px-2 border-r border-stone-500 text-center">{cert.number || ''}</td>
                          <td className="py-1 px-2 text-center">{cert.issuer || ''}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* 6. OA / 프로그램 활용 능력 및 핵심 역량 요약 */}
                <div className="space-y-1">
                  <h2 className="text-[11px] font-black text-stone-900 tracking-tight">■ 프로그램 활용 능력 및 핵심 역량 요약</h2>
                  <table className="w-full border-collapse border border-stone-700 text-[11px]">
                    <tbody>
                      <tr className="border-b border-stone-500">
                        <th className="w-28 bg-stone-100 font-bold py-1.5 px-2 border-r border-stone-500 text-center">보유 툴 / 수준</th>
                        <td className="py-1.5 px-2.5">
                          {form.programSkills
                            ?.filter((p) => p.name?.trim())
                            .map((p) => `${p.name}(${p.level})`)
                            .join(' / ') || ''}
                        </td>
                      </tr>
                      <tr>
                        <th className="bg-stone-100 font-bold py-2 px-2 border-r border-stone-500 text-center">핵심 역량 요약</th>
                        <td className="py-2 px-2.5 leading-relaxed whitespace-pre-line">{form.summary || ''}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* 하단 서약 및 서명 */}
                <div className="pt-2 space-y-2 text-[11px] text-stone-800">
                  <p className="text-center font-medium">위의 기재 사항은 사실과 다름이 없음을 확인합니다.</p>
                  <p className="text-right pr-4 font-bold">
                    지원자 : <span className="inline-block min-w-[70px] text-center border-b border-stone-700">{form.profile.name || ''}</span> (인)
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 내 이력서 보관함 모달 */}
      {isLoadOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 print:hidden"
          onClick={() => setIsLoadOpen(false)}
        >
          <div
            className="bg-[#fbfdfb] w-full max-w-lg rounded-3xl border border-[#d7e2d8] p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#e3f0e5] pb-3">
              <div className="flex items-center gap-2">
                <FolderOpen className="w-5 h-5 text-[#2f6f44]" />
                <h3 className="text-base font-black text-[#162419]">
                  내 이력서 보관함 ({savedList.length}건)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsLoadOpen(false)}
                className="p-1.5 rounded-xl hover:bg-[#e3f0e5] text-[#546657] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {savedList.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#546657] space-y-1">
                <p className="font-bold">저장된 이력서가 없습니다.</p>
                <p>이력서를 작성한 뒤 [현재 이력서 보관하기] 버튼을 눌러 저장해 보세요.</p>
              </div>
            ) : (
              <div className="max-h-80 overflow-y-auto space-y-2 pr-1">
                {savedList.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => handleSelectSaved(item)}
                    className="p-3.5 rounded-2xl bg-white hover:bg-[#f2f8f3] border border-[#d7e2d8] hover:border-[#2f6f44] flex items-center justify-between gap-3 transition cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-[#162419] truncate">
                        {item.title || '제목 없는 이력서'}
                      </p>
                      <p className="text-[11px] text-[#546657] mt-0.5 truncate">
                        {[item.profile?.name, item.profile?.targetCompany, item.profile?.targetRole]
                          .filter(Boolean)
                          .join(' · ') || '기본 정보 미입력'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => handleDeleteSaved(e, item.id)}
                      className="p-2 text-rose-500 hover:bg-rose-50 rounded-xl shrink-0 cursor-pointer"
                      title="삭제"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {dialog && (
        <NoticeDialog
          message={dialog.message}
          onClose={() => setDialog(null)}
          onConfirm={dialog.onConfirm}
        />
      )}
    </div>
  );
}
