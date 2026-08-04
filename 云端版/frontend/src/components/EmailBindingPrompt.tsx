'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Mail, ShieldCheck, X } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth';

export default function EmailBindingPrompt() {
  const { user, isLoggedIn, initialized, offlineSession, logout } = useAuthStore();
  const router = useRouter();
  const dismissKey = useMemo(() => user?.id ? `starwrite_email_bind_dismissed_${user.id}` : '', [user?.id]);
  const [dismissed, setDismissed] = useState(true);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [developmentCode, setDevelopmentCode] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!initialized || !isLoggedIn || !user || user.email || !dismissKey) {
      setDismissed(true);
      return;
    }
    try { setDismissed(window.sessionStorage.getItem(dismissKey) === '1'); }
    catch { setDismissed(false); }
  }, [dismissKey, initialized, isLoggedIn, user]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown(value => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  if (!initialized || !isLoggedIn || offlineSession || user?.email || dismissed) return null;

  const close = () => {
    try { window.sessionStorage.setItem(dismissKey, '1'); } catch {}
    setDismissed(true);
  };

  const requestCode = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('请输入有效的邮箱地址');
      return;
    }
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await api.requestEmailChangeCode(email.trim());
      setMessage(`验证码已发送至 ${result.maskedEmail}`);
      setDevelopmentCode(result.developmentCode || '');
      setCooldown(Number(result.resendAfter || 60));
    } catch (err: any) {
      setError(err.message || '验证码发送失败');
    } finally {
      setBusy(false);
    }
  };

  const bindEmail = async () => {
    if (!/^\d{6}$/.test(code)) { setError('请输入 6 位邮箱验证码'); return; }
    setBusy(true); setError('');
    try {
      await api.updateEmail(email.trim(), code, '');
      await logout();
      router.push('/login?emailBound=1');
    } catch (err: any) {
      setError(err.message || '邮箱绑定失败');
    } finally {
      setBusy(false);
    }
  };

  return <div className="system-modal-backdrop email-binding-backdrop" onMouseDown={close}>
    <section className="system-modal-card email-binding-card" role="dialog" aria-modal="true" aria-label="绑定安全邮箱"
      onMouseDown={event => event.stopPropagation()}>
      <header>
        <div><strong>绑定安全邮箱</strong><small>用于新设备登录验证与找回密码</small></div>
        <button type="button" onClick={close} aria-label="稍后绑定"><X size={18} /></button>
      </header>
      <div className="system-modal-body space-y-3">
        <div className="email-binding-hero"><span><Mail size={22} /></span><div><b>旧账号需要补充安全邮箱</b><p>九宫格密保已停用。绑定后可通过一次性邮箱验证码保护账号。</p></div></div>
        <label className="auth-field"><span>邮箱</span>
          <input type="email" value={email} onChange={event => { setEmail(event.target.value); setCode(''); }}
            autoComplete="email" placeholder="name@example.com" />
        </label>
        {message && <p className="auth-notice"><Mail size={15} />{message}</p>}
        {developmentCode && <p className="development-code">本地开发验证码：<b>{developmentCode}</b></p>}
        <label className="auth-field"><span>邮箱验证码</span>
          <div className="email-code-row">
            <input value={code} onChange={event => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
              inputMode="numeric" autoComplete="one-time-code" placeholder="6 位数字" />
            <button type="button" disabled={busy || cooldown > 0} onClick={requestCode}>
              {cooldown > 0 ? `${cooldown}s` : '获取验证码'}
            </button>
          </div>
        </label>
        <p className="auth-security-note"><ShieldCheck size={16} />旧账号首次绑定不需要原密码；验证新邮箱即可。绑定成功后会退出当前会话。</p>
        {error && <p className="auth-error">{error}</p>}
      </div>
      <footer><button type="button" onClick={close}>稍后绑定</button>
        <button type="button" className="primary-action" disabled={busy} onClick={bindEmail}>确认绑定</button></footer>
    </section>
  </div>;
}
