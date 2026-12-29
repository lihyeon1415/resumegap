import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FileText, PenTool, Target, MessageSquareHeart, ArrowRight, MessageCircle, Send, X,
  CheckCircle2, ChevronDown, ChevronUp, Award, Users, TrendingUp
} from 'lucide-react';
import HeroMotionStage from '../components/HeroMotionStage';
import { apiRequest } from '../api.js';

const SERVICES = [
  {
    step: 'STEP 01',
    title: '이력서 작성',
    desc: '기존 엑셀·워드 파일을 자동 인식하고, 보유한 기업 양식(.docx)에 데이터를 그대로 삽입해 즉시 출력합니다.',
    cta: '이력서 작성 시작하기',
    path: '/resume-builder',
    icon: FileText,
    image: '/images/step1.jpg',
  },
  {
    step: 'STEP 02',
    title: '자소서 작성',
    desc: '필수 3대 항목 작성 힌트와 함께 맞춤법·문장 교정 제안을 확인하고, 원하는 항목만 골라 본문에 적용합니다.',
    cta: '자소서 코칭 받기',
    path: '/cover-letter',
    icon: PenTool,
    image: '/images/step2.jpg',
  },
  {
    step: 'STEP 03',
    title: '기업 분석',
    desc: '지원할 기업 채용공고의 자격요건·우대사항과 내 이력서를 정밀 대조해 핵심 평가 기준을 분석합니다.',
    cta: '기업 분석 시작하기',
    path: '/analyze',
    icon: Target,
    image: '/images/step3.jpg',
  },
  {
    step: 'STEP 04',
    title: 'AI 코칭',
    desc: '저장한 서류를 채용공고와 비교해 부족한 역량(Gap)과 문장별 개선 방향을 맞춤형으로 코칭합니다.',
    cta: 'AI 코칭 받기',
    path: '/feedback',
    icon: FileText,
    image: '/images/step4.jpg',
  },
  {
    step: 'FINAL',
    title: '면접 준비',
    desc: '작성한 이력서와 자기소개서, 기업 분석 결과를 바탕으로 예상질문 확인부터 모의연습, AI 답변 평가까지 마무리합니다.',
    cta: '면접 준비 시작하기',
    path: '/interview',
    icon: MessageSquareHeart,
    image: '/images/step4.jpg',
  },
];

