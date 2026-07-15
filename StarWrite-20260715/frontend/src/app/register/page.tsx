'use client';

import { ChangeEvent, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuthStore } from '@/stores/auth';
import { api, ApiError } from '@/lib/api';
import { Camera, RefreshCw, ShieldCheck, X } from 'lucide-react';
import ImageCropper from '@/components/ImageCropper';

const CAPTCHA_COOLDOWN_KEY = 'starwrite_captcha_cooldown_until';
const CAPTCHA_COOLDOWN_SECONDS = 10 * 60;

function formatCooldown(seconds: number) {
  return seconds >= 60 ? `${Math.ceil(seconds / 60)} 分钟` : `${seconds} 秒`;
}

export default function RegisterPage() {
  const [account, setAccount] = useState('');
  const [nickname, setNickname] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState('');
  const [captcha, setCaptcha] = useState<{ id: string; image: string } | null>(null);
  const [captchaAnswer, setCaptchaAnswer] = useState('');
  const [captchaLoading, setCaptchaLoading] = useState(false);
  const [captchaCooldown, setCaptchaCooldown] = useState(0);
  const [captchaMessage, setCaptchaMessage] = useState('');
  const [gesturePattern, setGesturePattern] = useState<number[]>([]);
  const [showGesture, setShowGesture] = useState(false);
  const { register, init } = useAuthStore();
  const router = useRouter();
  const [gestureDots] = useState(() => [1, 2, 3, 4, 5, 6, 7, 8, 9]);

  const handleGestureDot = (dot: number) => {
    if (gesturePattern.includes(dot)) return;
    setGesturePattern((prev) => [...prev, dot]);
  };

  const clearGesture = () => setGesturePattern([]);

  const loadCaptcha = async () => {
    if (captchaLoading || captchaCooldown > 0) return;
    setCaptchaLoading(true); setCaptchaAnswer('');
    try {
      setCaptcha(await api.getCaptcha());
      setCaptchaMessage('');
      window.localStorage.removeItem(CAPTCHA_COOLDOWN_KEY);
    } catch (err) {
      setCaptcha(null);
      if (err instanceof ApiError && err.code === 429) {
        const cooldownUntil = Date.now() + CAPTCHA_COOLDOWN_SECONDS * 1000;
        window.localStorage.setItem(CAPTCHA_COOLDOWN_KEY, String(cooldownUntil));
        setCaptchaCooldown(CAPTCHA_COOLDOWN_SECONDS);
        setCaptchaMessage('刷新次数过多，系统已暂时限制本设备继续获取验证码。');
      } else {
        setCaptchaMessage(err instanceof Error ? err.message : '验证码加载失败，请稍后重试');
      }
    }
    finally { setCaptchaLoading(false); }
  };

  useEffect(() => {
    const cooldownUntil = Number(window.localStorage.getItem(CAPTCHA_COOLDOWN_KEY) || 0);
    const remaining = Math.max(0, Math.ceil((cooldownUntil - Date.now()) / 1000));
    if (remaining > 0) {
      setCaptchaCooldown(remaining);
      setCaptchaMessage('刷新次数过多，系统已暂时限制本设备继续获取验证码。');
      return;
    }
    window.localStorage.removeItem(CAPTCHA_COOLDOWN_KEY);
    void loadCaptcha();
  }, []);

  useEffect(() => {
    if (captchaCooldown <= 0) return;
    const timer = window.setTimeout(() => {
      setCaptchaCooldown((current) => {
        const next = Math.max(0, current - 1);
        if (next === 0) {
          window.localStorage.removeItem(CAPTCHA_COOLDOWN_KEY);
          setCaptchaMessage('');
        }
        return next;
      });
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [captchaCooldown]);

  useEffect(() => () => {
    if (avatarPreview) URL.revokeObjectURL(avatarPreview);
  }, [avatarPreview]);

  const chooseAvatar = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('请选择图片文件');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('头像图片不能超过 10MB');
      return;
    }
    setError(''); setCropFile(file); event.target.value = '';
  };

  const acceptAvatarCrop = (file: File) => {
    if (avatarPreview) URL.revokeObjectURL(avatarPreview);
    setAvatarFile(file); setAvatarPreview(URL.createObjectURL(file)); setCropFile(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!captcha || !captchaAnswer.trim()) { setError('请先完成验证码校验'); return; }
    setLoading(true);
    try {
      await register(account, password, nickname || undefined, undefined, undefined, captcha.id, captchaAnswer.trim());
      if (avatarFile) {
        const avatar = await api.uploadFile(avatarFile);
        await api.updateProfile({ avatar });
        await init();
      }
      if (gesturePattern.length >= 5) {
        try { await api.setGesturePattern(gesturePattern.join('-')); } catch {}
      }
      router.push('/');
    } catch (err: any) {
      setError(err.message || '注册失败，请重试');
      loadCaptcha();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-sm mx-auto mt-16 animate-fade-in">
      <h1 className="text-2xl font-semibold text-center mb-8">注册</h1>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="register-avatar-field">
          <label className="register-avatar-picker" title="选择头像">
            {avatarPreview ? <img src={avatarPreview} alt="头像预览" /> : <Camera size={25} />}
            <input type="file" accept="image/png,image/jpeg,image/gif,image/webp,image/bmp" onChange={chooseAvatar} />
          </label>
          <div><strong>头像照片</strong><p>支持 JPG、PNG、GIF、WebP、BMP，最大 10MB</p></div>
          {avatarFile && <button type="button" className="register-avatar-clear" aria-label="移除头像" onClick={() => { setAvatarFile(null); setAvatarPreview(''); }}><X size={15} /></button>}
        </div>
        <div>
          <label className="block text-sm text-claude-muted mb-1">账号 <span className="text-red-500">*</span></label>
          <input type="text" value={account} onChange={(e) => setAccount(e.target.value.replace(/[^A-Za-z0-9]/g, ''))}
            className="w-full px-3 py-2 rounded-lg border border-claude-border bg-claude-card focus:outline-none focus:border-claude-accent transition-colors" required minLength={3} maxLength={32} pattern="[A-Za-z0-9]+" title="账号只能由英文字母和数字组成" placeholder="3-32 位英文字母和数字，不可重复" />
          <p className="mt-1 text-xs text-claude-muted">账号只能使用 A-Z、a-z 和 0-9</p>
        </div>

        <div className="captcha-field">
          <label>人机验证 <span className="text-red-500">*</span></label>
          <div className="captcha-row">
            <div className="captcha-image" aria-label="图形验证码">{captcha?.image ? <img src={captcha.image} alt="图形验证码" /> : <ShieldCheck size={22} />}</div>
            <input value={captchaAnswer} onChange={event => setCaptchaAnswer(event.target.value.replace(/\D/g, '').slice(0, 3))} inputMode="numeric" autoComplete="off" placeholder="计算结果" required />
            <button
              type="button"
              onClick={loadCaptcha}
              disabled={captchaLoading || captchaCooldown > 0}
              aria-label={captchaCooldown > 0 ? '验证码刷新冷却中' : '换一张验证码'}
              title={captchaCooldown > 0 ? `请等待 ${formatCooldown(captchaCooldown)}` : '换一张验证码'}
            >
              {captchaCooldown > 0
                ? <span className="text-[10px] font-semibold">{Math.ceil(captchaCooldown / 60)}m</span>
                : <RefreshCw size={17} className={captchaLoading ? 'animate-spin' : ''} />}
            </button>
          </div>
          <p className={captchaMessage ? 'text-amber-700' : ''}>
            {captchaCooldown > 0
              ? `${captchaMessage} 请等待 ${formatCooldown(captchaCooldown)} 后再试。`
              : captchaMessage || '验证码 5 分钟内有效，验证后才能创建账号。'}
          </p>
        </div>
        <div>
          <label className="block text-sm text-claude-muted mb-1">用户名</label>
          <input type="text" value={nickname} onChange={(e) => setNickname(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-claude-border bg-claude-card focus:outline-none focus:border-claude-accent transition-colors" maxLength={50} placeholder="展示用名称，不填则默认用账号名" />
        </div>
        <div>
          <label className="block text-sm text-claude-muted mb-1">密码 <span className="text-red-500">*</span></label>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-claude-border bg-claude-card focus:outline-none focus:border-claude-accent transition-colors" required minLength={8} maxLength={72} />
        </div>

        {/* 九宫格手势 */}
        <div>
          <div className="flex items-center justify-between">
            <label className="block text-sm text-claude-muted mb-1">九宫格手势密保 <span className="text-red-500">（选填）</span></label>
            <button type="button" onClick={() => setShowGesture(!showGesture)} className="text-xs text-claude-accent hover:underline">{showGesture ? '收起' : '设置'}</button>
          </div>
          <p className="text-xs text-red-500 mb-2">⚠ 忘记密码后唯一重置密码方式</p>
          {showGesture && (
            <div className="bg-claude-card border border-claude-border rounded-lg p-4">
              <div className="grid grid-cols-3 gap-4 w-48 mx-auto">
                {gestureDots.map((dot) => (
                  <button type="button" key={dot} onClick={() => handleGestureDot(dot)}
                    className={`w-12 h-12 rounded-full border-2 transition-all flex items-center justify-center text-sm relative ${
                      gesturePattern.includes(dot)
                        ? 'border-claude-text bg-claude-text text-white'
                        : 'border-claude-border hover:border-claude-accent'
                    }`}
                  >
                    {gesturePattern.includes(dot) ? gesturePattern.indexOf(dot) + 1 : ''}
                  </button>
                ))}
              </div>
              {gesturePattern.length >= 2 && (
                <div className="mt-2 text-center text-xs text-claude-muted">
                  已连接 {gesturePattern.length} 个点：{gesturePattern.join(' → ')}
                </div>
              )}
              <div className="flex items-center justify-between mt-3">
                  <span className="text-xs text-claude-muted">{gesturePattern.length} 个点位（至少5个）</span>
                <button type="button" onClick={clearGesture} className="text-xs text-claude-muted hover:text-claude-text">清除</button>
              </div>
            </div>
          )}
        </div>

        {error && <p className="text-red-500 text-sm">{error}</p>}
        <button type="submit" disabled={loading}
          className="w-full py-2 rounded-lg bg-claude-text text-white hover:opacity-90 transition-opacity disabled:opacity-50">
          {loading ? '注册中...' : '注册'}
        </button>
        <p className="text-sm text-center text-claude-muted">
          已有账号？
          <Link href="/login" className="text-claude-text hover:underline ml-1">登录</Link>
        </p>
      </form>
      {cropFile && <ImageCropper file={cropFile} title="裁切头像" initialAspect={1} aspects={[1]} onCancel={() => setCropFile(null)} onConfirm={acceptAvatarCrop} />}
    </div>
  );
}
