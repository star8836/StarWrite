'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuthStore } from '@/stores/auth';
import { api } from '@/lib/api';

/** 九宫格手势组件 */
function GestureLock({ onComplete, initialPattern = [] }: { onComplete: (pattern: number[]) => void; initialPattern?: number[] }) {
  const [pattern, setPattern] = useState<number[]>(initialPattern);
  const dots = [1, 2, 3, 4, 5, 6, 7, 8, 9];

  const handleDot = (dot: number) => {
    if (pattern.includes(dot)) return;
    setPattern(previous => [...previous, dot]);
  };

  useEffect(() => {
    if (initialPattern.length > 0) setPattern(initialPattern);
  }, [initialPattern]);

  return (
    <div>
      <div className="grid grid-cols-3 gap-4 w-48 mx-auto">
        {dots.map((dot) => (
          <button key={dot} type="button" onClick={() => handleDot(dot)}
            className={`w-12 h-12 rounded-full border-2 transition-all ${
              pattern.includes(dot) ? 'border-claude-text bg-claude-text text-white' : 'border-claude-border hover:border-claude-accent'
            } flex items-center justify-center text-sm`}>
            {pattern.includes(dot) ? pattern.indexOf(dot) + 1 : ''}
          </button>
        ))}
      </div>
      <div className="flex gap-2 mt-4">
        <button type="button" onClick={() => setPattern([])} className="flex-1 py-2 rounded-lg border border-claude-border text-xs text-claude-muted">重新绘制</button>
        <button type="button" disabled={pattern.length < 3} onClick={() => onComplete(pattern)} className="flex-1 py-2 rounded-lg bg-claude-text text-white text-xs disabled:opacity-40">验证手势</button>
      </div>
    </div>
  );
}

export default function LoginPage() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetStep, setResetStep] = useState<'gesture' | 'password'>('gesture');
  const [gesturePattern, setGesturePattern] = useState<number[]>([]);
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetError, setResetError] = useState('');
  const { login } = useAuthStore();
  const router = useRouter();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(username, password);
      router.push('/');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleGestureComplete = async (pattern: number[]) => {
    setGesturePattern(pattern);
    if (pattern.length >= 3) {
      try {
        const token = await api.resetPasswordByGesture(username, pattern.join('-'));
        setResetToken(token);
        setResetStep('password');
        setResetError('');
      } catch (err: any) {
        setResetError(err.message);
      }
    }
  };

  const handleResetPassword = async () => {
    try {
      await api.setPasswordWithToken(resetToken, newPassword);
      alert('密码已重置，请用新密码登录');
      setShowResetModal(false);
      setResetStep('gesture');
      setPassword('');
      setGesturePattern([]);
      setResetToken('');
      setNewPassword('');
    } catch (err: any) {
      setResetError(err.message);
    }
  };

  return (
    <>
      <div className="max-w-sm mx-auto mt-16 animate-fade-in">
        <h1 className="text-2xl font-semibold text-center mb-8">登录</h1>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm text-claude-muted mb-1">用户名</label>
            <input type="text" value={username} onChange={(e) => setUsername(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-claude-border bg-claude-card focus:outline-none focus:border-claude-accent transition-colors" required />
          </div>
          <div>
            <label className="block text-sm text-claude-muted mb-1">密码</label>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-claude-border bg-claude-card focus:outline-none focus:border-claude-accent transition-colors" required />
          </div>
          {error && <p className="text-red-500 text-sm">{error}</p>}
          <button type="submit" disabled={loading}
            className="w-full py-2 rounded-lg bg-claude-text text-white hover:opacity-90 transition-opacity disabled:opacity-50">
            {loading ? '登录中...' : '登录'}
          </button>
          <p className="text-sm text-center text-claude-muted">
            还没有账号？
            <Link href="/register" className="text-claude-text hover:underline ml-1">注册</Link>
          </p>
          <button type="button" onClick={() => setShowResetModal(true)}
            className="w-full text-sm text-claude-muted hover:text-claude-text transition-colors">
            忘记密码？使用手势密保重置
          </button>
        </form>
      </div>

      {showResetModal && (
        <div className="fixed inset-0 bg-black/20 flex items-center justify-center z-50">
          <div className="bg-claude-card rounded-xl p-6 w-full max-w-sm mx-4 animate-slide-up">
            <h3 className="font-medium mb-4">手势密保 · 重置密码</h3>
            <div className="mb-3">
              <label className="text-xs text-claude-muted mb-1 block">用户名</label>
              <input type="text" value={username} onChange={(e) => setUsername(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-claude-border bg-claude-hover text-sm" />
            </div>
            {resetStep === 'gesture' && (
              <>
                <p className="text-xs text-claude-muted mb-3">请绘制完整的原手势（新手势至少 5 个点）</p>
                <GestureLock onComplete={handleGestureComplete} />
                {resetError && <p className="text-red-500 text-xs mt-2">{resetError}</p>}
              </>
            )}
            {resetStep === 'password' && (
              <div className="space-y-3">
                <p className="text-xs text-green-600">✓ 手势验证通过</p>
                <div>
                  <label className="text-xs text-claude-muted mb-1 block">新密码</label>
                  <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-claude-border bg-claude-hover text-sm" minLength={8} maxLength={72} />
                </div>
                <button onClick={handleResetPassword}
                  className="w-full py-2 rounded-lg bg-claude-text text-white text-sm hover:opacity-90 transition-opacity">重置密码</button>
                {resetError && <p className="text-red-500 text-xs">{resetError}</p>}
              </div>
            )}
            <button onClick={() => { setShowResetModal(false); setResetStep('gesture'); setGesturePattern([]); setResetError(''); }}
              className="w-full py-2 mt-3 text-sm text-claude-muted hover:text-claude-text transition-colors">取消</button>
          </div>
        </div>
      )}
    </>
  );
}
