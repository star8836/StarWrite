'use client';

import { ChangeEvent, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Camera, Mail, ShieldCheck, X } from 'lucide-react';
import { useAuthStore } from '@/stores/auth';
import { api } from '@/lib/api';
import ImageCropper from '@/components/ImageCropper';

export default function RegisterPage() {
  const [account, setAccount] = useState('');
  const [nickname, setNickname] = useState('');
  const [email, setEmail] = useState('');
  const [emailCode, setEmailCode] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [developmentCode, setDevelopmentCode] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [codeLoading, setCodeLoading] = useState(false);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState('');
  const { register, init } = useAuthStore();
  const router = useRouter();

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown(value => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  useEffect(() => () => {
    if (avatarPreview) URL.revokeObjectURL(avatarPreview);
  }, [avatarPreview]);

  const chooseAvatar = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { setError('请选择图片文件'); return; }
    if (file.size > 10 * 1024 * 1024) { setError('头像图片不能超过 10MB'); return; }
    setError(''); setCropFile(file); event.target.value = '';
  };

  const acceptAvatarCrop = (file: File) => {
    if (avatarPreview) URL.revokeObjectURL(avatarPreview);
    setAvatarFile(file); setAvatarPreview(URL.createObjectURL(file)); setCropFile(null);
  };

  const requestCode = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError('请输入有效的邮箱地址'); return; }
    setCodeLoading(true); setError(''); setNotice('');
    try {
      const result = await api.requestRegistrationEmailCode(email.trim());
      setNotice(`验证码已发送至 ${result.maskedEmail}，10 分钟内有效`);
      setDevelopmentCode(result.developmentCode || '');
      setCooldown(Number(result.resendAfter || 60));
    } catch (err: any) {
      setError(err.message || '验证码发送失败');
    } finally {
      setCodeLoading(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (!/^\d{6}$/.test(emailCode)) { setError('请输入 6 位邮箱验证码'); return; }
    setLoading(true);
    try {
      await register(account, password, nickname || undefined, email.trim(), emailCode);
      if (avatarFile) {
        const avatar = await api.uploadFile(avatarFile);
        await api.updateProfile({ avatar });
        await init();
      }
      router.push('/');
    } catch (err: any) {
      setError(err.message || '注册失败，请重试');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-shell register-shell max-w-sm mx-auto mt-10 animate-fade-in">
      <div className="auth-heading">
        <span><ShieldCheck size={22} /></span>
        <div><h1>创建账号</h1><p>邮箱验证后即可开始使用</p></div>
      </div>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="register-avatar-field">
          <label className="register-avatar-picker" title="选择头像">
            {avatarPreview ? <img src={avatarPreview} alt="头像预览" /> : <Camera size={25} />}
            <input type="file" accept="image/png,image/jpeg,image/gif,image/webp,image/bmp" onChange={chooseAvatar} />
          </label>
          <div><strong>头像照片</strong><p>选填，可在注册后继续修改</p></div>
          {avatarFile && <button type="button" className="register-avatar-clear" aria-label="移除头像"
            onClick={() => { setAvatarFile(null); setAvatarPreview(''); }}><X size={15} /></button>}
        </div>
        <label className="auth-field">
          <span>账号 <b>*</b></span>
          <input value={account} onChange={event => setAccount(event.target.value.replace(/[^A-Za-z0-9]/g, ''))}
            required minLength={3} maxLength={32} pattern="[A-Za-z0-9]+" autoComplete="username"
            placeholder="3-32 位英文字母和数字" />
        </label>
        <label className="auth-field">
          <span>用户名</span>
          <input value={nickname} onChange={event => setNickname(event.target.value)} maxLength={50}
            placeholder="展示名称，不填则使用账号" />
        </label>
        <label className="auth-field">
          <span>邮箱 <b>*</b></span>
          <div className="email-code-row">
            <input type="email" value={email} onChange={event => { setEmail(event.target.value); setEmailCode(''); setNotice(''); }}
              required autoComplete="email" placeholder="用于登录验证与找回密码" />
            <button type="button" onClick={requestCode} disabled={codeLoading || cooldown > 0}>
              {codeLoading ? '发送中' : cooldown > 0 ? `${cooldown}s` : '获取验证码'}
            </button>
          </div>
        </label>
        {notice && <p className="auth-notice"><Mail size={15} />{notice}</p>}
        {developmentCode && <p className="development-code">本地开发验证码：<b>{developmentCode}</b></p>}
        <label className="auth-field">
          <span>邮箱验证码 <b>*</b></span>
          <input value={emailCode} onChange={event => setEmailCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
            inputMode="numeric" autoComplete="one-time-code" placeholder="6 位数字" required />
        </label>
        <label className="auth-field">
          <span>密码 <b>*</b></span>
          <input type="password" value={password} onChange={event => setPassword(event.target.value)}
            required minLength={8} maxLength={72} autoComplete="new-password" placeholder="8-72 位" />
        </label>
        <p className="auth-security-note"><ShieldCheck size={16} />验证码存入 Redis，10 分钟过期且验证成功后立即失效。</p>
        {error && <p className="auth-error">{error}</p>}
        <button type="submit" disabled={loading} className="auth-primary">{loading ? '创建中…' : '创建账号'}</button>
        <p className="auth-switch">已有账号？<Link href="/login">去登录</Link></p>
      </form>
      {cropFile && <ImageCropper file={cropFile} title="裁切头像" initialAspect={1} aspects={[1]}
        onCancel={() => setCropFile(null)} onConfirm={acceptAvatarCrop} />}
    </div>
  );
}
