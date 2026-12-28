import { useState } from 'react';
import { ArrowRight, Lock, Mail, UserRound, X } from 'lucide-react';
import { apiRequest } from '../api.js';

export default function LoginModal({ isOpen, onClose, onAuthenticated }) {
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', username: '', identifier: localStorage.getItem('resumegap_remembered_identifier') || '', email: '', password: '' });
  const [rememberLogin, setRememberLogin] = useState(true);
  const [recoveryType, setRecoveryType] = useState('username');
  const [recoveryValue, setRecoveryValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  if (!isOpen) return null;

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const signup = mode === 'signup';
      if (mode === 'recovery') {
        const result = await apiRequest(recoveryType === 'username' ? '/auth/recovery/username' : '/auth/password-reset/request', {
          method: 'POST',
          body: recoveryType === 'username' ? { email: recoveryValue.trim() } : { identifier: recoveryValue.trim() },
        });
        setNotice(result.message || '입력한 정보가 등록되어 있다면 안내 메일을 발송했습니다.');
        return;
      }
      const session = await apiRequest(signup ? '/auth/register' : '/auth/login', {
        method: 'POST',
        body: signup
          ? { name: form.name.trim(), username: form.username.trim(), email: form.email.trim(), password: form.password }
          : { identifier: form.identifier.trim(), password: form.password },
      });
      if (!signup && rememberLogin) {
        localStorage.setItem('resumegap_remembered_identifier', form.identifier.trim());
      } else if (!signup) {
        localStorage.removeItem('resumegap_remembered_identifier');
      }
      if (signup) setMode('login');
      onAuthenticated({ ...session, rememberMe: signup || rememberLogin });
      onClose();
    } catch (requestError) {
      setError(requestError.message || '로그인 요청을 처리하지 못했습니다.');
    } finally {
      setBusy(false);
    }
  };

  const isReadyToSubmit = mode === 'recovery'
    ? recoveryValue.trim().length > 0
    : mode === 'signup'
      ? Boolean(form.name.trim() && form.username.trim().length >= 4 && form.email.trim() && form.password.length >= 1)
      : Boolean(form.identifier.trim() && form.password.length >= 1);

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="login-modal-title" className="bg-white w-full max-w-lg rounded-3xl shadow-2xl overflow-hidden">
          <div className="login-header-gradient p-6 text-white flex justify-between items-start">
            <div>{mode === 'login' ? <section aria-label="로그인 혜택"><h2 className="flex items-center gap-2 text-2xl font-extrabold text-white"><img src="/logo2.png" alt="" className="h-6 w-auto" />로그인 혜택</h2><div className="relative mt-2 grid grid-cols-2 gap-14 text-xs leading-5 text-emerald-100"><span aria-hidden="true" className="absolute left-1/2 top-0 h-full w-px -translate-x-1/2 rotate-12 bg-white/40" /><div><b className="block text-sm text-white">자료 저장</b><span className="whitespace-nowrap">이력서·자소서·기업·모의 면접 데이터</span></div><div><b className="block text-sm text-white">AI 코칭</b><span className="whitespace-nowrap">공고 맞춤 이력서·자소서 분석</span></div></div></section> : <><p className="flex items-center gap-2 text-2xl font-extrabold text-white"><img src="/logo2.png" alt="" className="h-6 w-auto" />{mode === 'signup' ? '회원가입' : '아이디/비밀번호 찾기'}</p><p className="mt-2 text-xs leading-5 text-emerald-100">{mode === 'signup' ? '계정을 만들고 준비 자료를 저장하세요.' : '등록한 이메일로 계정 안내를 받아보세요.'}</p></>}</div>
          <button type="button" onClick={onClose} aria-label="닫기" className="p-1.5 text-emerald-100 hover:text-white rounded-lg"><X className="w-5 h-5" /></button>
        </div>
        <form onSubmit={submit} className="p-6 space-y-4 text-xs">
          {error && <p role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700">{error}</p>}
          {notice && mode === 'recovery' && <p role="status" className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800">{notice}</p>}
          {mode === 'recovery' && <>
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#f2f6f2] p-1">
              <button type="button" onClick={() => { setRecoveryType('username'); setRecoveryValue(''); setNotice(''); setError(''); }} className={`rounded-lg px-3 py-2.5 font-bold ${recoveryType === 'username' ? 'bg-white text-[#245735] shadow-sm' : 'text-[#718174]'}`}>아이디 찾기</button>
              <button type="button" onClick={() => { setRecoveryType('password'); setRecoveryValue(''); setNotice(''); setError(''); }} className={`rounded-lg px-3 py-2.5 font-bold ${recoveryType === 'password' ? 'bg-white text-[#245735] shadow-sm' : 'text-[#718174]'}`}>비밀번호 재설정</button>
            </div>
            <label className="block font-bold text-[#3d4f40]">{recoveryType === 'username' ? '가입 이메일' : '아이디 또는 이메일'}<div className="relative mt-1"><Mail className="w-4 h-4 absolute left-3 top-3 text-[#546657]" /><input required type={recoveryType === 'username' ? 'email' : 'text'} maxLength={254} value={recoveryValue} onChange={(event) => { setRecoveryValue(event.target.value); setNotice(''); }} placeholder={recoveryType === 'username' ? '가입할 때 사용한 이메일' : '아이디 또는 이메일'} className="w-full pl-9 pr-3 py-3 bg-[#f2f6f2] rounded-xl border border-[#d7e2d8]" /></div></label>
            <p className="text-[11px] leading-5 text-[#718174]">{recoveryType === 'username' ? '아이디 안내를 가입 이메일로 보내드립니다.' : '비밀번호 재설정 링크를 가입 이메일로 보내드립니다.'}</p>
          </>}
          {mode === 'signup' && <>
            <label className="block font-bold text-[#3d4f40]">이름<div className="relative mt-1"><UserRound className="w-4 h-4 absolute left-3 top-3 text-[#546657]" /><input required maxLength={100} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="홍길동" className="w-full pl-9 pr-3 py-3 bg-[#f2f6f2] rounded-xl border border-[#d7e2d8]" /></div></label>
            <label className="block font-bold text-[#3d4f40]">아이디<div className="relative mt-1"><UserRound className="w-4 h-4 absolute left-3 top-3 text-[#546657]" /><input required minLength={4} maxLength={30} pattern="[A-Za-z0-9._-]+" value={form.username} onChange={(event) => setForm({ ...form, username: event.target.value })} placeholder="영문·숫자 4자 이상" className="w-full pl-9 pr-3 py-3 bg-[#f2f6f2] rounded-xl border border-[#d7e2d8]" /></div></label>
            <label className="block font-bold text-[#3d4f40]">이메일<div className="relative mt-1"><Mail className="w-4 h-4 absolute left-3 top-3 text-[#546657]" /><input required type="email" maxLength={254} value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} placeholder="example@email.com" className="w-full pl-9 pr-3 py-3 bg-[#f2f6f2] rounded-xl border border-[#d7e2d8]" /></div></label>
          </>}
          {mode === 'login' && <label className="block font-bold text-[#3d4f40]">아이디 또는 이메일<div className="relative mt-1"><Mail className="w-4 h-4 absolute left-3 top-3 text-[#546657]" /><input required value={form.identifier} onChange={(event) => setForm({ ...form, identifier: event.target.value })} placeholder="아이디 또는 이메일" className="w-full pl-9 pr-3 py-3 bg-[#f2f6f2] rounded-xl border border-[#d7e2d8]" /></div></label>}
          {mode !== 'recovery' && <label className="block font-bold text-[#3d4f40]">비밀번호<div className="relative mt-1"><Lock className="w-4 h-4 absolute left-3 top-3 text-[#546657]" /><input required minLength={mode === 'signup' ? 10 : 1} maxLength={200} type="password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} placeholder={mode === 'signup' ? '10자 이상' : '비밀번호'} className="w-full pl-9 pr-3 py-3 bg-[#f2f6f2] rounded-xl border border-[#d7e2d8]" /></div></label>}
          {mode === 'login' && <div className="space-y-1.5">
            <label className="inline-flex items-center gap-2 font-semibold text-[#52675a]">
              <input type="checkbox" checked={rememberLogin} onChange={(event) => setRememberLogin(event.target.checked)} className="h-4 w-4 accent-[#16845d]" />
              아이디 저장 및 로그인 유지
            </label>
            <p className="text-[11px] leading-4 text-[#718174]">체크하면 이 기기에 아이디와 로그인 상태를 저장합니다. 비밀번호는 보안상 저장하지 않습니다.</p>
          </div>}
          <button disabled={busy} type="submit" className={`login-button-glow ${isReadyToSubmit ? 'is-ready text-white hover:bg-[#245735]' : 'text-[#2f6f44] hover:bg-[#f2f6f2]'} bg-white border border-[#b5d9be] w-full py-3 disabled:opacity-60 cursor-pointer disabled:cursor-not-allowed rounded-xl font-extrabold transition-colors duration-500 ease-in-out`}><span className="relative z-10 flex items-center justify-center gap-1.5">{busy ? '처리 중…' : mode === 'signup' ? '회원가입' : mode === 'recovery' ? '이메일로 안내 받기' : '로그인'} <ArrowRight className="w-4 h-4" /></span></button>
          <div className="flex justify-center gap-3 pt-2 border-t border-[#e3f0e5] text-[#546657] font-bold">
            {mode === 'login' ? <>
              <button type="button" onClick={() => { setMode('signup'); setError(''); setNotice(''); }} className="cursor-pointer transition-colors hover:text-[#162419]">회원가입</button>
              <span aria-hidden="true">·</span>
              <button type="button" onClick={() => { setMode('recovery'); setError(''); setNotice(''); }} className="cursor-pointer transition-colors hover:text-[#162419]">아이디/비밀번호 찾기</button>
            </> : <button type="button" onClick={() => { setMode('login'); setError(''); setNotice(''); }} className="cursor-pointer transition-colors hover:text-[#162419]">로그인으로 돌아가기</button>}
          </div>
        </form>
      </section>
    </div>
  );
}
