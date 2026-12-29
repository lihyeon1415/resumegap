import { Fragment, lazy, Suspense, useState, useEffect, useLayoutEffect, useRef } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Link, useLocation, useNavigate } from 'react-router-dom';
import {
  FileText, PenTool, Target, MessageSquareHeart, Hand,
  CheckCircle2, Compass, LogIn, LogOut, User
} from 'lucide-react';
import './App.css';
import { CareerContext, useCareer } from './CareerContext.js';
export { useCareer };
import { apiRequest, clearSession, getAccessToken, saveSession, TOKEN_KEY, authChannel } from './api.js';
const MyPage = lazy(() => import('./pages/MyPage.jsx'));
const LoginModal = lazy(() => import('./components/LoginModal.jsx'));
const HomePage = lazy(() => import('./pages/HomePage.jsx'));
const ResumeBuilderPage = lazy(() => import('./pages/ResumeBuilderPage.jsx'));
const CoverLetterPage = lazy(() => import('./pages/CoverLetterPage.jsx'));
const AnalyzePage = lazy(() => import('./pages/AnalyzePage.jsx'));
const ReportPage = lazy(() => import('./components/ReportPage.jsx'));
const FeedbackPage = lazy(() => import('./pages/FeedbackPage.jsx'));
const InterviewPage = lazy(() => import('./pages/InterviewPage.jsx'));
const InterviewQuestionsPage = lazy(() => import('./pages/InterviewQuestionsPage.jsx'));
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage.jsx'));


