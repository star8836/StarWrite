'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Ban, BellOff, Check, EyeOff, ListChecks, MessageCircle, MessageSquarePlus, MoreHorizontal, Pin, Search, ShieldBan, Trash2, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { api, mediaUrl } from '@/lib/api';
import { formatDateTime } from '@/lib/date';
import { useAuthStore } from '@/stores/auth';
import ConfirmDialog from '@/components/ConfirmDialog';
import { describeLoadFailure } from '@/lib/load-state';

export default function ChatsPage() {
  const router = useRouter();
  const { initialized, isLoggedIn, user } = useAuthStore();
  const [items, setItems] = useState<any[]>([]);
  const [following, setFollowing] = useState<any[]>([]);
  const [showNewChat, setShowNewChat] = useState(false);
  const [showBlocked, setShowBlocked] = useState(false);
  const [blockedUsers, setBlockedUsers] = useState<any[]>([]);
  const [blockedPage, setBlockedPage] = useState(1);
  const [blockedTotal, setBlockedTotal] = useState(0);
  const [selected, setSelected] = useState<any | null>(null);
  const [menuPosition, setMenuPosition] = useState({ left: 12, top: 12 });
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(() => new Set());
  const [batchBusy, setBatchBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [searchKeyword, setSearchKeyword] = useState('');
  const [conversationPage, setConversationPage] = useState(1);
  const [conversationTotal, setConversationTotal] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [blockedError, setBlockedError] = useState('');
  const [auxiliaryNotice, setAuxiliaryNotice] = useState('');
  const [notice, setNotice] = useState('');
  const [deleteMode, setDeleteMode] = useState<'single' | 'batch' | null>(null);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressTriggered = useRef(false);

  const loadConversations = useCallback(async (page = 1, append = false, keyword = searchKeyword) => {
    try {
      const result = await api.getConversations(page, 20, keyword);
      setItems(current => append ? [...current, ...(result.records || []).filter(item => !current.some(existing => existing.userId === item.userId))] : (result.records || []));
      setConversationPage(page);
      setConversationTotal(Number(result.total || 0));
      setLoadError('');
    } catch (error: any) {
      setLoadError(error.message || '会话加载失败，请重试');
    }
  }, [searchKeyword]);

  async function loadBlocked(page = 1, append = false) {
    try {
      const data = await api.getBlockedUsers(page, 20);
      setBlockedUsers(current => append ? [...current, ...(data.records || []).filter(item => !current.some(existing => existing.userId === item.userId))] : (data.records || []));
      setBlockedPage(page); setBlockedTotal(Number(data.total || 0));
      setBlockedError('');
    } catch (error) {
      setBlockedError(describeLoadFailure(error, '黑名单').message);
    }
  }

  useEffect(() => {
    if (!initialized) return;
    if (!isLoggedIn) { router.replace('/login'); return; }
    if (!user?.id) return;
    Promise.allSettled([api.getConversations(1, 20), api.getFollowing(user.id, 1, 50), api.getBlockedUsers()]).then(([conversationResult, followingResult, blockedResult]) => {
      setItems(conversationResult.status === 'fulfilled' ? conversationResult.value.records : []);
      setConversationTotal(conversationResult.status === 'fulfilled' ? Number(conversationResult.value.total || 0) : 0);
      setLoadError(conversationResult.status === 'rejected' ? '会话加载失败，请检查网络后重试' : '');
      if (followingResult.status === 'fulfilled') setFollowing(followingResult.value.records);
      else setAuxiliaryNotice('关注列表暂时无法加载，发起新聊天功能稍后可重试');
      if (blockedResult.status === 'fulfilled') {
        setBlockedUsers(blockedResult.value.records);
        setBlockedTotal(Number(blockedResult.value.total || 0));
        setBlockedError('');
      } else {
        setBlockedError('黑名单加载失败，请检查网络后重试');
      }
    }).finally(() => setLoading(false));
  }, [initialized, isLoggedIn, router, user?.id]);

  useEffect(() => {
    if (!initialized || !isLoggedIn) return;
    const timer = window.setTimeout(() => { setLoading(true); void loadConversations(1, false, searchKeyword).finally(() => setLoading(false)); }, 280);
    return () => window.clearTimeout(timer);
  }, [initialized, isLoggedIn, loadConversations, searchKeyword]);

  useEffect(() => {
    const preventNativeSelection = (event: Event) => {
      const target = event.target as Element | null;
      if (target?.closest?.('.chats-page')) event.preventDefault();
    };
    document.addEventListener('selectstart', preventNativeSelection);
    return () => document.removeEventListener('selectstart', preventNativeSelection);
  }, []);

  function openMenu(item: any, x: number, y: number) {
    const width = 218;
    const height = 306;
    const left = x + width + 16 > window.innerWidth ? x - width - 8 : x + 8;
    const top = y + height + 16 > window.innerHeight ? y - height - 8 : y + 8;
    setMenuPosition({ left: Math.max(10, Math.min(left, window.innerWidth - width - 10)), top: Math.max(10, Math.min(top, window.innerHeight - height - 10)) });
    setSelected(item);
  }

  function beginLongPress(item: any, x: number, y: number) {
    if (multiSelectMode) return;
    longPressTriggered.current = false;
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
    longPressTimer.current = setTimeout(() => {
      longPressTriggered.current = true;
      openMenu(item, x, y);
      navigator.vibrate?.(25);
    }, 520);
  }

  function endLongPress() {
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
    longPressTimer.current = null;
  }

  async function updatePreference(changes: any) {
    if (!selected) return;
    try {
      await api.updateConversationPreference(selected.userId, changes);
      setSelected(null);
      await Promise.all([loadConversations(), changes.blocked !== undefined ? loadBlocked() : Promise.resolve()]);
    } catch (error: any) { setNotice(error.message || '操作失败'); }
  }

  async function deleteConversation() {
    if (!selected) return;
    try { await api.deleteConversation(selected.userId); setSelected(null); await loadConversations(); }
    catch (error: any) { setNotice(error.message || '删除失败'); }
    finally { setDeleteMode(null); }
  }

  function startMultiSelect() {
    if (!selected) return;
    setSelectedIds(new Set([selected.userId]));
    setMultiSelectMode(true);
    setSelected(null);
  }

  function toggleMultiSelect(userId: number) {
    setSelectedIds(current => {
      const next = new Set(current);
      if (next.has(userId)) next.delete(userId); else next.add(userId);
      return next;
    });
  }

  function exitMultiSelect() {
    setMultiSelectMode(false);
    setSelectedIds(new Set());
  }

  async function applyBatchPreference(changes: any) {
    if (selectedIds.size === 0 || batchBusy) return;
    setBatchBusy(true);
    try {
      await Promise.all([...selectedIds].map(userId => api.updateConversationPreference(userId, changes)));
      exitMultiSelect();
      await Promise.all([loadConversations(), changes.blocked !== undefined ? loadBlocked() : Promise.resolve()]);
    } catch (error: any) { setNotice(error.message || '批量操作失败'); }
    finally { setBatchBusy(false); }
  }

  async function deleteSelectedConversations() {
    if (selectedIds.size === 0 || batchBusy) return;
    setBatchBusy(true);
    try {
      await Promise.all([...selectedIds].map(userId => api.deleteConversation(userId)));
      exitMultiSelect();
      await loadConversations();
    } catch (error: any) { setNotice(error.message || '批量删除失败'); }
    finally { setBatchBusy(false); setDeleteMode(null); }
  }

  async function unblock(userId: number) {
    try { await api.updateConversationPreference(userId, { blocked: false }); await Promise.all([loadBlocked(), loadConversations()]); }
    catch (error: any) { setNotice(error.message || '解除拉黑失败'); }
  }

  return <div className="chats-page page-swap">
      <header className="chats-title chats-title-simple"><div className="chats-title-copy"><h1>我的聊天</h1><p>快速回到曾经联系过的用户和聊天记录。</p></div><div className="chats-title-actions"><button type="button" onClick={() => setShowBlocked(true)}><ShieldBan size={16} /> 黑名单</button><button type="button" data-tutorial="new-chat" onClick={() => setShowNewChat(value => !value)}><MessageSquarePlus size={16} /> 发起聊天</button></div></header>
    <label className="conversation-search"><Search size={17} /><input value={searchKeyword} onChange={event => setSearchKeyword(event.target.value)} placeholder="搜索昵称、账号或最近消息" /><span>{conversationTotal} 个会话</span></label>

    {multiSelectMode && <section className="conversation-batch-bar" aria-label="批量会话操作"><strong>已选择 {selectedIds.size} 项</strong><div><button disabled={batchBusy || selectedIds.size === 0} onClick={() => applyBatchPreference({ muted: true })}><BellOff size={15} />免打扰</button><button disabled={batchBusy || selectedIds.size === 0} onClick={() => applyBatchPreference({ pinned: true })}><Pin size={15} />置顶</button><button disabled={batchBusy || selectedIds.size === 0} onClick={() => applyBatchPreference({ hidden: true })}><EyeOff size={15} />不显示</button><button disabled={batchBusy || selectedIds.size === 0} onClick={() => applyBatchPreference({ blocked: true })}><Ban size={15} />拉黑</button><button className="danger" disabled={batchBusy || selectedIds.size === 0} onClick={() => setDeleteMode('batch')}><Trash2 size={15} />删除</button><button onClick={exitMultiSelect}>取消</button></div></section>}

    {showNewChat && <section className="new-chat-panel"><div className="new-chat-heading"><div><strong>选择聊天对象</strong><small>可向你关注的人发起聊天</small></div><button type="button" onClick={() => setShowNewChat(false)} aria-label="关闭"><X size={16} /></button></div>{following.length === 0 ? <div className="new-chat-empty">你还没有关注任何用户，<Link href="/users">去查找用户</Link></div> : <div className="new-chat-users">{following.filter(person => person.id !== user?.id).map(person => { const name = person.nickname || person.username || '用户'; return <Link key={person.id} href={`/chat/${person.id}`}><span className="conversation-avatar">{person.avatar ? <img src={mediaUrl(person.avatar)} alt={name} /> : name[0]}</span><span><strong>{name}</strong><small>@{person.username}</small></span><MessageCircle size={17} /></Link>; })}</div>}</section>}

    {loadError && <div className="content-error-state"><p>{loadError}</p><button type="button" onClick={() => loadConversations(1, false)}>重新加载</button></div>}
    {auxiliaryNotice && <div className="auxiliary-notice" role="status">{auxiliaryNotice}<button onClick={() => setAuxiliaryNotice('')}>×</button></div>}
    {loading ? <div className="loading-state"><span /></div> : !loadError && items.length === 0 ? <div className="chats-empty"><MessageCircle size={28} /><p>{searchKeyword ? '没有匹配的会话' : '还没有聊天记录'}</p>{!searchKeyword && <button type="button" onClick={() => setShowNewChat(true)}>发起第一次聊天</button>}</div> : <div className="conversation-list">{items.map(item => {
      const name = item.nickname || item.username || '用户';
      const checked = selectedIds.has(item.userId);
      return <div role={multiSelectMode ? 'checkbox' : 'link'} aria-checked={multiSelectMode ? checked : undefined} tabIndex={0} key={item.userId} className={`conversation-item ${item.pinned ? 'is-pinned' : ''} ${checked ? 'is-multi-selected' : ''}`}
        onPointerDown={event => beginLongPress(item, event.clientX, event.clientY)} onPointerUp={endLongPress} onPointerCancel={endLongPress} onPointerLeave={endLongPress}
        onDragStart={event => event.preventDefault()}
        onContextMenu={event => { event.preventDefault(); endLongPress(); if (!multiSelectMode) openMenu(item, event.clientX, event.clientY); }}
        onClick={() => { if (longPressTriggered.current) { longPressTriggered.current = false; return; } if (multiSelectMode) toggleMultiSelect(item.userId); else router.push(`/chat/${item.userId}`); }}
        onKeyDown={event => { if (event.key === 'Enter') { if (multiSelectMode) toggleMultiSelect(item.userId); else router.push(`/chat/${item.userId}`); } }}>
        {multiSelectMode && <span className={`conversation-multi-check ${checked ? 'checked' : ''}`}>{checked && <Check size={14} />}</span>}
        <span className="conversation-avatar">{item.avatar ? <img src={mediaUrl(item.avatar)} alt={name} draggable={false} /> : name[0]}</span>
        <span className="conversation-content"><span className="conversation-name">{name}<small>@{item.username}</small>{item.pinned && <em>置顶</em>}{item.muted && <em>免打扰</em>}{item.blocked && <em>已拉黑</em>}</span><span className="conversation-preview">{item.lastMessageMine ? '我：' : ''}{item.lastMessage}</span></span>
        <span className="conversation-meta"><time>{formatDateTime(item.lastMessageAt)}</time>{Number(item.unreadCount) > 0 && <b>{Number(item.unreadCount) > 99 ? '99+' : item.unreadCount}</b>}
          {!multiSelectMode && <button type="button" className="conversation-more" aria-label={`管理与${name}的会话`}
            onClick={event => { event.stopPropagation(); const rect=event.currentTarget.getBoundingClientRect(); openMenu(item, rect.left, rect.bottom); }}><MoreHorizontal size={17} /></button>}
        </span>
      </div>;
    })}{items.length < conversationTotal && <button type="button" className="conversation-load-more" onClick={() => loadConversations(conversationPage + 1, true)}>加载更多会话</button>}</div>}

    {selected && <div className="conversation-popover-layer" onPointerDown={() => setSelected(null)}><section className="conversation-popover" role="menu" aria-label="会话操作" style={{ left: menuPosition.left, top: menuPosition.top }} onPointerDown={event => event.stopPropagation()}><button onClick={startMultiSelect}><ListChecks size={17} /><span>多选</span></button><button onClick={() => updatePreference({ muted: !selected.muted })}><BellOff size={17} /><span>{selected.muted ? '取消免打扰' : '设为免打扰'}</span></button><button onClick={() => updatePreference({ pinned: !selected.pinned })}><Pin size={17} /><span>{selected.pinned ? '取消置顶' : '置顶'}</span></button><button onClick={() => updatePreference({ hidden: true })}><EyeOff size={17} /><span>不显示</span></button><button onClick={() => updatePreference({ blocked: !selected.blocked })}><Ban size={17} /><span>{selected.blocked ? '解除拉黑' : '拉黑'}</span></button><button className="danger" onClick={() => setDeleteMode('single')}><Trash2 size={17} /><span>删除</span></button></section></div>}

    {showBlocked && <div className="conversation-menu-backdrop" onMouseDown={() => setShowBlocked(false)}><section className="blocked-panel" role="dialog" aria-modal="true" onMouseDown={event => event.stopPropagation()}><header><div><strong>黑名单管理</strong><small>{blockedTotal} 人</small></div><button onClick={() => setShowBlocked(false)} aria-label="关闭"><X size={17} /></button></header>{blockedError && <div className="feed-error-state"><span>{blockedError}</span><button onClick={() => loadBlocked(blockedPage, false)}>重新加载</button></div>}{!blockedError && blockedUsers.length === 0 ? <p className="blocked-empty">黑名单为空</p> : <>{blockedUsers.map(person => { const name = person.nickname || person.username || '用户'; return <div className="blocked-user" key={person.userId}><span className="conversation-avatar">{person.avatar ? <img src={mediaUrl(person.avatar)} alt={name} /> : name[0]}</span><span><strong>{name}</strong><small>@{person.username}</small></span><button onClick={() => unblock(person.userId)}>解除拉黑</button></div>; })}{blockedUsers.length < blockedTotal && <button className="feed-load-more" onClick={() => loadBlocked(blockedPage + 1, true)}>加载更多</button>}</>}</section></div>}
    <ConfirmDialog open={deleteMode === 'single'} title="删除这段会话？" description="只会删除你这一侧的全部聊天记录，对方的记录不受影响。" confirmLabel="确认删除" danger onCancel={() => setDeleteMode(null)} onConfirm={deleteConversation}/>
    <ConfirmDialog open={deleteMode === 'batch'} title={`删除选中的 ${selectedIds.size} 个会话？`} description="将删除你这一侧选中会话的全部聊天记录，删除后无法恢复。" confirmLabel="批量删除" danger busy={batchBusy} onCancel={() => setDeleteMode(null)} onConfirm={deleteSelectedConversations}/>
    <ConfirmDialog open={Boolean(notice)} title="操作未完成" description={notice} confirmLabel="知道了" showCancel={false} onCancel={() => setNotice('')} onConfirm={() => setNotice('')}/>
  </div>;
}