const GUIDE_STEPS = [
  {
    num: 1,
    title: '이력서 작성',
    subtitle: '기본 정보부터 경력·자격증까지 빠르게 정리',
    details: [
      {
        title: '인적사항·학력 입력',
        desc: '지원에 필요한 기본 인적사항과 학력·자격 사항을 빠짐없이 깔끔하게 정리합니다.',
      },
      {
        title: '기존 파일 불러오기',
        desc: '미리 작성해 둔 엑셀이나 워드 이력서 파일을 불러와 내용을 바로 수정합니다.',
      },
      {
        title: '경력·활동 구조화',
        desc: '지원 직무와 맞닿은 담당 역할과 핵심 성과가 한눈에 읽히도록 정돈합니다.',
      },
    ],
  },
  {
    num: 2,
    title: '자소서 작성',
    subtitle: '문항 의도에 맞춘 초안 작성과 AI 부분 교정',
    details: [
      {
        title: '문항별 작성 힌트',
        desc: '지원 동기·성격·직무 경험 문항마다 꼭 담아야 할 핵심 포인트를 확인합니다.',
      },
      {
        title: 'AI 부분 교정',
        desc: '흐름이 어색한 문장이나 근거가 약한 단락만 골라 자연스럽게 다듬어 줍니다.',
      },
      {
        title: '분량·흐름 점검',
        desc: '제한 글자 수 기준에 맞춰 결론과 경험 사례가 분명하게 이어지도록 정리합니다.',
      },
    ],
  },
  {
    num: 3,
    title: '기업 분석',
    subtitle: '채용공고와 직무 요건에서 핵심 평가 기준 파악',
    details: [
      {
        title: '채용공고 핵심 추출',
        desc: '공고의 담당 업무와 자격요건·우대사항에서 반복 강조되는 역량을 정리합니다.',
      },
      {
        title: '직무 적합도 확인',
        desc: '지금까지 쌓은 내 경험과 기업 요구사항이 맞닿는 지점을 한눈에 비교합니다.',
      },
      {
        title: '지원 전략 정리',
        desc: '서류 작성과 면접 답변에서 우선으로 강조할 직무 핵심 키워드를 정합니다.',
      },
    ],
  },
  {
    num: 4,
    title: 'AI 코칭',
    subtitle: '내 서류와 기업 요건의 역량 갭(Gap) 집중 보완',
    details: [
      {
        title: '역량 갭 진단',
        desc: '지원 직무 기준과 내 서류를 대조해 부족하거나 빠진 경험 근거를 찾아냅니다.',
      },
      {
        title: '맞춤 피드백 제공',
        desc: '어떤 문장과 성과 수치를 보강하면 설득력이 높아지는지 구체적으로 안내합니다.',
      },
      {
        title: '서류 완성도 점검',
        desc: '수정 전과 수정 후 내용을 나란히 비교하며 제출 전 최종 완성도를 확인합니다.',
      },
    ],
  },
  {
    num: 5,
    badge: 'FINAL',
    title: '면접 준비',
    isFinal: true,
    subtitle: '예상질문 확인부터 모의연습, AI 답변 평가까지 마무리',
    details: [
      {
        title: '예상질문 확인',
        desc: '작성한 이력서·자소서와 기업 분석 결과를 바탕으로 핵심 예상질문을 확인합니다.',
      },
      {
        title: '모의연습',
        desc: '실전 면접 질문 흐름에 맞춰 제한 시간 안에 답변을 직접 말하며 연습합니다.',
      },
      {
        title: 'AI 답변 평가',
        desc: '내 답변의 논리·근거·전달력을 세밀하게 분석해 바로 고칠 개선점을 확인합니다.',
      },
    ],
  },
];

const FAQS = [
  {
    q: '기존에 작성해 둔 엑셀(.xlsx)이나 워드(.docx) 이력서도 바로 불러올 수 있나요?',
    a: '네, 불러올 수 있어요. [한글 이력서 작성]에서 엑셀(.xlsx)이나 워드(.docx) 파일을 첨부해 주세요. 확인 가능한 인적사항과 학력·경력·자격 정보가 입력란에 채워지고, 내용을 확인한 뒤 작성 화면에서 이어서 수정하시면 됩니다.',
  },
  {
    q: '자기소개서 작성 시 어떤 항목부터 써야 할지 막막할 때는 어떻게 하나요?',
    a: '처음부터 문장을 완성하려고 하지 않으셔도 괜찮아요. 자소서 코칭 화면에서 지원 동기·직무 경험·성장과정 중 하나를 고르고 [작성 힌트]를 눌러 보세요. 질문에 답하듯 경험을 정리할 수 있고, 마음에 드는 제안은 본문에 추가해 다듬을 수 있습니다.',
  },
  {
    q: 'AI가 고쳐준 자소서 문장을 제가 원하는 부분만 골라서 반영할 수 있나요?',
    a: '네, 원하는 문장만 골라 반영할 수 있어요. 교정 결과에서 제안과 수정 이유를 확인한 다음 필요한 항목만 적용해 주세요. 경험이나 수치처럼 사실에 관한 내용은 제출 전에 직접 확인하시는 게 좋습니다.',
  },
];

function RevealOnScroll({ children, delay = 0, className = '' }) {
  const ref = useRef(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
        }
      },
      { threshold: 0.14 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      style={{ transitionDelay: `${delay}ms` }}
      className={`transition-all duration-700 ease-out ${
        visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-12'
      } ${className}`}
    >
      {children}
    </div>
  );
}

