'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, Search, Users, X } from 'lucide-react';
import { api, mediaUrl } from '@/lib/api';
import { useAuthStore } from '@/stores/auth';
import { useRouter } from 'next/navigation';
import ImageCropper from '@/components/ImageCropper';
import { describeLoadFailure } from '@/lib/load-state';

export default function GroupsPage() {
  const { isLoggedIn, initialized, user } = useAuthStore();
  const router = useRouter();
  const [groups, setGroups] = useState<any[]>([]);
  const [invitations, setInvitations] = useState<any[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [keyword, setKeyword] = useState('');
  const [friends, setFriends] = useState<any[]>([]);
  const [friendPage, setFriendPage] = useState(1);
  const [friendTotal, setFriendTotal] = useState(0);
  const [selected, setSelected] = useState<any[]>([]);
  const [coverImage, setCoverImage] = useState('');
  const [uploadingCover, setUploadingCover] = useState(false);
  const [coverCropFile, setCoverCropFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [loadingGroups, setLoadingGroups] = useState(true);

  useEffect(() => { if (initialized && !isLoggedIn) router.replace('/login'); }, [initialized, isLoggedIn, router]);
  const load = useCallback(async () => {
    const [groupResult, invitationResult] = await Promise.allSettled([api.getGroups(), api.getGroupInvitations()]);
    if (groupResult.status === 'fulfilled') {
      setGroups(groupResult.value);
      setLoadError('');
    } else {
      setLoadError(describeLoadFailure(groupResult.reason, '群组').message);
    }
    if (invitationResult.status === 'fulfilled') setInvitations(invitationResult.value);
    else setError(describeLoadFailure(invitationResult.reason, '群邀请').message);
    setLoadingGroups(false);
    window.dispatchEvent(new Event('groups-updated'));
  }, []);
  useEffect(() => { if (isLoggedIn) void load(); }, [isLoggedIn, load]);
  const loadFriends = useCallback(async (page = 1, append = false, search = keyword) => {
    try {
      const result = await api.getMutualFriends(page, 20, search);
      setFriends(current => append ? [...current, ...(result.records || []).filter(item => !current.some(existing => existing.id === item.id))] : (result.records || []));
      setFriendPage(page); setFriendTotal(Number(result.total || 0));
    } catch (error:any) { setError(error.message || '好友列表加载失败'); }
  }, [keyword]);
  useEffect(() => {
    if (!isLoggedIn || !showCreate) return;
    const timer = window.setTimeout(() => { void loadFriends(1, false, keyword); }, 250);
    return () => window.clearTimeout(timer);
  }, [isLoggedIn, keyword, loadFriends, showCreate]);

  async function create(event: FormEvent) {
    event.preventDefault();
    if (selected.length < 2) return setError('请至少选择 2 位双向关注好友；两人同意后即可正式成立三人群。');
    setBusy(true); setError('');
    try {
      await api.createGroup(name, selected.map(user => Number(user.id)), coverImage || undefined);
      setShowCreate(false); setName(''); setSelected([]); setKeyword(''); setCoverImage(''); await load();
    } catch (e: any) { setError(e.message || '创建失败'); }
    finally { setBusy(false); }
  }

  async function uploadCover(file: File) {
    setUploadingCover(true); setError('');
    try { setCoverImage(await api.uploadFile(file, user?.role === 'admin')); }
    catch (e:any) { setError(e.message || '群封面上传失败'); }
    finally { setUploadingCover(false); setCoverCropFile(null); }
  }

  async function respond(id: number, accept: boolean) {
    setBusy(true);
    try { await api.respondGroupInvitation(id, accept); await load(); }
    catch (e: any) { setError(e.message || '处理邀请失败'); }
    finally { setBusy(false); }
  }

  return <div className="group-page page-swap">
    <header className="group-page-header">
      <div><span className="eyebrow">PRIVATE CIRCLES</span><h1>我的群组</h1><p>只和选定的人分享文章，让创作留在熟悉的圈子里。</p></div>
        <button data-tutorial="create-group" onClick={() => setShowCreate(true)}>＋ 发起组群申请</button>
    </header>

    {invitations.length > 0 && <section className="group-invitations">
      <h2>待处理邀请 <b>{invitations.length}</b></h2>
      <div className="group-invite-grid">{invitations.map(item => <article key={item.id}>
        <div className="group-symbol"><Users size={20} /></div>
        <div><strong>{item.groupName}</strong><p>{item.inviterName} 邀请你加入</p></div>
        <div className="group-invite-actions"><button disabled={busy} onClick={() => respond(item.id, true)} aria-label="同意"><Check size={17} /></button><button disabled={busy} onClick={() => respond(item.id, false)} aria-label="拒绝"><X size={17} /></button></div>
      </article>)}</div>
    </section>}

    {error && <p className="group-error">{error}</p>}
    {loadError && <div className="feed-error-state"><span>{loadError}</span><button onClick={() => void load()}>重新加载</button></div>}
    <section className="group-list">
      {loadingGroups ? <div className="loading-state"><span /></div> : !loadError && groups.length === 0 ? <div className="group-empty"><Users size={36} /><h2>还没有群组</h2><p>发起申请，邀请至少 2 位双向关注好友加入。</p></div> :
        groups.map(group => <Link href={`/groups/${group.id}`} key={group.id} className="group-card">
          <span className="group-card-mark">{group.coverImage ? <img src={mediaUrl(group.coverImage)} alt="" /> : String(group.displayName || group.name)[0]}</span>
          <div><h2>{group.displayName || group.name}</h2>{group.remark && <small>原群名：{group.name}</small>}<p>{group.memberCount} 位成员 · {group.status === 'forming' ? `组建中，已有 ${group.acceptedCount}/2 人同意` : '私密群组'}</p></div>
          <span className={`group-status ${group.status}`}>{group.status === 'forming' ? '等待同意' : '进入群组'}</span>
        </Link>)}
    </section>

    {showCreate && <div className="group-modal-backdrop" onMouseDown={() => setShowCreate(false)}>
          <form className="group-create-modal" data-tutorial="group-form" onSubmit={create} onMouseDown={e => e.stopPropagation()}>
        <header><div><span className="eyebrow">NEW GROUP</span><h2>发起组群申请</h2></div><button type="button" onClick={() => setShowCreate(false)}><X size={20} /></button></header>
        <label>群名称<input value={name} onChange={e => setName(e.target.value)} placeholder="例如：周末写作社" maxLength={80} required /></label>
        <label>群封面<div className="group-cover-picker">{coverImage ? <img src={mediaUrl(coverImage)} alt="群封面预览" /> : <span><Users size={21} />添加封面</span>}<input type="file" accept="image/png,image/jpeg,image/gif,image/webp,image/bmp" onChange={event => { const file=event.target.files?.[0]; if (file) setCoverCropFile(file); event.currentTarget.value=''; }} disabled={uploadingCover} /><b>{uploadingCover ? '上传中…' : coverImage ? '更换并裁切' : '选择并裁切'}</b></div></label>
        <label>选择双向关注好友<div className="group-search"><Search size={17} /><input value={keyword} onChange={e => setKeyword(e.target.value)} placeholder="搜索好友，快速定位" /></div></label>
        {selected.length > 0 && <div className="group-selected">{selected.map(user => <button type="button" key={user.id} onClick={() => setSelected(items => items.filter(item => item.id !== user.id))}>{user.nickname || user.username}<X size={13} /></button>)}</div>}
        <div className="group-search-results group-friend-list">{friends.length === 0 ? <p>{keyword ? '没有匹配的好友' : '暂无双向关注好友'}</p> : friends.map(friend => { const chosen=selected.some(item => item.id === friend.id); return <button type="button" className={chosen ? 'selected' : ''} key={friend.id} onClick={() => setSelected(items => chosen ? items.filter(item => item.id !== friend.id) : [...items, friend])}>
          <span>{friend.avatar ? <img src={mediaUrl(friend.avatar)} alt="" /> : (friend.nickname || friend.username)[0]}</span><div><strong>{friend.nickname || friend.username}</strong><small>@{friend.username} · 双向关注</small></div><b>{chosen ? '已选中 ✓' : '点击选择'}</b>
        </button>})}{friends.length < friendTotal && <button type="button" className="group-friend-load-more" onClick={() => loadFriends(friendPage + 1,true)}>加载更多双向好友</button>}</div>
        <p className="group-rule">邀请会作为聊天消息送达。群主加两位好友共 3 人，两位好友都同意后正式建群。</p>
        {error && <p className="group-error">{error}</p>}
        <footer><button type="button" onClick={() => setShowCreate(false)}>取消</button><button type="submit" disabled={busy || selected.length < 2}>{busy ? '发送中…' : `发送 ${selected.length} 份申请`}</button></footer>
      </form>
    </div>}
    {coverCropFile && <ImageCropper file={coverCropFile} title="裁切群封面" initialAspect={1} aspects={[1]} onCancel={() => setCoverCropFile(null)} onConfirm={uploadCover} />}
  </div>;
}
