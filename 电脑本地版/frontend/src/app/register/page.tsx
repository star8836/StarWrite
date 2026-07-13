'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuthStore } from '@/stores/auth';
import { api } from '@/lib/api';

export default function RegisterPage() {
  const [account, setAccount] = useState('');
  const [nickname, setNickname] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [gesturePattern, setGesturePattern] = useState<number[]>([]);
  const [showGesture, setShowGesture] = useState(false);
  const register = useAuthStore((s) => s.register);
  const router = useRouter();
  const [gestureDots] = useState(() => [1, 2, 3, 4, 5, 6, 7, 8, 9]);

  const handleGestureDot = (dot: number) => {
    if (gesturePattern.includes(dot)) return;
    setGesturePattern((prev) => [...prev, dot]);
  };

  const clearGesture = () => setGesturePattern([]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await register(account, password, nickname || undefined);
      if (gesturePattern.length >= 3) {
        try { await api.setGesturePattern(gesturePattern.join('-')); } catch {}
      }
      router.push('/');
    } catch (err: any) {
      setError(err.message || '注册失败，请重试');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-sm mx-auto mt-16 animate-fade-in">
      <h1 className="text-2xl font-semibold text-center mb-8">注册</h1>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm text-claude-muted mb-1">账号 <span className="text-red-500">*</span></label>
          <input type="text" value={account} onChange={(e) => setAccount(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-claude-border bg-claude-card focus:outline-none focus:border-claude-accent transition-colors" required placeholder="登录用，不可重复" />
        </div>
        <div>
          <label className="block text-sm text-claude-muted mb-1">用户名</label>
          <input type="text" value={nickname} onChange={(e) => setNickname(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-claude-border bg-claude-card focus:outline-none focus:border-claude-accent transition-colors" placeholder="展示用名称，不填则默认用账号名" />
        </div>
        <div>
          <label className="block text-sm text-claude-muted mb-1">密码 <span className="text-red-500">*</span></label>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-claude-border bg-claude-card focus:outline-none focus:border-claude-accent transition-colors" required minLength={6} />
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
                <span className="text-xs text-claude-muted">{gesturePattern.length} 个点位（至少3个）</span>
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
    </div>
  );
}
