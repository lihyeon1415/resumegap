import { ArrowRight, CheckCircle2, ChevronDown, FileText, MessageSquareHeart, Sparkles, Target } from 'lucide-react';

const FLOW_ITEMS = [
  { label: '서류', note: '이력서·자소서', icon: FileText, tone: 'mint' },
  { label: '공고 분석', note: '요구조건 정리', icon: Target, tone: 'lilac' },
  { label: '면접', note: '질문·답변 연습', icon: MessageSquareHeart, tone: 'peach' },
];

export default function HeroMotionStage({ onScrollDown }) {
  const handleStageClick = () => {
    if (onScrollDown) {
      onScrollDown();
      return;
    }

    const headerHeight = document.querySelector('header')?.getBoundingClientRect().height ?? 0;
    const targetTop = Math.max(0, window.innerHeight - headerHeight);
    window.scrollTo({ top: targetTop, behavior: 'smooth' });
  };

  return (
    <section className="home-hero-stage" aria-labelledby="home-hero-title">
      <div className="home-hero-orb home-hero-orb-one" aria-hidden="true" />
      <div className="home-hero-orb home-hero-orb-two" aria-hidden="true" />
      <div className="home-hero-grid" aria-hidden="true" />

      <div className="home-hero-inner">
        <div className="home-hero-copy">
          <div className="home-hero-kicker">
            <span className="home-hero-kicker-dot" aria-hidden="true" />
            GOODVIBE AI · CAREER COACH
          </div>
          <h1 id="home-hero-title">
            채용공고부터
            <br />
            <span>면접까지</span>
            <br />
            한 흐름으로 준비하세요.
          </h1>
          <p>
            이력서·자소서 작성부터 기업 분석, AI 코칭, 모의면접까지.
            <br className="hidden sm:block" />
            하나의 공고를 기준으로 준비 과정을 한 곳에서 이어갑니다.
          </p>
          <div className="home-hero-actions">
            <button type="button" className="home-hero-primary" onClick={handleStageClick}>
              준비 과정 둘러보기
              <ArrowRight size={17} aria-hidden="true" />
            </button>
            <span className="home-hero-note">
              <CheckCircle2 size={15} aria-hidden="true" />
              회원은 작성 내용을 저장할 수 있어요
            </span>
          </div>
        </div>

        <div className="home-hero-dashboard" aria-label="굿바이브 지원 준비 대시보드 미리보기">
          <div className="home-dashboard-window">
            <div className="home-dashboard-bar">
              <div className="home-dashboard-dots" aria-hidden="true">
                <i /><i /><i />
              </div>
              <span>goodvibe / my preparation</span>
              <span className="home-dashboard-status">FLOW</span>
            </div>
            <div className="home-dashboard-content">
              <div className="home-dashboard-heading">
                <div>
                  <span>이번 지원 준비</span>
                  <strong>직무 맞춤 준비</strong>
                </div>
                <b>4 STEP</b>
              </div>
              <div className="home-dashboard-track"><span /></div>
              <div className="home-dashboard-flow">
                {FLOW_ITEMS.map((item, index) => {
                  const Icon = item.icon;
                  return (
                    <div className="home-dashboard-flow-item" key={item.label}>
                      <div className={`home-dashboard-icon ${item.tone}`}><Icon size={16} /></div>
                      <div>
                        <b>{item.label}</b>
                        <small>{item.note}</small>
                      </div>
                      {index < FLOW_ITEMS.length - 1 && <ArrowRight className="home-dashboard-arrow" size={14} aria-hidden="true" />}
                    </div>
                  );
                })}
              </div>
              <div className="home-dashboard-insight">
                <div className="home-insight-mark"><Sparkles size={15} /></div>
                <div>
                  <b>AI 코칭 준비 완료</b>
                  <small>지원 직무와 내 경험의 연결 지점을 확인해 보세요.</small>
                </div>
                <span>04</span>
              </div>
            </div>
          </div>
          <div className="home-dashboard-float home-dashboard-float-top">지원 직무에 맞춘 준비</div>
          <div className="home-dashboard-float home-dashboard-float-bottom"><span /> 실시간 저장</div>
        </div>
      </div>

      <button type="button" className="home-hero-scroll" onClick={handleStageClick} aria-label="아래 콘텐츠 보기">
        <span>서비스 살펴보기</span>
        <ChevronDown size={17} aria-hidden="true" />
      </button>
    </section>
  );
}
