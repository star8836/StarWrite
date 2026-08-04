'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth';
import ArticleCard from '@/components/ArticleCard';
import CustomSelect from '@/components/CustomSelect';
import ConfirmDialog from '@/components/ConfirmDialog';

export default function AdminGroupsPage() {
  const { user, initialized } = useAuthStore();
  const [users, setUsers] = useState<any[]>([]);
  const [groups, setGroups] = useState<any[]>([]);
  const [selected, setSelected] = useState<any>(null);
  const [articles, setArticles] = useState<any[]>([]);
  const [userId, setUserId] = useState('');
  const [userKeyword, setUserKeyword] = useState('');
  const [groupPage, setGroupPage] = useState(1);
  const [groupTotal, setGroupTotal] = useState(0);
  const [articlePage, setArticlePage] = useState(1);
  const [articleTotal, setArticleTotal] = useState(0);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  useEffect(() => {
    if (user?.role === 'admin') {
      api.getAdminUsers(1, 20).then((data) => setUsers(data.records)).catch((e: any) => setError(e.message));
      api.getAdminGroups(undefined, 1, 20).then(data => { setGroups(data.records || []); setGroupPage(1); setGroupTotal(Number(data.total || 0)); }).catch((e:any) => setError(e.message));
    }
  }, [user]);
  useEffect(() => {
    if (user?.role !== 'admin') return;
    const timer = window.setTimeout(() => {
      api.getAdminUsers(1, 20, userKeyword).then(data => setUsers(data.records || [])).catch((e:any) => setError(e.message));
    }, 260);
    return () => window.clearTimeout(timer);
  }, [user?.role, userKeyword]);
  if (initialized && user?.role !== 'admin') return <div className="group-empty"><h2>仅管理员可访问</h2></div>;

  async function filter(value:string) {
    setUserId(value); setSelected(null); setArticles([]);
    try {
      const data = await api.getAdminGroups(value ? Number(value) : undefined, 1, 20);
      setGroups(data.records || []); setGroupPage(1); setGroupTotal(Number(data.total || 0));
    } catch (e:any) { setError(e.message); }
  }
  async function loadMoreGroups() {
    try {
      const data = await api.getAdminGroups(userId ? Number(userId) : undefined, groupPage + 1, 20);
      setGroups(current => [...current, ...(data.records || []).filter(item => !current.some(existing => existing.id === item.id))]);
      setGroupPage(value => value + 1); setGroupTotal(Number(data.total || 0));
    } catch (e:any) { setError(e.message); }
  }
  async function open(group:any) {
    try {
      const [detail, posts] = await Promise.all([api.getAdminGroup(group.id), api.getAdminGroupArticles(group.id)]);
      setSelected(detail); setArticles(posts.records || []); setArticlePage(1); setArticleTotal(Number(posts.total || 0));
    } catch (e:any) { setError(e.message); }
  }
  async function loadMoreArticles() {
    if (!selected) return;
    try {
      const posts = await api.getAdminGroupArticles(selected.id, articlePage + 1, 20);
      setArticles(current => [...current, ...(posts.records || []).filter(item => !current.some(existing => existing.id === item.id))]);
      setArticlePage(value => value + 1); setArticleTotal(Number(posts.total || 0));
    } catch (e:any) { setError(e.message); }
  }
  async function destroy() {
    if (!selected) return;
    setDeleting(true);
    try { await api.deleteAdminGroup(selected.id); setConfirmDelete(false); setSelected(null); setArticles([]); await filter(userId); }
    catch (e:any) { setError(e.message); }
    finally { setDeleting(false); }
  }
  return <div className="admin-groups-page">
    <header><div><span className="eyebrow">PLATFORM ADMIN</span><h1>群组管理</h1><p>查看用户参与的群组与私密帖子。管理员阅读不会增加阅读数或留下阅读记录。</p></div><Link href="/my">返回管理后台</Link></header>
    <div className="admin-group-filter"><label><span>按用户筛选</span><input value={userKeyword} onChange={event => setUserKeyword(event.target.value)} placeholder="输入昵称、账号、邮箱或 ID"/><CustomSelect className="admin-user-select" value={userId} onChange={filter} ariaLabel="按用户筛选群组" options={[{value:'',label:'全部群组'},...users.map(item => ({value:String(item.id),label:`${item.nickname || item.username}（ID ${item.id}）`}))]} /></label><span>已显示 {groups.length} / {groupTotal} 个群组</span></div>
    {error && <p className="group-error">{error}</p>}
    <div className="admin-group-layout"><aside>{groups.map(group => <button key={group.id} className={selected?.id === group.id ? 'active' : ''} onClick={() => open(group)}><strong>{group.name}</strong><small>{group.memberCount} 人 · {group.status === 'active' ? '已成立' : '组建中'} · 群主 ID {group.ownerId}</small></button>)}{groups.length < groupTotal && <button className="feed-load-more" onClick={loadMoreGroups}>加载更多群组</button>}</aside>
      <main>{!selected ? <div className="group-empty compact"><h2>选择一个群组</h2><p>可查看成员与群内文章。</p></div> : <><div className="admin-group-head"><div><span className="eyebrow">GROUP #{selected.id}</span><h2>{selected.name}</h2><p>{selected.members?.map((m:any) => `${m.originalName}（${m.role}）`).join('、')}</p></div><button onClick={() => setConfirmDelete(true)}>删除群组</button></div>{articles.length === 0 ? <div className="group-empty compact"><h2>暂无群内文章</h2></div> : <div className="space-y-4">{articles.map(article => <ArticleCard key={article.id} article={article} layout="list" />)}{articles.length < articleTotal && <button className="feed-load-more" onClick={loadMoreArticles}>加载更多群内文章</button>}</div>}</>}</main>
    </div>
    <ConfirmDialog open={confirmDelete} title="删除这个群组？" description={selected ? `群组「${selected.name}」及其成员关系将被删除，群内内容将不再对成员可见。` : ''} confirmLabel="删除群组" danger busy={deleting} onCancel={() => setConfirmDelete(false)} onConfirm={destroy} />
  </div>;
}
