'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuthStore } from '@/stores/auth';
import { api } from '@/lib/api';

export default function Navbar() {
  const { user, isLoggedIn, initialized, init, logout } = useAuthStore();
  const [notifCount, setNotifCount] = useState(0);
  const [showBadge, setShowBadge] = useState(true);
  const [userInfo, setUserInfo] = useState<any>(null);
  const [showMenu, setShowMenu] = useState(false);
  const [unreadMessages, setUnreadMessages] = useState(0);

  useEffect(() => { init(); }, [init]);

  useEffect(() => {
    if (isLoggedIn) { loadNotifCount(); loadUserInfo(); }
  }, [isLoggedIn]);

  useEffect(() => {
    if (!isLoggedIn) { setUnreadMessages(0); return; }
    const refresh = () => api.getConversations().then(items => setUnreadMessages(items.reduce((sum: number, item: any) => sum + Number(item.unreadCount || 0), 0))).catch(() => {});
    refresh();
    const timer = window.setInterval(refresh, 10000);
    window.addEventListener('messages-read', refresh);
    return () => { window.clearInterval(timer); window.removeEventListener('messages-read', refresh); };
  }, [isLoggedIn]);

  async function loadNotifCount() {
    try { const notifs = await api.getNotifications(); setNotifCount(notifs.filter((n: any) => !n.isRead).length); } catch {}
  }
  async function loadUserInfo() {
    try { const info = await api.getMyInfo(); setUserInfo(info); setShowBadge(info.showBadge !== false); } catch {}
  }

  const handleLogout = () => { logout(); setShowMenu(false); };

  return (
    <nav className="sticky top-0 z-50 bg-claude-bg/80 backdrop-blur-md border-b border-claude-border">
      <div className="max-w-6xl mx-auto px-4 h-14 flex items-center justify-between relative">
        <div className="flex items-center gap-3 flex-shrink-0">
          <Link href="/" className="text-sm text-claude-muted hover:text-claude-text transition-colors whitespace-nowrap">首页</Link>
          <Link href="/users" className="hidden sm:inline text-sm text-claude-muted hover:text-claude-text transition-colors whitespace-nowrap">找用户</Link>
          {isLoggedIn && <Link href="/chats" className="hidden sm:inline relative text-sm text-claude-muted hover:text-claude-text transition-colors whitespace-nowrap">我的聊天{unreadMessages > 0 && <span className="nav-chat-dot" aria-label={`${unreadMessages}条未读消息`} />}</Link>}
        </div>
        <Link href="/" className="text-xl font-semibold italic tracking-tight text-claude-text absolute left-1/2 -translate-x-1/2">StarWrite</Link>
        <div className="flex items-center gap-2 sm:gap-4 text-sm flex-shrink-0">
          <Link href="/users" className="sm:hidden text-claude-muted hover:text-claude-text" aria-label="查找用户">找人</Link>
          {isLoggedIn && <Link href="/chats" className="sm:hidden relative text-claude-muted hover:text-claude-text" aria-label="我的聊天">聊天{unreadMessages > 0 && <span className="nav-chat-dot" />}</Link>}
          <Link href="/editor/new" className="hidden sm:inline text-claude-muted hover:text-claude-text transition-colors">创作</Link>
          {!initialized ? null : isLoggedIn ? (
            <div className="relative">
              <button onClick={() => setShowMenu(!showMenu)} className="flex items-center gap-2 text-claude-muted hover:text-claude-text transition-colors relative">
                <span className="w-6 h-6 rounded-full bg-claude-hover flex items-center justify-center text-xs overflow-hidden">
                  {user?.avatar ? <img src={user.avatar} alt="" className="w-full h-full object-cover" /> : (user?.nickname || user?.username || '?')[0]}
                </span>
                <span className="hidden sm:inline max-w-24 truncate">{user?.nickname || user?.username}</span>
                {showBadge && notifCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-red-500 text-white text-[10px] flex items-center justify-center">{notifCount > 9 ? '9+' : notifCount}</span>
                )}
              </button>
              {showMenu && (
                <div className="absolute right-0 top-full mt-1 bg-white border border-claude-border rounded-lg shadow-lg p-1 z-50 min-w-[130px] animate-scale-in">
                  <Link href="/my" onClick={() => setShowMenu(false)} className="block w-full text-left px-3 py-2 text-sm rounded-md hover:bg-claude-hover text-claude-text">个人主页</Link>
                  <button onClick={handleLogout} className="block w-full text-left px-3 py-2 text-sm rounded-md hover:bg-claude-hover text-red-500">退出登录</button>
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link href="/login" className="px-3 py-1.5 rounded-md text-claude-muted hover:text-claude-text transition-colors">登录</Link>
              <Link href="/register" className="px-3 py-1.5 rounded-md bg-claude-text text-white hover:opacity-90 transition-opacity">注册</Link>
            </div>
          )}
        </div>
      </div>
    </nav>
  );
}
