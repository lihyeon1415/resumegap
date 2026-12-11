import CustomTemplateSheet from '../components/CustomTemplateSheet';
import { useState, useEffect, useRef } from 'react';
import {
  FileText, Save, FolderOpen, Plus, Trash2, Printer, Sparkles,
  CheckCircle2, AlertCircle, User, GraduationCap, Briefcase, Award, X,
  Upload, Wand2, ArrowUpRight, Camera, Shield, Laptop, Compass, RefreshCw, Loader2,
  ChevronDown, ChevronUp, Building2
} from 'lucide-react';
import { useCareer } from '../App';
import {
  saveResumeApi,
  fetchResumesApi,
  deleteResumeApi,
  diagnoseResumeApi,
  suggestResumeTitlesApi,
  extractPdfResumeApi,
} from '../api/resumeApi';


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
  const photoInputRef = useRef(null);
  const customTemplateInputRef = useRef(null);

  const [form, setForm] = useState(INITIAL_STATE);
  const [savedList, setSavedList] = useState([]);
  const [isLoadOpen, setIsLoadOpen] = useState(false);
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
const [customFontScale, setCustomFontScale] = useState(100);
const [isConvertingTemplate, setIsConvertingTemplate] = useState(false);

const handleCustomTemplateUpload = async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  setCustomTemplateFile(file);
  setIsConvertingTemplate(true);
  e.target.value = '';

  try {
    const payload = new FormData();
    payload.append('file', file);
    payload.append('resume_data', JSON.stringify(form));

    const response = await fetch('http://localhost:8000/api/resume/parse-custom-template', {
      method: 'POST',
      body: payload,
    });
    if (!response.ok) throw new Error('양식 분석 실패');

    const schema = await response.json();
    setCustomSchema(schema);
    showToast("'" + file.name + "' 양식이 적용되었습니다. 우측 문서에서 직접 수정할 수 있습니다!");
  } catch (err) {
    console.error(err);
    showToast('기업 양식 분석 중 오류가 발생했습니다.');
    setCustomTemplateFile(null);
  } finally {
    setIsConvertingTemplate(false);
  }
};

