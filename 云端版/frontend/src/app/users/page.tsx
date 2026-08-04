'use client';

import { FormEvent, useState } from 'react';
import Link from 'next/link';
import { MessageCircle, Search } from 'lucide-react';
import { api, mediaUrl } from '@/lib/api';
import { useAuthStore } from '@/stores/auth';
import { describeLoadFailure } from '@/lib/load-state';

export default function UsersPage() {
  const { isLoggedIn, user: currentUser } = useAuthStore();
  const [keyword, setKeyword] = useState('');
  const [results, setResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [loadError, setLoadError] = useState('');

  async function search(event?: FormEvent) {
    event?.preventDefault();
    if (!keyword.trim()) return;
    setLoading(true); setSearched(true); setLoadError('');
    try { setResults((await api.searchUsers(keyword.trim())).filter(user => user.id !== currentUser?.id)); }
    catch (error) { setLoadError(describeLoadFailure(error, '用户搜索').message); }
    finally { setLoading(false); }
  }

  async function toggleFollow(user: any) {
    if (!isLoggedIn) return;
    try {
      if (user.following) await api.unfollowUser(user.id); else await api.followUser(user.id);
      setResults(current => current.map(item => item.id === user.id ? { ...item, following: !item.following } : item));
    } catch (error) {
      setLoadError(describeLoadFailure(error, '关注状态').message);
    }
  }

  return <div className="people-page page-swap">
    <header className="people-header people-header-simple"><div><h1>查找用户</h1><p>可通过用户名或账号名找到对方。</p></div></header>
      <form className="people-search" data-tutorial="user-search" onSubmit={search}><Search size={19} /><input value={keyword} onChange={e => setKeyword(e.target.value)} placeholder="输入用户名或账号名" autoFocus /><button disabled={!keyword.trim() || loading}>{loading ? '查找中' : '查找'}</button></form>
      {loadError && <div className="feed-error-state"><span>{loadError}</span><button onClick={() => search()}>重新加载</button></div>}
      {!searched ? null : !loadError && results.length === 0 && !loading ? <div className="people-placeholder ui-result-enter">没有找到匹配的用户</div> : <div key={results.map(user => user.id).join(',')} className="people-list ui-result-enter">{results.map(user => <article key={user.id} className="person-card"><Link href={`/user/${user.id}`} className="person-main"><span className="person-avatar">{user.avatar ? <img src={mediaUrl(user.avatar)} alt={user.nickname || user.username} /> : (user.nickname || user.username || '?')[0]}</span><span><strong>{user.nickname || user.username}</strong><small>@{user.username}</small><p>{user.bio || '这个用户还没有填写简介'}</p></span></Link><div className="person-actions">{user.following && <Link href={`/chat/${user.id}`} className="chat-action" title="发消息"><MessageCircle size={16} /><span>消息</span></Link>}<button className={user.following ? 'following' : ''} onClick={() => toggleFollow(user)} disabled={!isLoggedIn}>{!isLoggedIn ? '登录后关注' : user.following ? (user.followedBy ? '互相关注' : '已关注') : user.followedBy ? '回关' : '关注'}</button></div></article>)}</div>}
  </div>;
}
