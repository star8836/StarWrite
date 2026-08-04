'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { KeyRound, Mail, ShieldCheck, X } from 'lucide-react';
import { useAuthStore } from '@/stores/auth';
import { api } from '@/lib/api';

type LoginStep = 'password' | 'email';
type ResetStep = 'account' | 'code' | 'done';

export default function LoginPage() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [emailCode, setEmailCode] = useState('');
  const [loginStep, setLoginStep] = useState<LoginStep>('password');
  const [maskedEmail, setMaskedEmail] = useState('');
  const [developmentCode, setDevelopmentCode] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetStep, setResetStep] = useState<ResetStep>('account');
  const [resetAccount, setResetAccount] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetMaskedEmail, setResetMaskedEmail] = useState('');
  const [resetDevelopmentCode, setResetDevelopmentCode] = useState('');
  const [resetError, setResetError] = useState('');
  const [resetLoading, setResetLoading] = useState(false);
  const { login } = useAuthStore();
  const router = useRouter();

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown(value => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const applyChallenge = (result: any) => {
    setLoginStep('email');
    setMaskedEmail(result.maskedEmail || '已绑定邮箱');
    setDevelopmentCode(result.developmentCode || '');
    setCooldown(Number(result.resendAfter || 60));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      const result = await login(username.trim(), password, loginStep === 'email' ? emailCode.trim() : undefined);
      if (result.verificationRequired) {
        applyChallenge(result);
        return;
      }
      router.push('/');
    } catch (err: any) {
      setError(err.message || '登录失败，请稍后重试');
    } finally {
      setLoading(false);
    }
  };

  const resendLoginCode = async () => {
    if (cooldown > 0) return;
    setLoading(true); setError('');
    try { applyChallenge(await api.requestLoginEmailCode(username.trim(), password)); }
    catch (err: any) { setError(err.message || '验证码发送失败'); }
    finally { setLoading(false); }
  };

  const requestResetCode = async () => {
    if (!resetAccount.trim()) { setResetError('请输入账号或邮箱'); return; }
    setResetLoading(true); setResetError('');
    try {
      const result = await api.requestPasswordResetEmailCode(resetAccount.trim());
      setResetMaskedEmail(result.maskedEmail);
      setResetDevelopmentCode(result.developmentCode || '');
      setResetStep('code');
    } catch (err: any) {
      setResetError(err.message || '验证码发送失败');
    } finally {
      setResetLoading(false);
    }
  };

  const resetPassword = async () => {
    if (!/^\d{6}$/.test(resetCode)) { setResetError('请输入 6 位邮箱验证码'); return; }
    if (newPassword.length < 8 || newPassword.length > 72) { setResetError('新密码长度应为 8-72 位'); return; }
    setResetLoading(true); setResetError('');
    try {
      await api.resetPasswordByEmail(resetAccount.trim(), resetCode, newPassword);
      setResetStep('done');
      setUsername(resetAccount.includes('@') ? '' : resetAccount);
      setPassword('');
    } catch (err: any) {
      setResetError(err.message || '密码重置失败');
    } finally {
      setResetLoading(false);
    }
  };

  const closeReset = () => {
    setShowResetModal(false); setResetStep('account'); setResetError('');
    setResetCode(''); setNewPassword(''); setResetDevelopmentCode('');
  };

  return (
    <>
      <div className="auth-shell max-w-sm mx-auto mt-16 animate-fade-in">
        <div className="auth-heading">
          <span><KeyRound size={22} /></span>
          <div><h1>登录 StarWrite</h1><p>继续阅读与创作</p></div>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="auth-field">
            <span>账号</span>
            <input type="text" value={username} onChange={event => { setUsername(event.target.value); setLoginStep('password'); }}
              autoComplete="username" required disabled={loginStep === 'email'} />
          </label>
          <label className="auth-field">
            <span>密码</span>
            <input type="password" value={password} onChange={event => { setPassword(event.target.value); setLoginStep('password'); }}
              autoComplete="current-password" required disabled={loginStep === 'email'} />
          </label>
          {loginStep === 'email' && <div className="email-code-panel">
            <div className="email-code-title"><Mail size={17} /><span>验证码已发送至 {maskedEmail}</span></div>
            <div className="email-code-row">
              <input value={emailCode} onChange={event => setEmailCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                inputMode="numeric" autoComplete="one-time-code" placeholder="6 位验证码" autoFocus required />
              <button type="button" disabled={cooldown > 0 || loading} onClick={resendLoginCode}>
                {cooldown > 0 ? `${cooldown}s` : '重新发送'}
              </button>
            </div>
            {developmentCode && <p className="development-code">本地开发验证码：<b>{developmentCode}</b></p>}
            <button type="button" className="email-step-back" onClick={() => { setLoginStep('password'); setEmailCode(''); setError(''); }}>
              返回修改账号或密码
            </button>
          </div>}
          {error && <p className="auth-error">{error}</p>}
          <button type="submit" disabled={loading} className="auth-primary">
            {loading ? '处理中…' : loginStep === 'email' ? '验证并登录' : '登录'}
          </button>
          <div className="auth-links">
            <Link href="/register">注册账号</Link>
            <button type="button" onClick={() => { setResetAccount(username); setShowResetModal(true); }}>忘记密码</button>
          </div>
        </form>
      </div>

      {showResetModal && <div className="system-modal-backdrop" onMouseDown={closeReset}>
        <section className="system-modal-card auth-reset-card" role="dialog" aria-modal="true" aria-label="邮箱找回密码"
          onMouseDown={event => event.stopPropagation()}>
          <header><div><strong>邮箱找回密码</strong><small>验证码只发送到账号已绑定的邮箱</small></div>
            <button type="button" onClick={closeReset} aria-label="关闭"><X size={18} /></button></header>
          {resetStep === 'account' && <div className="system-modal-body">
            <label className="auth-field"><span>账号或邮箱</span>
              <input value={resetAccount} onChange={event => setResetAccount(event.target.value)} autoComplete="username" autoFocus />
            </label>
            <p className="auth-security-note"><ShieldCheck size={16} />为防止账号枚举，无论账号是否存在，页面都会显示相同发送结果。</p>
          </div>}
          {resetStep === 'code' && <div className="system-modal-body space-y-3">
            <p className="email-code-title"><Mail size={17} />验证码已发送至 {resetMaskedEmail}</p>
            <label className="auth-field"><span>邮箱验证码</span>
              <input value={resetCode} onChange={event => setResetCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                inputMode="numeric" autoComplete="one-time-code" placeholder="6 位数字" autoFocus />
            </label>
            <label className="auth-field"><span>新密码</span>
              <input type="password" value={newPassword} onChange={event => setNewPassword(event.target.value)}
                autoComplete="new-password" minLength={8} maxLength={72} />
            </label>
            {resetDevelopmentCode && <p className="development-code">本地开发验证码：<b>{resetDevelopmentCode}</b></p>}
          </div>}
          {resetStep === 'done' && <div className="system-modal-body auth-reset-done">
            <ShieldCheck size={30} /><strong>密码已重置</strong><p>请使用新密码重新登录。</p>
          </div>}
          {resetError && <p className="auth-error system-modal-inline-error">{resetError}</p>}
          <footer>
            <button type="button" onClick={closeReset}>{resetStep === 'done' ? '返回登录' : '取消'}</button>
            {resetStep === 'account' && <button type="button" className="primary-action" disabled={resetLoading} onClick={requestResetCode}>发送验证码</button>}
            {resetStep === 'code' && <button type="button" className="primary-action" disabled={resetLoading} onClick={resetPassword}>确认重置</button>}
          </footer>
        </section>
      </div>}
    </>
  );
}