function RandomRollNumber({ target, suffix = '', isLoaded }) {
  const [displayValue, setDisplayValue] = useState(0);
  const [started, setStarted] = useState(false);
  const spanRef = useRef(null);

  useEffect(() => {
    const el = spanRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setStarted(true);
          observer.disconnect();
        }
      },
      { threshold: 0.2 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!started || !isLoaded) return;

    const finalNum = Math.max(0, Number(target) || 0);
    const digits = Math.max(2, String(finalNum).length);
    const minRand = digits <= 2 ? 10 : 10 ** (digits - 1);
    const maxRand = 10 ** digits - 1;

    const durationMs = 2000;
    const startTime = performance.now();

    const timer = setInterval(() => {
      const elapsed = performance.now() - startTime;
      if (elapsed >= durationMs) {
        setDisplayValue(finalNum);
        clearInterval(timer);
        return;
      }
      const nextRand = Math.floor(Math.random() * (maxRand - minRand + 1)) + minRand;
      setDisplayValue(nextRand);
    }, 40);

    return () => clearInterval(timer);
  }, [started, isLoaded, target]);

  return (
    <span ref={spanRef} className="tabular-nums">
      {displayValue.toLocaleString('ko-KR')}
      {suffix}
    </span>
  );
}

function AutoGuidePanel() {
  const [activeIdx, setActiveIdx] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  useEffect(() => {
    if (isPaused) return;
    const timer = setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % GUIDE_STEPS.length);
    }, 3000);
    return () => clearInterval(timer);
  }, [isPaused]);

  const current = GUIDE_STEPS[activeIdx];

  return (
    <div
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      className="home-guide-panel w-full rounded-3xl border border-[#e5e7eb] bg-white px-7 py-8 md:px-12 md:py-9"
    >
      <div className="text-center">
        <p className="text-xs font-bold tracking-[0.25em] text-[#2f6f44] uppercase">
          HOW TO USE
        </p>
        <h3 className="mt-1.5 text-2xl font-black tracking-tight text-[#111111] md:text-3xl">
          굿바이브 사용 가이드
        </h3>
        <p className="mt-2 break-keep text-xs leading-relaxed text-[#52525b] md:text-sm">
          이력서 작성부터 자소서, 기업 분석, AI 코칭, 면접 준비까지 순서대로 이어가 보세요.
        </p>
      </div>

      <div className="mt-7 grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-[repeat(4,minmax(0,1fr))_auto_minmax(0,1fr)] lg:items-stretch">
        {GUIDE_STEPS.map((step, index) => {
          const isActive = index === activeIdx;
          return (
            <div key={step.title} className={step.isFinal ? 'contents' : 'flex'}>
              {step.isFinal && (
                <div
                  aria-hidden="true"
                  className="hidden lg:mx-2 lg:my-1.5 lg:block lg:w-px lg:bg-[#cbd8cd]"
                />
              )}
              <button
                type="button"
                onClick={() => setActiveIdx(index)}
                className={`flex h-[82px] w-full flex-col items-center justify-center rounded-2xl border px-4 py-4 text-center transition-colors duration-150 cursor-pointer focus:outline-none ${
                  step.isFinal ? 'col-span-2 sm:col-span-1 lg:col-span-1' : ''
                } ${
                  isActive
                    ? 'border-[#2f6f44] bg-[#2f6f44] text-white shadow-[0_12px_24px_-12px_rgba(47,111,68,0.5)]'
                    : 'border-[#e5e7eb] bg-[#f8faf8] text-[#27272a] hover:border-[#2f6f44]/50 hover:bg-[#f1f6f2]'
                }`}
              >
                <span
                  className={`block font-mono text-xs font-bold tracking-[0.15em] ${
                    isActive ? 'text-white/85' : 'text-[#2f6f44]'
                  }`}
                >
                  {step.isFinal ? step.badge : `STEP 0${step.num}`}
                </span>
                <span className="mt-1.5 block break-keep text-sm font-black tracking-tight md:text-base">
                  {step.isFinal ? step.title : `${step.num}. ${step.title}`}
                </span>
              </button>
            </div>
          );
        })}
      </div>

      <div
        key={current.num}
        className="mt-6 flex min-h-[176px] items-center rounded-2xl border border-[#dce8de] bg-[#f6faf7] px-7 py-7 md:min-h-[184px] md:px-11 md:py-6"
      >
        <div className="w-full divide-y divide-dashed divide-[#cbd8cd] md:grid md:grid-cols-3 md:divide-x md:divide-y-0 md:divide-solid md:divide-[#cbd8cd]">
          {current.details.map((item, idx) => (
            <div
              key={item.title}
              className="py-4 first:pt-0 last:pb-0 md:px-9 md:py-1 first:md:pl-0 last:md:pr-0"
            >
              <span className="font-mono text-xs font-extrabold tracking-[0.12em] text-[#2f6f44]">
                0{idx + 1}
              </span>
              <p className="mt-2 break-keep text-base font-black tracking-tight text-[#111111] md:text-lg">
                {item.title}
              </p>
              <p className="mt-2 min-h-[3rem] break-keep text-xs leading-relaxed text-[#52525b] md:text-sm">
                {item.desc}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function HomePage({ onOpenLogin, onLogin }) {
  const [openFaq, setOpenFaq] = useState(0);
  const [coachingStats, setCoachingStats] = useState({
    memberCount: 0,
    todayVisitors: 0,
    totalAiCoaching: 0,
  });
  const [statsLoaded, setStatsLoaded] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatMessages, setChatMessages] = useState([
    { role: 'assistant', content: '안녕하세요! 이력서, 자기소개서, 공고 분석, 면접 준비 중 무엇이 궁금하신가요?', mode: 'rules' },
  ]);
  const [isDarkSection, setIsDarkSection] = useState(false);
  const contentRef = useRef(null);
  const servicesSectionRef = useRef(null);

  useEffect(() => {
    const target = servicesSectionRef.current;
    if (!target) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsDarkSection(entry.isIntersecting);
      },
      {
        rootMargin: '-25% 0px -25% 0px',
        threshold: 0.05,
      }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let active = true;
    const visitKey = 'goodvibe_main_visit_tracked';
    const track = sessionStorage.getItem(visitKey) ? 0 : 1;

    apiRequest(`/stats/overview?track=${track}&path=/`)
      .then((data) => {
        if (track === 1) sessionStorage.setItem(visitKey, '1');
        if (active) {
          setCoachingStats({
            memberCount: data?.member_count ?? 0,
            todayVisitors: data?.today_visitors ?? 0,
            totalAiCoaching: data?.total_ai_coaching ?? 0,
          });
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setStatsLoaded(true);
      });

    return () => {
      active = false;
    };
  }, []);

  const sendChatMessage = async (event) => {
    event.preventDefault();
    const message = chatInput.trim();
    if (!message || chatLoading) return;
    const history = chatMessages.slice(-8).map(({ role, content }) => ({ role, content }));
    setChatMessages((current) => [...current, { role: 'user', content: message }]);
    setChatInput('');
    setChatLoading(true);
    try {
      const result = await apiRequest('/chat', { method: 'POST', body: { message, history } });
      setChatMessages((current) => [...current, { role: 'assistant', content: result.reply, mode: result.mode }]);
    } catch (error) {
      setChatMessages((current) => [
        ...current,
        { role: 'assistant', content: error.message || '챗봇에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.', mode: 'rules' },
      ]);
    } finally {
      setChatLoading(false);
    }
  };

  return (
    <div
      className={`transition-colors duration-700 ease-in-out ${
        isDarkSection ? 'bg-[#111c14]' : 'bg-transparent'
      }`}
    >
      <HeroMotionStage />

      <div
        ref={contentRef}
        className="home-content-shell w-full max-w-[1440px] mx-auto px-4 md:px-8 pt-6 md:pt-10 pb-14 space-y-32 md:space-y-36 scroll-mt-24"
      >
        <RevealOnScroll>
          <section className="home-stats-section space-y-10 md:space-y-11">
            <div className="text-center">
              <p className="text-xs font-bold tracking-[0.22em] text-[#2f6f44] uppercase">
                PROVEN PERFORMANCE
              </p>
              <h2
                className={`mt-1 text-2xl font-black tracking-[-0.03em] transition-colors duration-700 md:text-3xl ${
                  isDarkSection ? 'text-white' : 'text-[#111111]'
                }`}
              >
                굿바이브 코칭 내역
              </h2>

              <div className="mt-4 grid grid-cols-1 gap-5 md:grid-cols-3 md:gap-4">
                {/* 오늘 접속자 수 */}
                <div className="flex flex-col items-center px-2 py-1">
                  <p
                    className={`text-sm font-bold md:text-base ${
                      isDarkSection ? 'text-stone-300' : 'text-[#52525b]'
                    }`}
                  >
                    오늘 접속자 수
                  </p>
                  <div className="mt-1.5 flex items-end gap-3">
                    <TrendingUp
                      size={60}
                      className="shrink-0 text-[#2f6f44]"
                      strokeWidth={2.3}
                    />
                    <div
                      className={`flex items-baseline gap-1 tabular-nums ${
                        isDarkSection ? 'text-white' : 'text-[#111111]'
                      }`}
                    >
                      <span className="text-4xl font-black leading-[0.85] tracking-[-0.04em] md:text-5xl lg:text-[68px]">
                        <RandomRollNumber target={coachingStats.todayVisitors} suffix="" isLoaded={statsLoaded} />
                      </span>
                      <span
                        className={`text-base font-bold md:text-lg ${
                          isDarkSection ? 'text-stone-300' : 'text-[#52525b]'
                        }`}
                      >
                        명
                      </span>
                    </div>
                  </div>
                </div>

                {/* 총 회원수 */}
                <div className="flex flex-col items-center px-2 py-1">
                  <p
                    className={`text-sm font-bold md:text-base ${
                      isDarkSection ? 'text-stone-300' : 'text-[#52525b]'
                    }`}
                  >
                    총 회원수
                  </p>
                  <div className="mt-1.5 flex items-end gap-3">
                    <Users
                      size={60}
                      className="shrink-0 fill-[#2f6f44] text-[#2f6f44]"
                      strokeWidth={1.8}
                    />
                    <div
                      className={`flex items-baseline gap-1 tabular-nums ${
                        isDarkSection ? 'text-white' : 'text-[#111111]'
                      }`}
                    >
                      <span className="text-4xl font-black leading-[0.85] tracking-[-0.04em] md:text-5xl lg:text-[68px]">
                        <RandomRollNumber target={coachingStats.memberCount} suffix="" isLoaded={statsLoaded} />
                      </span>
                      <span
                        className={`text-base font-bold md:text-lg ${
                          isDarkSection ? 'text-stone-300' : 'text-[#52525b]'
                        }`}
                      >
                        명
                      </span>
                    </div>
                  </div>
                </div>

                {/* 총 AI 코칭 횟수 */}
                <div className="flex flex-col items-center px-2 py-1">
                  <p
                    className={`text-sm font-bold md:text-base ${
                      isDarkSection ? 'text-stone-300' : 'text-[#52525b]'
                    }`}
                  >
                    총 AI 코칭 횟수
                  </p>
                  <div className="mt-1.5 flex items-end gap-3">
                    <Award
                      size={60}
                      className="shrink-0 fill-[#2f6f44] text-[#2f6f44]"
                      strokeWidth={1.8}
                    />
                    <div
                      className={`flex items-baseline gap-1 tabular-nums ${
                        isDarkSection ? 'text-white' : 'text-[#111111]'
                      }`}
                    >
                      <span className="text-4xl font-black leading-[0.85] tracking-[-0.04em] md:text-5xl lg:text-[68px]">
                        <RandomRollNumber target={coachingStats.totalAiCoaching} suffix="" isLoaded={statsLoaded} />
                      </span>
                      <span
                        className={`text-base font-bold md:text-lg ${
                          isDarkSection ? 'text-stone-300' : 'text-[#52525b]'
                        }`}
                      >
                        회
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <AutoGuidePanel />
          </section>
        </RevealOnScroll>

        <section ref={servicesSectionRef} className="home-services-section w-full space-y-4 pt-6 md:pt-0 pb-4">
          <RevealOnScroll>
            <div className="text-center space-y-1 pb-2">
              <span
                className={`text-xs font-extrabold tracking-widest uppercase transition-colors duration-700 ${
                  isDarkSection ? 'text-[#86c297]' : 'text-[#2f6f44]'
                }`}
              >
                WHAT WE DO
              </span>
              <h2
                className={`break-keep text-2xl md:text-3xl font-black transition-colors duration-700 ${
                  isDarkSection ? 'text-white' : 'text-[#162419]'
                }`}
              >
                굿바이브에서 어떤 서비스를 받을 수 있나요?
              </h2>
              <p
                className={`break-keep text-xs md:text-sm transition-colors duration-700 ${
                  isDarkSection ? 'text-stone-300' : 'text-[#546657]'
                }`}
              >
                이력서 작성부터 자소서, 기업 분석, AI 코칭을 거쳐 면접 준비까지 단계별 AI 코칭 솔루션을 제공합니다.
              </p>
            </div>
          </RevealOnScroll>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-3.5 gap-y-4">
            {SERVICES.map((srv, idx) => {
              const Icon = srv.icon;
              const isInterview = srv.path === '/interview';
              return (
                <RevealOnScroll
                  key={srv.path}
                  delay={idx * 90}
                  className={isInterview ? 'lg:col-span-2' : ''}
                >
                  {isInterview ? (
                    <Link
                      to={srv.path}
                      className={`group block h-full rounded-2xl border p-2 shadow-xs hover:shadow-xl transition-all duration-500 ${
                        isDarkSection
                          ? 'bg-[#1a2b1f] hover:bg-[#223829] border-[#2f6f44]/50 hover:border-[#86c297]'
                          : 'bg-[#f4f7f4] hover:bg-[#eaf2eb] border-[#d7e2d8] hover:border-[#2f6f44]'
                      }`}
                    >
                      <div className="flex flex-col lg:flex-row items-stretch rounded-xl overflow-hidden bg-white border border-[#e3f0e5] lg:h-40">
                        <div className="lg:w-6/12 px-6 py-3.5 flex flex-col justify-between bg-white text-left">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <div className="w-7 h-7 bg-[#2f6f44] text-white rounded-lg flex items-center justify-center shrink-0">
                                <Icon className="w-3.5 h-3.5" />
                              </div>
                              <span className="font-mono text-[11px] font-extrabold text-[#2f6f44]">
                                {srv.step}
                              </span>
                            </div>
                            <h3 className="break-keep text-base font-black text-[#162419]">
                              {srv.title}
                            </h3>
                            <p className="w-full break-keep text-xs text-[#546657] leading-relaxed">
                              작성한 이력서와 자기소개서, 기업 분석 결과를 바탕으로
                              <br />
                              예상질문 확인부터 모의연습, AI 답변 평가까지 마무리합니다.
                            </p>
                          </div>

                          <div className="flex w-full items-center justify-between gap-2 pt-1.5">
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-[#26392b]">
                              <span className="rounded-md bg-[#eef5ef] px-2 py-0.5 text-[#2f6f44]">
                                01 예상질문 확인
                              </span>
                              <ArrowRight className="w-3 h-3 text-[#8fa393]" aria-hidden="true" />
                              <span className="rounded-md bg-[#eef5ef] px-2 py-0.5 text-[#2f6f44]">
                                02 모의연습
                              </span>
                              <ArrowRight className="w-3 h-3 text-[#8fa393]" aria-hidden="true" />
                              <span className="rounded-md bg-[#eef5ef] px-2 py-0.5 text-[#2f6f44]">
                                03 AI 답변 평가
                              </span>
                            </div>

                            <span className="inline-flex shrink-0 items-center gap-1 text-xs font-extrabold text-[#2f6f44] group-hover:translate-x-1 transition-transform">
                              <span>{srv.cta}</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </span>
                          </div>
                        </div>

                        <div className="h-36 lg:h-auto lg:w-6/12 overflow-hidden bg-[#e3f0e5]">
                          <img
                            src="/images/step5.jpg"
                            alt={srv.title}
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-cover object-[50%_calc(50%+35px)] group-hover:scale-105 transition-transform duration-500"
                          />
                        </div>
                      </div>
                    </Link>
                  ) : (
                    <Link
                      to={srv.path}
                      className={`group block h-full rounded-2xl border p-2 shadow-xs hover:shadow-xl transition-all duration-500 ${
                        isDarkSection
                          ? 'bg-[#1a2b1f] hover:bg-[#223829] border-[#2f6f44]/50 hover:border-[#86c297]'
                          : 'bg-[#f4f7f4] hover:bg-[#eaf2eb] border-[#d7e2d8] hover:border-[#2f6f44]'
                      }`}
                    >
                      <div className="flex flex-col lg:flex-row items-stretch rounded-xl overflow-hidden bg-white border border-[#e3f0e5] lg:h-40">
                        <div className="lg:w-5/12 px-5 py-3 flex flex-col justify-between bg-white">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <div className="w-7 h-7 bg-[#2f6f44] text-white rounded-lg flex items-center justify-center shrink-0">
                                <Icon className="w-3.5 h-3.5" />
                              </div>
                              <span className="text-[11px] font-extrabold text-[#2f6f44]">
                                {srv.step}
                              </span>
                            </div>
                            <h3 className="break-keep text-base font-black text-[#162419]">
                              {srv.title}
                            </h3>
                            <p className="break-keep text-xs text-[#546657] leading-relaxed line-clamp-2">
                              {srv.desc}
                            </p>
                          </div>
                          <span className="inline-flex items-center gap-1 text-xs font-extrabold text-[#2f6f44] group-hover:translate-x-1 transition-transform pt-1">
                            <span>{srv.cta}</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </span>
                        </div>
                        <div className="h-36 lg:h-auto lg:w-7/12 overflow-hidden bg-[#e3f0e5]">
                          <img
                            src={srv.image}
                            alt={srv.title}
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                          />
                        </div>
                      </div>
                    </Link>
                  )}
                </RevealOnScroll>
              );
            })}
          </div>
        </section>

        {/* FAQ */}
        <section className="home-faq-section max-w-4xl mx-auto space-y-5 rounded-3xl border border-[#d7e2d8] bg-[#fbfdfb] p-6 shadow-xs md:p-8">
          <div className="text-center space-y-1">
            <span className="text-xs font-extrabold text-[#2f6f44] tracking-widest uppercase">FAQ</span>
            <h2 className="text-2xl font-black text-[#162419]">자주 묻는 질문</h2>
          </div>

          <div className="space-y-2.5">
            {FAQS.map((faq, idx) => {
              const opened = openFaq === idx;
              return (
                <div key={idx} className="bg-[#fbfdfb] rounded-2xl border border-[#d7e2d8] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(opened ? -1 : idx)}
                    className="w-full p-4 flex justify-between items-center text-left font-extrabold text-sm text-[#162419] cursor-pointer"
                  >
                    <span>Q. {faq.q}</span>
                    {opened ? <ChevronUp className="w-4 h-4 text-[#2f6f44] shrink-0" /> : <ChevronDown className="w-4 h-4 text-[#546657] shrink-0" />}
                  </button>
                  {opened && (
                    <div className="px-4 pb-4 pt-2 text-xs text-[#546657] leading-relaxed border-t border-[#e3f0e5]">
                      {faq.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* 하단 CTA 배너 */}
        <section className="home-cta-section max-w-6xl mx-auto bg-[#162419] text-white rounded-3xl p-7 md:p-10 flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="space-y-1.5 text-center md:text-left">
            <h2 className="text-xl md:text-2xl font-black">고민하지 말고, 굿바이브와 함께 지금 시작하세요.</h2>
            <p className="text-xs text-[#b5d9be]">로그인하시면 작성 중인 이력서와 자기소개서를 언제든 이어서 관리할 수 있습니다.</p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            <button
              type="button"
              onClick={onOpenLogin || onLogin}
              className="px-6 py-3 bg-white text-[#162419] hover:bg-[#e3f0e5] rounded-xl text-xs font-extrabold transition cursor-pointer"
            >
              로그인하고 시작하기
            </button>
            <Link
              to="/resume-builder"
              className="px-6 py-3 bg-[#2f6f44] hover:bg-[#3a8553] text-white rounded-xl text-xs font-extrabold transition"
            >
              이력서 바로 작성
            </Link>
          </div>
        </section>
      </div>

      {/* 우측 하단 챗봇 */}
      <div className="fixed bottom-6 right-6 z-50 flex flex-col items-end gap-3">
        {chatOpen && (
          <div className="w-[340px] sm:w-[380px] bg-[#fbfdfb] rounded-3xl border border-[#d7e2d8] shadow-2xl overflow-hidden flex flex-col">
            <div className="bg-[#162419] px-5 py-4 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="p-2 bg-[#2f6f44] rounded-xl">
                  <MessageCircle className="w-4 h-4 text-white" />
                </span>
                <div>
                  <h3 className="text-sm font-black">굿바이브 AI 챗봇</h3>
                  <p className="text-[11px] text-[#86c297]">이력서 · 자소서 · 공고 분석 · 면접 질문</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setChatOpen(false)}
                className="p-1.5 text-stone-300 hover:text-white rounded-lg transition cursor-pointer"
                aria-label="챗봇 닫기"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 h-80 overflow-y-auto space-y-3 bg-[#f2f6f2] text-xs">
              {chatMessages.map((msg, idx) => (
                <div
                  key={idx}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[82%] px-3.5 py-2.5 rounded-2xl leading-relaxed whitespace-pre-line ${
                      msg.role === 'user'
                        ? 'bg-[#2f6f44] text-white font-medium rounded-br-sm'
                        : 'bg-white text-[#162419] border border-[#d7e2d8] rounded-bl-sm shadow-2xs'
                    }`}
                  >
                    {msg.content}
                  </div>
                </div>
              ))}
              {chatLoading && (
                <div className="flex justify-start">
                  <div className="px-3.5 py-2.5 rounded-2xl bg-white text-[#546657] border border-[#d7e2d8] text-xs flex items-center gap-2">
                    <div className="chat-dots">
                      <div className="chat-dot" />
                      <div className="chat-dot" />
                      <div className="chat-dot" />
                    </div>
                  </div>
                </div>
              )}
            </div>

            <form
              onSubmit={sendChatMessage}
              className="p-3 bg-white border-t border-[#d7e2d8] flex items-center gap-2"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="질문을 입력하세요..."
                className="flex-1 px-3.5 py-2 text-xs bg-[#f2f6f2] rounded-xl focus:outline-none"
              />
              <button
                type="submit"
                disabled={chatLoading || !chatInput.trim()}
                className="p-2.5 bg-[#2f6f44] hover:bg-[#245735] disabled:bg-stone-300 text-white rounded-xl transition cursor-pointer"
                aria-label="전송"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        )}

        <button
          type="button"
          onClick={() => setChatOpen((prev) => !prev)}
          aria-label={chatOpen ? '챗봇 닫기' : 'AI 챗봇 열기'}
          className="group relative inline-flex items-center justify-center !p-0 !bg-transparent !border-0 !shadow-none hover:scale-110 transition-transform duration-300 cursor-pointer"
        >
          {chatOpen ? (
            <div className="w-14 h-14 rounded-full bg-[#2f6f44] flex items-center justify-center shadow-lg">
              <X strokeWidth={2.5} className="w-7 h-7 text-white" />
            </div>
          ) : (
            <div className="relative flex h-14 w-14 items-center justify-center rounded-full bg-[#07866a] text-white shadow-lg ring-4 ring-white/80 transition-colors group-hover:bg-[#067257]" aria-hidden="true">
              <MessageCircle className="h-7 w-7 stroke-[2.4] text-white" />
            </div>
          )}
        </button>
      </div>
    </div>
  );
}