const handleRemoveCustomTemplate = () => {
  setCustomTemplateFile(null);
  setCustomSchema(null);
  showToast('기본 표준 이력서 양식으로 복귀했습니다.');
};

  const handlePrintOrDownload = async () => {
    if (customTemplateFile) {
      try {
        showToast('기업 양식 원본 확장자 파일을 생성하고 있습니다...');
        const payload = new FormData();
        payload.append('file', customTemplateFile);
        payload.append('resume_data', JSON.stringify(form));

        const response = await fetch('http://localhost:8000/api/resume/fill-native-template', {
          method: 'POST',
          body: payload,
        });

        if (!response.ok) throw new Error('원본 양식 파일 생성 실패');

        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        let ext = customTemplateFile.name.includes('.')
          ? customTemplateFile.name.substring(customTemplateFile.name.lastIndexOf('.'))
          : '.docx';
        if (ext === '.doc') ext = '.docx';
        if (ext === '.xls') ext = '.xlsx';

        const link = document.createElement('a');
        link.href = url;
        link.download = `${form.profile.targetCompany || '입사지원서'}_${form.profile.name || '지원자'}${ext}`;
        link.click();
        URL.revokeObjectURL(url);
        showToast(`원본 양식(${ext}) 파일이 저장되었습니다!`);
      } catch (err) {
        console.error(err);
        showToast('기업 양식 파일 생성 중 오류가 발생했습니다.');
      }
    } else {
      window.print();
    }
  };


  const handleSave = async () => {
    if (!user) {
      alert('회원 전용 기능입니다. 로그인 후 이용해 주세요.');
      showToast('로그인 후 이력서를 저장할 수 있습니다.');
      return;
    }
    if (!form.profile.name.trim()) {
      showToast('성명을 먼저 입력해 주세요.');
      return;
    }
    setIsSaving(true);
    try {
      const saved = await saveResumeApi(userId, form);
      setForm((prev) => ({ ...prev, id: saved.id }));
      setSharedData((prev) => ({
        ...prev,
        candidateName: form.profile.name,
        targetPosition: form.profile.targetRole,
        projectDesc: form.careers.map((c) => c.company + ' (' + c.role + '): ' + c.duties).join('\n'),
      }));
      await loadSavedList();
      showToast("'" + form.title + "' 이력서가 저장되었습니다!");
    } finally {
      setIsSaving(false);
    }
  };
  const handleOpenSavedModal = async () => {
    if (!user) {
      alert('회원 전용 기능입니다. 로그인 후 이용해 주세요.');
      showToast('로그인 후 내 이력서를 불러올 수 있습니다.');
      return;
    }
    await loadSavedList();
    setIsLoadOpen(true);
  };

  const handleSelectSaved = (item) => {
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
  };

  const handleDeleteSaved = async (e, id) => {
    e.stopPropagation();
    if (!window.confirm('저장된 이력서를 삭제하시겠습니까?')) return;
    await deleteResumeApi(userId, id);
    if (form.id === id) setForm((prev) => ({ ...prev, id: null }));
    await loadSavedList();
    showToast('삭제되었습니다.');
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

  const handleDiagnose = async () => {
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

    const normalizeDateStr = (str) =>
      (str || '')
        .replace(/(\d{2})년\s*(\d{1,2})월/g, (_, y, m) => '20' + y + '.' + m.padStart(2, '0'))
        .replace(/(?<!\d)(\d{2})\.(\d{2})(?!\.\d)/g, (_, y, m) => (Number(y) > 30 ? '19' : '20') + y + '.' + m);

    setForm((prev) => {
      switch (imp.actionType) {
        case 'remove_rrn':
          return {
            ...prev,
            profile: {
              ...prev.profile,
              birth: prev.profile.birth.replace(/-\s*[1-4]\d{6}/g, '').trim(),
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
            certificates: prev.certificates.map((c) => ({ ...c, date: normalizeDateStr(c.date) })),
          };
        case 'fill_profile':
          return {
            ...prev,
            profile: {
              ...prev.profile,
              targetRole: prev.profile.targetRole || imp.patchText || '직무 분야 입력',
              birth: prev.profile.birth || '1998.01.01',
              address: prev.profile.address || '경기도 수원시 팔달구',
            },
          };
        case 'add_education':
          setOpenSections((s) => ({ ...s, educations: true }));
          return {
            ...prev,
            educations: [{ school: '한국대학교', major: '전공학과', period: '2019.03 ~ 2023.02', status: '졸업' }],
          };
        case 'add_career':
          setOpenSections((s) => ({ ...s, careers: true }));
          return {
            ...prev,
            careers: [
              {
                company: '주요 프로젝트 / 인턴십',
                role: '담당 역할',
                period: '2024.01 ~ 2024.06',
                duties: '핵심 문제 해결 및 정량적 성과(업무 효율 20% 개선) 달성',
              },
            ],
          };
        case 'add_cert':
          setOpenSections((s) => ({ ...s, certificates: true }));
          return {
            ...prev,
            certificates: [{ name: '직무 관련 자격증', date: '2024.06', number: '', issuer: '발행기관명' }],
          };
        case 'replace_summary':
        default:
          setOpenSections((s) => ({ ...s, programSkills: true }));
          return {
            ...prev,
            summary: imp.patchText || prev.summary,
          };
      }
    });

    setAppliedPatches((prev) => ({ ...prev, [idx]: true }));
    showToast("'" + imp.title + "' 내용이 이력서에 반영되었습니다!");
  };
  const handleRegenerateSummary = () => {
    const validProgs = (form.programSkills || []).filter((p) => p.name && p.name.trim());
    const highProgs = validProgs.filter((p) => p.level === '상').map((p) => p.name.trim());
    const allProgs = validProgs.map((p) => p.name.trim() + '(' + p.level + ')');
    const role = form.profile.targetRole?.trim() || '지원 직무';
    const name = form.profile.name?.trim() || '지원자';
    const mainCareer = (form.careers || []).find((c) => c.company && c.company.trim());

    const sentences = [];
    if (allProgs.length > 0) {
      const highlight = highProgs.length > 0 ? highProgs.join(', ') : validProgs.slice(0, 2).map((p) => p.name.trim()).join(', ');
      sentences.push(highlight + ' 등 실무 툴 활용 역량(' + allProgs.join(', ') + ')을 보유한 ' + role + ' 직무 인재 ' + name + '입니다.');
    } else {
      sentences.push('직무 전문성과 실행력을 갖춘 ' + role + ' 분야 지원자 ' + name + '입니다.');
    }

    if (mainCareer) {
      sentences.push(mainCareer.company + '에서 ' + (mainCareer.duties || mainCareer.role) + ' 업무를 수행하며 실무 문제 해결 경험을 쌓았습니다.');
    }

    setForm((prev) => ({ ...prev, summary: sentences.join(' ') }));
    showToast('입력된 프로그램 활용 능력을 반영해 핵심 역량 요약을 재생성했습니다!');
  };

  const handleFileExtract = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      showToast('이력서 파일은 10MB 이하로 첨부해 주세요.');
      e.target.value = '';
      return;
    }
    setExtractingFileName(file.name);
    setIsExtracting(true);
    setDiagnosis(null);
    setAppliedPatches({});
    setTitleSuggestions([]);
    setRecommendedFilename('');

    try {
      const res = await extractPdfResumeApi(file);
      const extractedPrograms = res.skills?.length
        ? res.skills.map((s) => ({ name: s, level: '중' }))
        : INITIAL_STATE.programSkills;

      setForm({
        ...INITIAL_STATE,
        id: null,
        title: file.name.replace(/\.(pdf|hwp|hwpx|xlsx|xls|docx)$/i, '') || INITIAL_STATE.title,
        profile: {
          ...INITIAL_STATE.profile,
          name: res.name || '',
          birth: res.birth || '',
          phone: res.phone || '',
          email: res.email || '',
          address: res.address || '',
          targetRole: res.target_role || '',
          photo: res.photo || '',
        },
        educations: res.educations?.length ? res.educations : INITIAL_STATE.educations,
        careers: res.careers?.length ? res.careers : INITIAL_STATE.careers,
        activities: res.activities?.length ? res.activities : INITIAL_STATE.activities,
        certificates: res.certificates?.length
          ? res.certificates.map((c) => ({ number: '', ...c }))
          : INITIAL_STATE.certificates,
        military: INITIAL_STATE.military,
        programSkills: extractedPrograms,
        summary: res.summary || '',
      });
      showToast('이력서 분석이 완료되어 내용이 반영되었습니다!');
    } catch (error) {
      showToast(error instanceof Error ? error.message : '이력서 추출에 실패했습니다.');
    } finally {
      setIsExtracting(false);
      setExtractingFileName('');
      e.target.value = '';
    }
  };

  const handlePhotoUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setForm((prev) => ({
        ...prev,
        profile: { ...prev.profile, photo: reader.result },
      }));
      showToast('증명사진이 등록되었습니다.');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const updateArrayItem = (key, idx, field, val) => {
    setForm((prev) => {
      const copy = [...prev[key]];
      copy[idx] = { ...copy[idx], [field]: val };
      return { ...prev, [key]: copy };
    });
  };

  const addArrayItem = (key, template) => {
    setForm((prev) => ({ ...prev, [key]: [...prev[key], template] }));
    setOpenSections((prev) => ({ ...prev, [key]: true }));
  };

  const removeArrayItem = (key, idx) => {
    setForm((prev) => ({
      ...prev,
      [key]: prev[key].length > 1 ? prev[key].filter((_, i) => i !== idx) : prev[key],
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
        '  #resume-a4-sheet h3 { font-size: 11px !important; margin-bottom: 2px !important; }' +
        '  #resume-a4-sheet table th, #resume-a4-sheet table td { padding: 3px 5px !important; font-size: 10px !important; }' +
        '}'
      }</style>

      {isExtracting && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4 print:hidden">
          <div className="bg-[#fbfdfb] w-full max-w-sm rounded-3xl border border-[#b5d9be] p-7 text-center shadow-2xl space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-[#e3f0e5] text-[#2f6f44] flex items-center justify-center mx-auto">
              <Loader2 className="w-8 h-8 animate-spin" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-base font-black text-[#162419]">이력서를 분석하고 있습니다</h3>
              <p className="text-xs text-[#546657] leading-relaxed">
                {extractingFileName ? "'" + extractingFileName + "' 문서에서 " : '첨부된 문서에서 '}
                인적사항·증명사진·학력·경력·자격증을 추출 중입니다.
              </p>
            </div>
            <div className="w-full bg-[#e3f0e5] h-1.5 rounded-full overflow-hidden">
              <div className="bg-[#2f6f44] h-full w-2/3 animate-pulse rounded-full" />
            </div>
          </div>
        </div>
      )}

      <input ref={fileInputRef} type="file" accept=".pdf,.hwp,.hwpx,.xlsx,.xls,.docx" onChange={handleFileExtract} className="hidden" />
      <input ref={photoInputRef} type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
      <input ref={customTemplateInputRef} type="file" accept="*/*" onChange={handleCustomTemplateUpload} className="hidden" />
      <div className="space-y-4 print:hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-black text-[#162419]">한글 이력서 작성</h1>
              <span className="px-2.5 py-0.5 rounded-full bg-[#e3f0e5] text-[#2f6f44] text-[11px] font-extrabold">
                {user ? user.name + '님 연동' : '비로그인 · 저장 회원전용'}
              </span>
            </div>
            <p className="text-xs text-[#546657] mt-1">
              기존 이력서를 첨부하거나 항목을 입력하고, AI 교정 진단 및 A4 1페이지 출력을 진행하세요.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleOpenSavedModal}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-white hover:bg-[#e3f0e5] text-[#162419] border border-[#d7e2d8] rounded-xl text-xs font-extrabold transition cursor-pointer"
            >
              <FolderOpen className="w-4 h-4 text-[#2f6f44]" />
              <span>내 이력서 {user ? '(' + savedList.length + ')' : ''}</span>
            </button>

            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving}
              className={
                'inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-extrabold border transition cursor-pointer ' +
                (user
                  ? 'bg-white hover:bg-[#e3f0e5] text-[#162419] border-[#b5d9be]'
                  : 'bg-white text-stone-500 border-stone-200 hover:bg-stone-50')
              }
            >
              <Save className="w-4 h-4 text-[#2f6f44]" />
              <span>{isSaving ? '저장 중...' : user ? '이력서 저장' : '이력서 저장 (회원전용)'}</span>
            </button>

            <button
              type="button"
              onClick={handlePrintOrDownload}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#2f6f44] hover:bg-[#245735] text-white rounded-xl text-xs font-extrabold shadow-xs transition cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>{customTemplateFile ? '기업 양식 파일 저장' : 'PDF 저장 / 인쇄'}</span>
            </button>
          </div>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
          <div className="lg:col-span-5 bg-[#fbfdfb] rounded-2xl border border-[#d7e2d8] p-4 flex flex-col justify-between gap-2.5">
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

          <div className="lg:col-span-4 bg-[#f2f8f3] rounded-2xl border border-dashed border-[#86c297] p-4 flex flex-col justify-between gap-2.5">
            <div>
              <p className="text-xs font-black text-[#162419]">이력서 및 기업 양식 첨부</p>
              <p className="text-[11px] text-[#546657] mt-0.5">내 이력서 자동 추출 · 기업 전용 양식(모든 확장자) 적용</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isExtracting}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-white hover:bg-[#e3f0e5] text-[#162419] border border-[#b5d9be] rounded-xl text-xs font-extrabold transition cursor-pointer"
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

          <div className="lg:col-span-3 bg-[#fbfdfb] rounded-2xl border border-[#d7e2d8] p-4 flex flex-col justify-between gap-2.5">
            <div>
              <p className="text-xs font-black text-[#162419]">AI 문장 · 표기 교정</p>
              <p className="text-[11px] text-[#546657] mt-0.5">오탈자 · 날짜 통일 · 누락 점검</p>
            </div>
            <button
              type="button"
              onClick={handleDiagnose}
              disabled={isDiagnosing}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-[#162419] hover:bg-[#2f6f44] text-white rounded-xl text-xs font-extrabold transition cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#f7d21e]" />
              <span>{isDiagnosing ? '진단 중...' : 'AI 교정 진단 실행'}</span>
            </button>
          </div>
        </div>

        {titleSuggestions.length > 0 && (
          <div className="bg-[#fbfdfb] rounded-2xl border border-[#b5d9be] p-3.5 space-y-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-extrabold text-[#2f6f44]">추천 타이틀 클릭 적용:</span>
              {titleSuggestions.map((sug, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    setForm((p) => ({ ...p, title: sug }));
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
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start print:block">
        <div className="xl:col-span-6 space-y-3.5 print:hidden">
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
                <span className="hidden sm:inline text-[11px] font-bold">3×4 증명사진 · 연락처</span>
                {openSections.profile ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </div>
            </button>

            {openSections.profile && (
              <div className="px-6 pb-6 pt-2 border-t border-[#e3f0e5] flex flex-col sm:flex-row gap-5 items-start">
                <div className="shrink-0 mx-auto sm:mx-0">
                  <div
                    onClick={() => photoInputRef.current?.click()}
                    className="w-32 h-40 rounded-2xl border-2 border-dashed border-[#86c297] hover:border-[#2f6f44] bg-[#f2f6f2] hover:bg-[#e3f0e5] flex flex-col items-center justify-center overflow-hidden cursor-pointer relative group transition"
                  >
                    {form.profile.photo ? (
                      <>
                        <img src={form.profile.photo} alt="증명사진" className="w-full h-full object-cover object-top" />
                        <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex flex-col items-center justify-center text-white text-[11px] font-extrabold gap-1 transition">
                          <Camera className="w-4 h-4" />
                          <span>사진 변경</span>
                        </div>
                      </>
                    ) : (
                      <div className="text-center p-2 space-y-1.5">
                        <div className="w-9 h-9 rounded-full bg-white text-[#2f6f44] flex items-center justify-center mx-auto shadow-2xs">
                          <Camera className="w-4 h-4" />
                        </div>
                        <p className="text-[11px] font-black text-[#162419]">증명사진 등록</p>
                        <p className="text-[10px] text-[#546657] leading-tight">최근 6개월 내<br />(3×4 비율)</p>
                      </div>
                    )}
                  </div>
                  {form.profile.photo && (
                    <button
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, profile: { ...p.profile, photo: '' } }))}
                      className="mt-1.5 w-full text-center text-[11px] font-bold text-rose-500 hover:underline cursor-pointer"
                    >
                      사진 삭제
                    </button>
                  )}
                </div>

                <div className="flex-1 min-w-0 w-full grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="min-w-0">
                    <label className="block font-bold text-[#546657] mb-1">성명 *</label>
                    <input value={form.profile.name} onChange={(e) => setForm((p) => ({ ...p, profile: { ...p.profile, name: e.target.value } }))} placeholder="홍길동" className="w-full min-w-0 p-2.5" />
                  </div>
                  <div className="min-w-0">
                    <label className="block font-bold text-[#546657] mb-1">
                      생년월일 {computedAge && <span className="text-[#2f6f44]">({computedAge})</span>}
                    </label>
                    <input value={form.profile.birth} onChange={(e) => setForm((p) => ({ ...p, profile: { ...p.profile, birth: e.target.value } }))} placeholder="1997.07.14" className="w-full min-w-0 p-2.5" />
                  </div>
                  <div className="min-w-0">
                    <label className="block font-bold text-[#546657] mb-1">지원 업체명</label>
                    <input value={form.profile.targetCompany || ''} onChange={(e) => setForm((p) => ({ ...p, profile: { ...p.profile, targetCompany: e.target.value } }))} placeholder="예: 삼성전자 / (주)굿바이브" className="w-full min-w-0 p-2.5" />
                  </div>
                  <div className="min-w-0">
                    <label className="block font-bold text-[#546657] mb-1">지원 직무 / 분야</label>
                    <input value={form.profile.targetRole} onChange={(e) => setForm((p) => ({ ...p, profile: { ...p.profile, targetRole: e.target.value } }))} placeholder="예: 서비스 기획 / 기구설계" className="w-full min-w-0 p-2.5" />
                  </div>
                  <div className="min-w-0">
                    <label className="block font-bold text-[#546657] mb-1">연락처</label>
                    <input value={form.profile.phone} onChange={(e) => setForm((p) => ({ ...p, profile: { ...p.profile, phone: e.target.value } }))} placeholder="010-1234-5678" className="w-full min-w-0 p-2.5" />
                  </div>
                  <div className="min-w-0">
                    <label className="block font-bold text-[#546657] mb-1">이메일</label>
                    <input value={form.profile.email} onChange={(e) => setForm((p) => ({ ...p, profile: { ...p.profile, email: e.target.value } }))} placeholder="example@email.com" className="w-full min-w-0 p-2.5" />
                  </div>
                  <div className="sm:col-span-2 min-w-0">
                    <label className="block font-bold text-[#546657] mb-1">거주지 주소</label>
                    <input value={form.profile.address} onChange={(e) => setForm((p) => ({ ...p, profile: { ...p.profile, address: e.target.value } }))} placeholder="경기도 수원시 팔달구" className="w-full min-w-0 p-2.5" />
                  </div>
                </div>
              </div>
            )}
          </section>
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
                    <textarea rows={2} value={car.duties} onChange={(e) => updateArrayItem('careers', idx, 'duties', e.target.value)} placeholder="담당 업무 및 정량적 성과" className="w-full min-w-0 p-2.5 bg-white" />
                  </div>
                ))}
              </div>
            )}
          </section>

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
                <p className="text-[11px] text-[#546657]">직무 교육 이수, 봉사활동, 경진대회, 사이드 프로젝트 등</p>
                {form.activities.map((act, idx) => (
                  <div key={idx} className="p-3.5 bg-[#f2f6f2] rounded-2xl border border-[#d7e2d8] space-y-2 text-xs">
                    <div className="flex items-center gap-2">
                      <div className="flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input value={act.period} onChange={(e) => updateArrayItem('activities', idx, 'period', e.target.value)} placeholder="교육기간 (2023.03 ~ 2023.08)" className="w-full min-w-0 p-2.5 bg-white" />
                        <input value={act.title} onChange={(e) => updateArrayItem('activities', idx, 'title', e.target.value)} placeholder="교육명 / 대외활동명" className="w-full min-w-0 p-2.5 bg-white" />
                        <input value={act.org} onChange={(e) => updateArrayItem('activities', idx, 'org', e.target.value)} placeholder="교육기관 / 주최처" className="w-full min-w-0 p-2.5 bg-white" />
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
        <div className="xl:col-span-6 space-y-5 print:w-full print:space-y-0">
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
          {customTemplateFile ? (
            isConvertingTemplate ? (
              <div className="bg-white rounded-2xl border border-[#b5d9be] h-[600px] flex flex-col items-center justify-center gap-3 text-xs text-[#546657]">
                <Loader2 className="w-8 h-8 animate-spin text-[#2f6f44]" />
                <p className="font-extrabold text-[#162419]">기업 이력서 양식 구조를 분석하고 내 정보를 채우는 중입니다...</p>
              </div>
            ) : (
              <CustomTemplateSheet
                schema={customSchema}
                setSchema={setCustomSchema}
                fileName={customTemplateFile.name}
                photo={form.profile.photo}
                fontScale={customFontScale}
                setFontScale={setCustomFontScale}
                onReset={handleRemoveCustomTemplate}
              />
            )
          ) : (

            <div id="resume-a4-sheet" className="bg-white rounded-2xl border border-[#d7e2d8] p-6 sm:p-8 shadow-sm text-[#141517] space-y-4 print:border-0 print:shadow-none print:p-0">
              <div className="text-center border-b-2 border-[#141517] pb-2.5">
                <h1 className="text-2xl font-black tracking-[0.35em]">이 력 서</h1>
                <p className="text-xs font-bold text-[#2f6f44] mt-1">
                  지원 업체 및 분야 : {[form.profile.targetCompany, form.profile.targetRole].filter(Boolean).join(' / ') || '-'}
                </p>
              </div>

              <div className="flex border border-stone-400 text-[11px]">
                <div className="w-24 h-32 border-r border-stone-400 bg-stone-50 flex items-center justify-center shrink-0 overflow-hidden">
                  {form.profile.photo ? (
                    <img src={form.profile.photo} alt="증명사진" className="w-full h-full object-cover object-top" />
                  ) : (
                    <span className="text-[10px] text-stone-400 font-bold text-center">증명사진<br />(3×4)</span>
                  )}
                </div>
                <table className="flex-1 border-collapse table-fixed">
                  <tbody>
                    <tr className="border-b border-stone-300">
                      <th className="bg-stone-100 p-2 font-bold border-r border-stone-300 w-[16%] text-left whitespace-nowrap">이 름</th>
                      <td className="p-2 border-r border-stone-300 w-[26%] font-extrabold whitespace-nowrap">{form.profile.name || '-'}</td>
                      <th className="bg-stone-100 p-2 font-bold border-r border-stone-300 w-[18%] text-left whitespace-nowrap">생년월일</th>
                      <td className="p-2 w-[40%] whitespace-nowrap">
                        {form.profile.birth || '-'} {computedAge && <span className="text-[10px] text-stone-500">({computedAge})</span>}
                      </td>
                    </tr>
                    <tr className="border-b border-stone-300">
                      <th className="bg-stone-100 p-2 font-bold border-r border-stone-300 text-left whitespace-nowrap">휴대폰</th>
                      <td className="p-2 border-r border-stone-300 whitespace-nowrap">{form.profile.phone || '-'}</td>
                      <th className="bg-stone-100 p-2 font-bold border-r border-stone-300 text-left whitespace-nowrap">E-mail</th>
                      <td className="p-2 text-[10.5px] whitespace-nowrap overflow-hidden text-ellipsis">{form.profile.email || '-'}</td>
                    </tr>
                    <tr>
                      <th className="bg-stone-100 p-2 font-bold border-r border-stone-300 text-left whitespace-nowrap">주 소</th>
                      <td colSpan={3} className="p-2">{form.profile.address || '-'}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div className="space-y-1">
                <h3 className="text-xs font-black text-[#141517]">■ 학력사항</h3>
                <table className="w-full border-collapse border border-stone-400 text-[11px] text-center">
                  <thead>
                    <tr className="bg-stone-100">
                      <th className="border border-stone-300 p-1.5 w-[32%] whitespace-nowrap">재학기간</th>
                      <th className="border border-stone-300 p-1.5 w-[26%] whitespace-nowrap">학교명</th>
                      <th className="border border-stone-300 p-1.5 w-[28%] whitespace-nowrap">전공</th>
                      <th className="border border-stone-300 p-1.5 w-[14%] whitespace-nowrap">졸업구분</th>
                    </tr>
                  </thead>
                  <tbody>
                    {form.educations.map((e, i) => (
                      <tr key={i}>
                        <td className="border border-stone-300 p-1.5 whitespace-nowrap">
                          {e.period || '-'} <span className="text-[10px] text-stone-500">{calcDurationText(e.period)}</span>
                        </td>
                        <td className="border border-stone-300 p-1.5 font-bold whitespace-nowrap">{e.school || '-'}</td>
                        <td className="border border-stone-300 p-1.5">{e.major || '-'}</td>
                        <td className="border border-stone-300 p-1.5 whitespace-nowrap">{e.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="space-y-1">
                <h3 className="text-xs font-black text-[#141517]">■ 경력사항</h3>
                <table className="w-full border-collapse border border-stone-400 text-[11px]">
                  <thead>
                    <tr className="bg-stone-100 text-center">
                      <th className="border border-stone-300 p-1.5 w-[28%] whitespace-nowrap">근무기간</th>
                      <th className="border border-stone-300 p-1.5 w-[22%] whitespace-nowrap">회사명</th>
                      <th className="border border-stone-300 p-1.5 w-[14%] whitespace-nowrap">직위</th>
                      <th className="border border-stone-300 p-1.5 w-[36%] whitespace-nowrap">담당 업무</th>
                    </tr>
                  </thead>
                  <tbody>
                    {form.careers.map((c, i) => (
                      <tr key={i}>
                        <td className="border border-stone-300 p-1.5 text-center whitespace-nowrap">
                          {c.period || '-'} <span className="block text-[10px] text-stone-500">{calcDurationText(c.period)}</span>
                        </td>
                        <td className="border border-stone-300 p-1.5 text-center font-bold">{c.company || '-'}</td>
                        <td className="border border-stone-300 p-1.5 text-center whitespace-nowrap">{c.role || '-'}</td>
                        <td className="border border-stone-300 p-1.5 whitespace-pre-line">{c.duties || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="space-y-1">
                <h3 className="text-xs font-black text-[#141517]">■ 대외 활동 및 교육사항</h3>
                <table className="w-full border-collapse border border-stone-400 text-[11px] text-center">
                  <thead>
                    <tr className="bg-stone-100">
                      <th className="border border-stone-300 p-1.5 w-[26%] whitespace-nowrap">교육기간</th>
                      <th className="border border-stone-300 p-1.5 w-[24%] whitespace-nowrap">교육명</th>
                      <th className="border border-stone-300 p-1.5 w-[30%] whitespace-nowrap">교육내용</th>
                      <th className="border border-stone-300 p-1.5 w-[20%] whitespace-nowrap">교육기관</th>
                    </tr>
                  </thead>
                  <tbody>
                    {form.activities.map((a, i) => (
                      <tr key={i}>
                        <td className="border border-stone-300 p-1.5 whitespace-nowrap">{a.period || '-'}</td>
                        <td className="border border-stone-300 p-1.5 font-bold">{a.title || '-'}</td>
                        <td className="border border-stone-300 p-1.5 text-left">{a.content || '-'}</td>
                        <td className="border border-stone-300 p-1.5">{a.org || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="space-y-1">
                <h3 className="text-xs font-black text-[#141517]">■ 자격증 및 수상경력</h3>
                <table className="w-full border-collapse border border-stone-400 text-[11px] text-center">
                  <thead>
                    <tr className="bg-stone-100">
                      <th className="border border-stone-300 p-1.5 w-[30%] whitespace-nowrap">자격증명</th>
                      <th className="border border-stone-300 p-1.5 w-[22%] whitespace-nowrap">취득일</th>
                      <th className="border border-stone-300 p-1.5 w-[24%] whitespace-nowrap">자격증 번호</th>
                      <th className="border border-stone-300 p-1.5 w-[24%] whitespace-nowrap">발행기관</th>
                    </tr>
                  </thead>
                  <tbody>
                    {form.certificates.map((cert, i) => (
                      <tr key={i}>
                        <td className="border border-stone-300 p-1.5 font-bold">{cert.name || '-'}</td>
                        <td className="border border-stone-300 p-1.5 whitespace-nowrap">{cert.date || '-'}</td>
                        <td className="border border-stone-300 p-1.5 whitespace-nowrap">{cert.number || '-'}</td>
                        <td className="border border-stone-300 p-1.5">{cert.issuer || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="space-y-1">
                <h3 className="text-xs font-black text-[#141517]">■ 병역사항</h3>
                <table className="w-full border-collapse border border-stone-400 text-[11px] text-center">
                  <thead>
                    <tr className="bg-stone-100">
                      <th className="border border-stone-300 p-1.5 w-[28%] whitespace-nowrap">복무기간</th>
                      <th className="border border-stone-300 p-1.5 w-[18%] whitespace-nowrap">군별</th>
                      <th className="border border-stone-300 p-1.5 w-[18%] whitespace-nowrap">병종</th>
                      <th className="border border-stone-300 p-1.5 w-[18%] whitespace-nowrap">계급</th>
                      <th className="border border-stone-300 p-1.5 w-[18%] whitespace-nowrap">전역유무</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="border border-stone-300 p-1.5 whitespace-nowrap">{form.military.period || '-'}</td>
                      <td className="border border-stone-300 p-1.5 whitespace-nowrap">{form.military.branch || '-'}</td>
                      <td className="border border-stone-300 p-1.5 whitespace-nowrap">{form.military.specialty || '-'}</td>
                      <td className="border border-stone-300 p-1.5 whitespace-nowrap">{form.military.rank || '-'}</td>
                      <td className="border border-stone-300 p-1.5 font-bold whitespace-nowrap">{form.military.status || '-'}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div className="space-y-1">
                <h3 className="text-xs font-black text-[#141517]">■ 프로그램 활용 능력</h3>
                <table className="w-full border-collapse border border-stone-400 text-[11px] text-center">
                  <thead>
                    <tr className="bg-stone-100">
                      <th className="border border-stone-300 p-1.5 w-[35%] whitespace-nowrap">프로그램명</th>
                      <th className="border border-stone-300 p-1.5 w-[15%] whitespace-nowrap">수준</th>
                      <th className="border border-stone-300 p-1.5 w-[35%] whitespace-nowrap">프로그램명</th>
                      <th className="border border-stone-300 p-1.5 w-[15%] whitespace-nowrap">수준</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Array.from({ length: Math.ceil(form.programSkills.length / 2) }).map((_, rowIdx) => {
                      const left = form.programSkills[rowIdx * 2];
                      const right = form.programSkills[rowIdx * 2 + 1];
                      return (
                        <tr key={rowIdx}>
                          <td className="border border-stone-300 p-1.5 font-bold">{left?.name || '-'}</td>
                          <td className="border border-stone-300 p-1.5 whitespace-nowrap">{left?.name ? left.level : '-'}</td>
                          <td className="border border-stone-300 p-1.5 font-bold">{right?.name || '-'}</td>
                          <td className="border border-stone-300 p-1.5 whitespace-nowrap">{right?.name ? right.level : '-'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {form.summary && (
                <div className="border border-stone-400 p-2.5 text-[11px]">
                  <p className="font-bold text-[#2f6f44] mb-0.5">[핵심 역량 요약]</p>
                  <p className="whitespace-pre-line leading-relaxed text-stone-700">{form.summary}</p>
                </div>
              )}

              <div className="pt-2 text-center text-xs space-y-1">
                <p className="font-bold">위의 기재사항은 사실과 다름이 없음을 확인합니다.</p>
                <p className="font-black">작성자 : {form.profile.name || '홍길동'} (인)</p>
              </div>
            </div>
          )}
        </div>
      </div>

      {isLoadOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 print:hidden">
          <div className="bg-[#fbfdfb] w-full max-w-lg rounded-3xl border border-[#d7e2d8] shadow-2xl overflow-hidden">
            <div className="bg-[#162419] p-5 text-white flex justify-between items-center">
              <h3 className="text-sm font-black">저장된 내 이력서 불러오기</h3>
              <button type="button" onClick={() => setIsLoadOpen(false)} className="text-stone-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 max-h-96 overflow-y-auto space-y-2.5">
              {savedList.length === 0 ? (
                <p className="text-center text-xs text-[#546657] py-10">저장된 이력서가 없습니다. 작성 후 [이력서 저장]을 눌러보세요.</p>
              ) : (
                savedList.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => handleSelectSaved(item)}
                    className="p-4 bg-[#f2f6f2] hover:bg-[#e3f0e5] rounded-2xl border border-[#d7e2d8] flex justify-between items-center cursor-pointer transition"
                  >
                    <div>
                      <p className="text-sm font-black text-[#162419]">{item.title}</p>
                      <p className="text-xs text-[#546657] mt-0.5">
                        {item.profile?.name || '이름 미입력'} · {item.profile?.targetRole || '직무 미지정'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => handleDeleteSaved(e, item.id)}
                      className="p-2 text-rose-500 hover:bg-rose-100 rounded-xl cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}






