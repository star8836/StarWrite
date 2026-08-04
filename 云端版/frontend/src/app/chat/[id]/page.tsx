'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, ArrowLeft, Search, Send, X } from 'lucide-react';
import { useParams, useRouter } from 'next/navigation';
import { api, mediaUrl } from '@/lib/api';
import { formatDateTime } from '@/lib/date';
import { useAuthStore } from '@/stores/auth';
import TextInputDialog from '@/components/TextInputDialog';

export default function ChatPage() {
  const params = useParams();
  const router = useRouter();
  const { user, isLoggedIn, initialized } = useAuthStore();
  const otherId = Number(params.id);
  const [profile, setProfile] = useState<any>(null);
  const [relationship, setRelationship] = useState<any>({ following: false, followedBy: false, mutual: false, sentCount: 0, remainingMessages: 3 });
  const [messages, setMessages] = useState<any[]>([]);
  const [messagePage, setMessagePage] = useState(1);
  const [messageTotal, setMessageTotal] = useState(0);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [content, setContent] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [followingBack, setFollowingBack] = useState(false);
  const [handledInvites, setHandledInvites] = useState<Record<number, string>>({});
  const [remarkDialog, setRemarkDialog] = useState(false);
  const [messageSearchOpen, setMessageSearchOpen] = useState(false);
  const [messageSearchKeyword, setMessageSearchKeyword] = useState('');
  const [messageSearchResults, setMessageSearchResults] = useState<any[]>([]);
  const [messageSearchTotal, setMessageSearchTotal] = useState(0);
  const [messageSearchBusy, setMessageSearchBusy] = useState(false);
  const [messageSearchError, setMessageSearchError] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);
  const shouldScrollBottomRef = useRef(true);

  useEffect(() => {
    if (initialized && !isLoggedIn) router.replace('/login');
  }, [initialized, isLoggedIn, router]);

  useEffect(() => {
    if (!isLoggedIn || !otherId) return;
    Promise.allSettled([api.getUserProfile(otherId), api.getMessageRelationship(otherId), api.getConversation(otherId)]).then(([profileResult, relationshipResult, messagesResult]) => {
      const relation = relationshipResult.status === 'fulfilled' ? relationshipResult.value : null;
      if (profileResult.status === 'fulfilled') setProfile(profileResult.value);
      else if (relation) setProfile(relation);
      if (relation) setRelationship(relation);
      if (messagesResult.status === 'fulfilled') {
        setMessages(messagesResult.value.records || []);
        setMessageTotal(Number(messagesResult.value.total || 0));
        setMessagePage(1);
        window.dispatchEvent(new Event('messages-read'));
      }
    });
  }, [isLoggedIn, otherId]);

  useEffect(() => {
    if (shouldScrollBottomRef.current) bottomRef.current?.scrollIntoView({ behavior: messages.length ? 'smooth' : 'auto' });
    shouldScrollBottomRef.current = true;
  }, [messages]);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!content.trim() || sending) return;
    setSendError('');
    setSending(true);
    try {
      const message = await api.sendMessage(otherId, content.trim());
      shouldScrollBottomRef.current = true;
      setMessages(current => [...current, message]);
      setRelationship((current: any) => ({
        ...current,
        sentCount: Number(current.sentCount || 0) + 1,
        remainingMessages: current.followedBy ? null : Math.max(0, Number(current.remainingMessages ?? 3) - 1),
      }));
      setContent('');
    } catch (error: any) {
      setSendError(error.message || '消息发送失败，请稍后重试');
    } finally { setSending(false); }
  }

  async function loadEarlier() {
    if (loadingEarlier || messages.length >= messageTotal) return;
    setLoadingEarlier(true);
    shouldScrollBottomRef.current = false;
    const list = document.querySelector('.message-list');
    const previousHeight = list?.scrollHeight || 0;
    try {
      const nextPage = messagePage + 1;
      const data = await api.getConversation(otherId, nextPage, 30);
      setMessages(current => [...(data.records || []), ...current]);
      setMessagePage(nextPage);
      requestAnimationFrame(() => { if (list) list.scrollTop += list.scrollHeight - previousHeight; });
    } catch (error:any) { setSendError(error.message || '更早消息加载失败'); }
    finally { setLoadingEarlier(false); }
  }

  async function followBack() {
    if (followingBack) return;
    setFollowingBack(true);
    setSendError('');
    try {
      await api.followUser(otherId);
      setRelationship((current: any) => ({ ...current, following: true, mutual: true, canSend: true }));
    } catch (error: any) {
      setSendError(error.message || '回关失败，请稍后重试');
    } finally {
      setFollowingBack(false);
    }
  }

  async function saveRemark(value:string) {
    try {
      await api.setUserRemark(otherId, value);
      setRelationship((current:any) => ({ ...current, nickname: value.trim() || current.originalName }));
    } catch (error:any) { setSendError(error.message || '备注保存失败'); }
  }

  async function respondInvite(invitationId:number, accept:boolean) {
    try {
      await api.respondGroupInvitation(invitationId, accept);
      setHandledInvites(current => ({ ...current, [invitationId]: accept ? '已同意' : '已拒绝' }));
      window.dispatchEvent(new Event('groups-updated'));
    } catch (error:any) { setSendError(error.message || '群邀请处理失败'); }
  }

  async function searchMessages(event: FormEvent) {
    event.preventDefault();
    if (!messageSearchKeyword.trim()) return;
    setMessageSearchBusy(true); setMessageSearchError('');
    try {
      const result = await api.searchConversationMessages(otherId, messageSearchKeyword.trim());
      setMessageSearchResults(result.records || []);
      setMessageSearchTotal(Number(result.total || 0));
    } catch (error:any) {
      setMessageSearchError(error.message || '消息搜索失败');
    } finally {
      setMessageSearchBusy(false);
    }
  }

  const otherName = relationship?.nickname || profile?.nickname || profile?.username || '用户';
  const currentName = user?.nickname || user?.username || '我';
  return <div className="chat-shell page-swap">
    <header className="chat-header"><Link href="/chats" aria-label="返回我的聊天"><ArrowLeft size={19} /></Link><span className="person-avatar small">{profile?.avatar ? <img src={mediaUrl(profile.avatar)} alt={otherName} /> : otherName[0]}</span><div><strong>{otherName}</strong><small className={!relationship.following && relationship.followedBy ? 'chat-status-danger' : ''}>{relationship.mutual ? '互相关注 · 可正常聊天' : !relationship.following && relationship.followedBy ? '您当前未关注对方，仅能收到对方前3条消息' : relationship.following ? `对方未关注您 · 还可发送 ${relationship.remainingMessages ?? 3} 条` : '请先关注对方后再发送消息'}</small></div><button type="button" className="chat-header-icon" aria-label="搜索聊天记录" onClick={() => setMessageSearchOpen(value => !value)}><Search size={17} /></button><button type="button" className="chat-remark-button" onClick={() => setRemarkDialog(true)}>备注</button>{!relationship.following && relationship.followedBy && <button type="button" className="chat-follow-back" onClick={followBack} disabled={followingBack}>{followingBack ? '回关中…' : '回关'}</button>}</header>
    {messageSearchOpen && <section className="chat-message-search">
      <form onSubmit={searchMessages}><Search size={16} /><input value={messageSearchKeyword} onChange={event => setMessageSearchKeyword(event.target.value)} placeholder="搜索本会话消息内容" autoFocus /><button disabled={messageSearchBusy}>{messageSearchBusy ? '搜索中' : '搜索'}</button><button type="button" aria-label="关闭搜索" onClick={() => setMessageSearchOpen(false)}><X size={16} /></button></form>
      {messageSearchError && <p className="auth-error">{messageSearchError}</p>}
      {messageSearchKeyword && !messageSearchBusy && !messageSearchError && <small>找到 {messageSearchTotal} 条匹配消息</small>}
      <div>{messageSearchResults.map(message => <article key={message.id}><p>{message.content}</p><time>{formatDateTime(message.createdAt)}</time></article>)}</div>
    </section>}
    {!relationship.followedBy && <div className="chat-warning"><AlertCircle size={17} /><span>{relationship.following ? `对方未关注您前，您最多可发送三条消息，当前还可发送 ${relationship.remainingMessages ?? 3} 条。` : '您尚未关注对方，请先关注后再发送消息。'}</span></div>}
    <main className="message-list">
      {messages.length < messageTotal && <button className="chat-load-earlier" disabled={loadingEarlier} onClick={loadEarlier}>{loadingEarlier ? '加载中…' : '查看更早消息'}</button>}
      {messages.length === 0 && <div className="conversation-empty">还没有消息，打个招呼吧</div>}
      {messages.map(message => {
        const own = message.senderId === user?.id;
        const avatar = own ? user?.avatar : profile?.avatar;
        const name = own ? currentName : otherName;
        const avatarNode = <span className="message-avatar">{avatar ? <img src={mediaUrl(avatar)} alt={name} /> : name[0]}</span>;
        const inviteId = Number(message.relatedId);
        const inviteStatus = handledInvites[inviteId] || ({
          accepted: '已同意', rejected: '已拒绝', cancelled: '邀请已取消',
        } as Record<string,string>)[message.invitationStatus];
        const isHandledInvite = message.messageType === 'group_invite' && Boolean(inviteStatus);
        return <div key={message.id} className={`message-row ${own ? 'own' : ''}`}>
          {!own && avatarNode}
          <div className={`message-bubble ${message.messageType === 'group_invite' ? 'group-invite-bubble' : ''} ${isHandledInvite ? 'handled' : ''}`}>
            <p>{message.content}</p>
            {message.messageType === 'group_invite' && <div className={`message-invite-actions ${isHandledInvite ? 'handled' : ''}`}>
              {inviteStatus ? <b><span aria-hidden="true">✓</span>{inviteStatus} · 已处理</b> : own
                ? <b className="pending">等待对方处理</b>
                : <><button onClick={() => respondInvite(inviteId,true)}>同意加入</button><button onClick={() => respondInvite(inviteId,false)}>拒绝</button></>}
            </div>}
            <time>{message.createdAt ? formatDateTime(message.createdAt) : '刚刚'}</time>
          </div>
          {own && avatarNode}
        </div>;
      })}
      <div ref={bottomRef} />
    </main>
    {sendError && <div className="message-send-error"><AlertCircle size={15} />{sendError}</div>}
    <form className="message-compose" onSubmit={send}><textarea value={content} onChange={e => { setContent(e.target.value); if (sendError) setSendError(''); }} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} placeholder="输入消息，Enter 发送，Shift + Enter 换行" maxLength={2000} /><button type="submit" disabled={!content.trim() || sending} aria-label="发送消息"><Send size={18} /></button></form>
    <TextInputDialog open={remarkDialog} title="设置用户备注" description="备注会用于主页和聊天显示，进入对方主页仍可看到原名。" initialValue={relationship.nickname && relationship.nickname !== relationship.originalName ? relationship.nickname : ''} placeholder="输入备注名称" onCancel={() => setRemarkDialog(false)} onConfirm={saveRemark} />
  </div>;
}
