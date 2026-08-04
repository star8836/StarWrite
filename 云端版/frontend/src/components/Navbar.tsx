'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronDown } from 'lucide-react';
import { useAuthStore } from '@/stores/auth';
import { api, mediaUrl } from '@/lib/api';

export default function Navbar() {
  const { user, isLoggedIn, initialized, init, logout } = useAuthStore();
  const [notifCount, setNotifCount] = useState(0);
  const [showBadge, setShowBadge] = useState(true);
  const [showMenu, setShowMenu] = useState(false);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [groupAlerts, setGroupAlerts] = useState(0);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [fontScale, setFontScale] = useState<'small' | 'normal' | 'large'>('normal');
  const userMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => { init(); }, [init]);
  useEffect(() => {
    const refreshSession = () => { void init(); };
    window.addEventListener('online', refreshSession);
    return () => window.removeEventListener('online', refreshSession);
  }, [init]);
  useEffect(() => {
    const savedTheme = localStorage.getItem('starwrite:theme') === 'dark' ? 'dark' : 'light';
    const savedScale = localStorage.getItem('starwrite:font-scale');
    const scale = savedScale === 'small' || savedScale === 'large' ? savedScale : 'normal';
    setTheme(savedTheme); setFontScale(scale);
    document.documentElement.dataset.theme = savedTheme;
    document.documentElement.dataset.fontScale = scale;
  }, []);

  useEffect(() => {
    if (isLoggedIn) { loadNotifCount(); loadUserInfo(); }
  }, [isLoggedIn]);

  useEffect(() => {
    if (!isLoggedIn) { setGroupAlerts(0); return; }
    const refresh = () => api.getGroupInvitationCount().then(setGroupAlerts).catch(() => {});
    refresh();
    const timer = window.setInterval(refresh, 10000);
    window.addEventListener('groups-updated', refresh);
    return () => { window.clearInterval(timer); window.removeEventListener('groups-updated', refresh); };
  }, [isLoggedIn]);

  useEffect(() => {
    if (!isLoggedIn) { setUnreadMessages(0); return; }
    const refresh = () => api.getMessageUnreadCount().then(setUnreadMessages).catch(() => {});
    refresh();
    const timer = window.setInterval(refresh, 10000);
    window.addEventListener('messages-read', refresh);
    return () => { window.clearInterval(timer); window.removeEventListener('messages-read', refresh); };
  }, [isLoggedIn]);

  useEffect(() => {
    if (!isLoggedIn) return;
    const refreshNotifications = () => { loadNotifCount(); };
    window.addEventListener('notifications-read', refreshNotifications);
    return () => window.removeEventListener('notifications-read', refreshNotifications);
  }, [isLoggedIn]);

  useEffect(() => {
    const closeMenu = (event: PointerEvent) => {
      if (!userMenuRef.current?.contains(event.target as Node)) setShowMenu(false);
    };
    const closeWithKeyboard = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowMenu(false);
    };
    document.addEventListener('pointerdown', closeMenu);
    document.addEventListener('keydown', closeWithKeyboard);
    return () => {
      document.removeEventListener('pointerdown', closeMenu);
      document.removeEventListener('keydown', closeWithKeyboard);
    };
  }, []);

  async function loadNotifCount() {
    try { setNotifCount(await api.getNotificationUnreadCount()); } catch {}
  }
  async function loadUserInfo() {
    try { const info = await api.getMyInfo(); setShowBadge(info.showBadge !== false); } catch {}
  }

  const handleLogout = async () => { setShowMenu(false); await logout(); };
  const toggleTheme = () => {
    const next = theme === 'light' ? 'dark' : 'light';
    setTheme(next); localStorage.setItem('starwrite:theme', next); document.documentElement.dataset.theme = next;
    setShowMenu(false);
  };
  const changeFontScale = () => {
    const next = fontScale === 'small' ? 'normal' : fontScale === 'normal' ? 'large' : 'small';
    setFontScale(next); localStorage.setItem('starwrite:font-scale', next); document.documentElement.dataset.fontScale = next;
    setShowMenu(false);
  };

  return (
    <nav className="app-navbar sticky top-0 z-50 bg-claude-bg/80 backdrop-blur-md border-b border-claude-border">
      <div className="nav-shell max-w-6xl mx-auto px-4 h-14">
        <div className="nav-left">
          <Link href="/" data-tutorial="nav-home" className="text-sm text-claude-muted hover:text-claude-text transition-colors whitespace-nowrap">首页</Link>
          <Link href="/users" data-tutorial="nav-users" className="text-sm text-claude-muted hover:text-claude-text transition-colors whitespace-nowrap"><span className="hidden sm:inline">找用户</span><span className="sm:hidden">找人</span></Link>
          {isLoggedIn && <Link href="/chats" data-tutorial="nav-chats" className="relative text-sm text-claude-muted hover:text-claude-text transition-colors whitespace-nowrap"><span className="hidden sm:inline">我的聊天</span><span className="sm:hidden">聊天</span>{unreadMessages > 0 && <span className="nav-chat-dot" aria-label={`${unreadMessages}条未读消息`}>{unreadMessages > 99 ? '99+' : unreadMessages}</span>}</Link>}
        </div>
        <Link href="/" className="nav-logo text-xl font-semibold italic tracking-tight text-claude-text">StarWrite</Link>
        <div className="nav-right text-sm">
          {isLoggedIn && <Link href="/groups" data-tutorial="nav-groups" className="relative text-claude-muted hover:text-claude-text transition-colors whitespace-nowrap">群组{groupAlerts > 0 && <span className="nav-chat-dot" aria-label={`${groupAlerts}条群邀请`}>{groupAlerts > 9 ? '9+' : groupAlerts}</span>}</Link>}
          <Link href="/editor/new" data-tutorial="nav-editor" className="hidden sm:inline text-claude-muted hover:text-claude-text transition-colors">创作</Link>
          {initialized && isLoggedIn ? (
            <div ref={userMenuRef} className={`navbar-user-select ${showMenu ? 'is-open' : ''}`}>
              <button type="button" data-tutorial="nav-account" aria-haspopup="menu" aria-expanded={showMenu} onClick={() => setShowMenu(!showMenu)} className="navbar-user-trigger">
                <span className="w-6 h-6 rounded-full bg-claude-hover flex items-center justify-center text-xs overflow-hidden">
            {user?.avatar ? <img src={mediaUrl(user.avatar)} alt={user?.nickname || user?.username || '头像'} className="w-full h-full object-cover" /> : (user?.nickname || user?.username || '?')[0]}
                </span>
                <span className="hidden sm:inline max-w-24 truncate">{user?.nickname || user?.username}</span>
                <ChevronDown className="navbar-user-chevron" size={15} aria-hidden="true" />
                {showBadge && notifCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-red-500 text-white text-[10px] flex items-center justify-center">{notifCount > 9 ? '9+' : notifCount}</span>
                )}
              </button>
              {showMenu && (
                <div className="navbar-user-menu" role="menu">
                  <Link href="/my" data-tutorial="profile-link" role="menuitem" onClick={() => setShowMenu(false)}>个人主页</Link>
                  {user?.role === 'admin' && <Link href="/admin/groups" role="menuitem" onClick={() => setShowMenu(false)}>群组管理</Link>}
                  <button type="button" role="menuitem" onClick={toggleTheme}>{theme === 'dark' ? '浅色模式' : '暗色模式'}</button>
                  <button type="button" role="menuitem" onClick={changeFontScale}>字号：{fontScale === 'small' ? '小' : fontScale === 'large' ? '大' : '标准'}</button>
                  <button type="button" role="menuitem" onClick={handleLogout} className="danger">退出登录</button>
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