function NavLayout({ children, toast, user, onOpenLogin, onLogout }) {
  const location = useLocation();
  const isHome = location.pathname === '/';
  const isInterview = location.pathname.startsWith('/interview');
  const routeKey = location.pathname.split('/').filter(Boolean)[0] || 'home';
  const [scrolled, setScrolled] = useState(false);
  const mainNavigationRef = useRef(null);

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 60);
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [location.pathname]);

  useLayoutEffect(() => {
    const header = mainNavigationRef.current;
    if (!header) return undefined;
    const updateHeight = () => {
      document.documentElement.style.setProperty('--main-navigation-height', `${header.getBoundingClientRect().height}px`);
    };
    updateHeight();
    const observer = new ResizeObserver(updateHeight);
    observer.observe(header);
    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty('--main-navigation-height');
    };
  }, []);

  const showHeader = !isHome || scrolled;

  const menus = [
    { path: '/resume-builder', label: '이력서 작성', icon: FileText },
    { path: '/cover-letter', label: '자소서 작성', icon: PenTool },
    { path: '/analyze', label: '기업 분석', icon: Compass },
    { path: '/feedback', label: 'AI 코칭', icon: FileText },
    { path: '/interview', label: '모의 면접', icon: MessageSquareHeart },
  ];

  const handleConfirmLogout = () => {
    if (window.confirm('로그아웃 하시겠습니까?')) {
      onLogout();
    }
  };

  return (
    <div className="min-h-screen bg-[#EEF2EE] text-[#162419] relative">
      {/* 메인 페이지 최상단에서는 우측 하단 챗봇 위젯을 숨기고, 스크롤 시 등장시킴 */}
      {!showHeader && (
        <style>{`
          button.fixed.bottom-6.right-6,
          div.fixed.bottom-6.right-6,
          a.fixed.bottom-6.right-6,
          button.fixed.bottom-5.right-5,
          div.fixed.bottom-5.right-5,
          [class*="chat" i][class*="fixed" i],
          [id*="chat" i] {
            opacity: 0 !important;
            pointer-events: none !important;
            transform: translateY(20px) scale(0.8) !important;
            transition: all 0.3s ease !important;
          }
        `}</style>
      )}

      {/* 상단 고정 헤더 */}
      <header
        ref={mainNavigationRef}
        className={`main-navigation-header fixed top-0 left-0 right-0 z-40 bg-[#FBFDFB]/95 backdrop-blur-md border-b border-[#D7E2D8] transition-all duration-300 print:hidden ${
          showHeader ? 'translate-y-0 opacity-100 shadow-xs' : '-translate-y-full opacity-0 pointer-events-none'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 md:px-6 py-5">
          {/* 메인 줄: 좌측 로고 + 중앙 5대 네비게이션 + 우측(비로그인: 로그인 버튼 / 로그인: 마이페이지|로그아웃) */}
          <div className="flex justify-between items-center gap-4">
            <Link to="/" className="flex items-center gap-2.5 font-extrabold text-2xl text-[#162419] shrink-0">
              <img src="/logo.png" alt="로고" width="200" height="100" />
            </Link>

            <nav className="flex min-w-0 max-w-full items-center justify-center gap-1 overflow-x-auto xl:gap-2">
              {menus.map((m, index) => {
                const Icon = m.icon;
                const active = location.pathname.startsWith(m.path);
                return (
                  <Fragment key={m.path}>
                    <Link
                      to={m.path}
                      className={`flex min-h-12 w-[7.5rem] shrink-0 items-center justify-center gap-1.5 rounded-lg text-sm leading-tight text-center whitespace-nowrap transition-all duration-200 ${
                        active
                          ? 'text-[#2F6F44] font-black'
                          : 'text-[#546657] font-bold hover:-translate-y-0.5 hover:text-[#162419] hover:font-extrabold'
                      }`}
                      style={{ border: active ? '2px solid #2F6F44' : '2px solid transparent' }}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{m.label}</span>
                    </Link>
                    {index === menus.length - 2 && <span aria-hidden="true" className="mx-2 h-5 w-[1.5px] shrink-0 rotate-[18deg] rounded-full bg-[#9db8a6] xl:mx-3" />}
                  </Fragment>
                );
              })}
            </nav>

            <div className="shrink-0 flex justify-end">
              {user ? (
                <div className="flex flex-col items-end gap-2.5">
                  <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#162419] select-none">
                    <User className="w-3.5 h-3.5 text-[#2F6F44]" />
                    <span>{user.name}님</span>
                  </span>
                  <div className="flex items-center gap-2.5 text-xs font-bold text-[#546657]">
                    <Link
                      to="/mypage"
                      className={`rounded-md px-2 py-1 transition ${
                        location.pathname.startsWith('/mypage')
                          ? 'bg-[#2F6F44] text-white font-extrabold'
                          : 'hover:text-[#2F6F44] hover:font-extrabold'
                      }`}
                    >
                      마이페이지
                    </Link>
                    <span className="text-[#d7e2d8]">|</span>
                    <button
                      type="button"
                      onClick={handleConfirmLogout}
                      className="hover:text-rose-600 hover:font-extrabold transition cursor-pointer"
                    >
                      로그아웃
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={onOpenLogin}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#2F6F44] hover:bg-[#162419] text-white rounded-xl text-xs font-extrabold shadow-xs transition cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>로그인</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className={`${isHome ? 'site-main site-main-home w-full' : `site-main site-main-inner route-${routeKey} max-w-7xl mx-auto px-4 md:px-6 pt-40 pb-8`} print:p-0`} style={isInterview ? { paddingTop: '10rem', paddingBottom: 0 } : undefined}>
        {children}
      </main>

      {toast && (
        <div className="site-global-toast fixed bottom-6 right-6 z-50 flex items-center gap-2.5 bg-[#162419] text-white px-5 py-3.5 rounded-2xl shadow-xl border border-[#2F6F44] text-xs font-bold print:hidden" role="status" aria-live="polite">
          <CheckCircle2 className="w-4 h-4 text-[#86C297] shrink-0" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}

function AppContent() {
  const navigate = useNavigate();
  const location = useLocation();
  const [toast, setToast] = useState('');
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(() => Boolean(getAccessToken()));
  const [authRetryKey, setAuthRetryKey] = useState(0);
  const [authError, setAuthError] = useState('');
  const [isLoginOpen, setIsLoginOpen] = useState(false);

  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  const [sharedData, setSharedData] = useState({
    candidateName: '',
    targetPosition: '',
    targetCompany: '',
    projectDesc: '',
  });

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2500);
  };

  useEffect(() => {
    const controller = new AbortController();
    if (!getAccessToken()) return () => controller.abort();
    apiRequest('/auth/me', { signal: controller.signal })
      .then((profile) => {
        setAuthError('');
        setUser(profile);
        setSharedData((prev) => ({ ...prev, candidateName: profile.name }));
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        if (error.status === 401 || error.status === 403) {
          clearSession();
          setUser(null);
          setAuthError('로그인 세션이 만료되었습니다. 다시 로그인해 주세요.');
        } else {
          setAuthError(`로그인 상태를 확인하지 못했습니다. 서버 연결을 확인한 뒤 다시 시도해 주세요. (${error.message})`);
        }
      })
      .finally(() => { if (!controller.signal.aborted) setAuthLoading(false); });
    return () => controller.abort();
  }, [authRetryKey]);

  useEffect(() => {
    const syncSessionAcrossTabs = (event) => {
      if (event.key !== TOKEN_KEY) return;
      if (event.newValue) {
        setAuthError('');
        setAuthLoading(true);
        setAuthRetryKey((current) => current + 1);
      } else {
        setUser(null);
        setAuthError('');
        setAuthLoading(false);
        if (location.pathname === '/mypage') navigate('/');
      }
    };
    window.addEventListener('storage', syncSessionAcrossTabs);
    return () => window.removeEventListener('storage', syncSessionAcrossTabs);
  }, [location.pathname, navigate]);

  useEffect(() => {
    const handleAuthBroadcast = (event) => {
      const { type, token, rememberMe } = event.data || {};
      if (type === 'LOGOUT') {
        sessionStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(TOKEN_KEY);
        setUser(null);
        setAuthError('');
        setAuthLoading(false);
        if (location.pathname === '/mypage') navigate('/');
      } else if (type === 'LOGIN' && token) {
        const currentToken = getAccessToken();
        if (currentToken !== token) {
          const storage = rememberMe ? localStorage : sessionStorage;
          const otherStorage = rememberMe ? sessionStorage : localStorage;
          otherStorage.removeItem(TOKEN_KEY);
          storage.setItem(TOKEN_KEY, token);
          setAuthError('');
          setAuthLoading(true);
          setAuthRetryKey((current) => current + 1);
        }
      }
    };
    if (authChannel) {
      authChannel.addEventListener('message', handleAuthBroadcast);
      return () => authChannel.removeEventListener('message', handleAuthBroadcast);
    }
  }, [location.pathname, navigate]);

  const handleAuthenticated = (session) => {
    saveSession(session);
    setAuthError('');
    setAuthLoading(false);
    setUser(session.user);
    setSharedData((prev) => ({ ...prev, candidateName: session.user.name }));
    showToast(`${session.user.name}님 환영합니다!`);
  };

  const handleLogout = async () => {
    try { await apiRequest('/auth/logout', { method: 'POST' }); } catch { /* Clear local state when the API is unavailable. */ }
    clearSession();
    setAuthError('');
    setUser(null);
    showToast('로그아웃 되었습니다.');
  };

  const handleReauth = () => {
    clearSession();
    setAuthError('');
    setUser(null);
    setIsLoginOpen(true);
  };

  return (
    <CareerContext.Provider value={{ sharedData, setSharedData, showToast, user }}>
      <NavLayout
          toast={toast}
          user={user}
          onOpenLogin={() => setIsLoginOpen(true)}
          onLogout={handleLogout}
        >
          <Suspense fallback={<div className="account-loading loading-shell">화면을 불러오는 중…</div>}>
          <Routes>
            <Route path="/" element={<HomePage onOpenLogin={() => setIsLoginOpen(true)} />} />
            <Route path="/mypage" element={authLoading ? <div className="account-loading loading-shell">계정 정보를 확인하고 있어요…</div> : user ? <MyPage user={user} onUserUpdate={setUser} onReauth={handleReauth} /> : authError && getAccessToken() ? <div className="account-loading" role="alert"><p>{authError}</p><button type="button" className="button button-primary button-small" onClick={() => { setAuthError(''); setAuthLoading(true); setAuthRetryKey((current) => current + 1); }}>다시 확인</button></div> : <Navigate to="/" replace />} />
            <Route path="/resume-builder" element={<ResumeBuilderPage />} />
            <Route path="/cover-letter" element={<CoverLetterPage />} />
            <Route path="/analyze" element={<AnalyzePage user={user} onLogin={() => setIsLoginOpen(true)} />} />
            <Route path="/feedback" element={<FeedbackPage user={user} authLoading={authLoading} onLogin={() => setIsLoginOpen(true)} />} />
            <Route path="/report/:id" element={<ReportPage />} />
            <Route path="/interview" element={<InterviewPage user={user} onLogin={() => setIsLoginOpen(true)} />} />
            <Route path="/interview/questions" element={<InterviewQuestionsPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          </Suspense>
      </NavLayout>

        <Suspense fallback={isLoginOpen ? <div className="fixed inset-0 z-50 bg-black/30" aria-label="로그인 화면을 불러오는 중" /> : null}>
          <LoginModal
            isOpen={isLoginOpen}
            onClose={() => setIsLoginOpen(false)}
            onAuthenticated={handleAuthenticated}
          />
        </Suspense>
    </CareerContext.Provider>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppContent />
    </BrowserRouter>
  );
}
