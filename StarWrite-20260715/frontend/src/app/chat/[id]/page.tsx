'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, ArrowLeft, Send } from 'lucide-react';
import { useParams, useRouter } from 'next/navigation';
import { api, mediaUrl } from '@/lib/api';
import { useAuthStore } from '@/stores/auth';

export default function ChatPage() {
  const params = useParams();
  const router = useRouter();
  const { user, isLoggedIn, initialized } = useAuthStore();
  const otherId = Number(params.id);
  const [profile, setProfile] = useState<any>(null);
  const [relationship, setRelationship] = useState<any>({ following: false, followedBy: false, mutual: false, sentCount: 0, remainingMessages: 3 });
  const [messages, setMessages] = useState<any[]>([]);
  const [content, setContent] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [followingBack, setFollowingBack] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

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
        setMessages(messagesResult.value);
        window.dispatchEvent(new Event('messages-read'));
      }
    });
  }, [isLoggedIn, otherId]);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!content.trim() || sending) return;
    setSendError('');
    setSending(true);
    try {
      const message = await api.sendMessage(otherId, content.trim());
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

  const otherName = profile?.nickname || profile?.username || '用户';
  const currentName = user?.nickname || user?.username || '我';
  return <div className="chat-shell page-swap">
    <header className="chat-header"><Link href="/chats" aria-label="返回我的聊天"><ArrowLeft size={19} /></Link><span className="person-avatar small">{profile?.avatar ? <img src={mediaUrl(profile.avatar)} alt={otherName} /> : otherName[0]}</span><div><strong>{otherName}</strong><small className={!relationship.following && relationship.followedBy ? 'chat-status-danger' : ''}>{relationship.mutual ? '互相关注 · 可正常聊天' : !relationship.following && relationship.followedBy ? '您当前未关注对方，仅能收到对方前3条消息' : relationship.following ? `对方未关注您 · 还可发送 ${relationship.remainingMessages ?? 3} 条` : '请先关注对方后再发送消息'}</small></div>{!relationship.following && relationship.followedBy && <button type="button" className="chat-follow-back" onClick={followBack} disabled={followingBack}>{followingBack ? '回关中…' : '回关'}</button>}</header>
    {!relationship.followedBy && <div className="chat-warning"><AlertCircle size={17} /><span>{relationship.following ? `对方未关注您前，您最多可发送三条消息，当前还可发送 ${relationship.remainingMessages ?? 3} 条。` : '您尚未关注对方，请先关注后再发送消息。'}</span></div>}
    <main className="message-list">{messages.length === 0 && <div className="conversation-empty">还没有消息，打个招呼吧</div>}{messages.map(message => { const own = message.senderId === user?.id; const avatar = own ? user?.avatar : profile?.avatar; const name = own ? currentName : otherName; const avatarNode = <span className="message-avatar">{avatar ? <img src={mediaUrl(avatar)} alt={name} /> : name[0]}</span>; return <div key={message.id} className={`message-row ${own ? 'own' : ''}`}>{!own && avatarNode}<div className="message-bubble"><p>{message.content}</p><time>{message.createdAt ? new Date(message.createdAt).toLocaleString([], { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '刚刚'}</time></div>{own && avatarNode}</div>; })}<div ref={bottomRef} /></main>
    {sendError && <div className="message-send-error"><AlertCircle size={15} />{sendError}</div>}
    <form className="message-compose" onSubmit={send}><textarea value={content} onChange={e => { setContent(e.target.value); if (sendError) setSendError(''); }} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} placeholder="输入消息，Enter 发送，Shift + Enter 换行" maxLength={2000} /><button type="submit" disabled={!content.trim() || sending} aria-label="发送消息"><Send size={18} /></button></form>
  </div>;
}
