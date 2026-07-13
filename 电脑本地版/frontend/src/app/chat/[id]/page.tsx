'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, ArrowLeft, Send } from 'lucide-react';
import { useParams, useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth';

export default function ChatPage() {
  const params = useParams();
  const router = useRouter();
  const { user, isLoggedIn, initialized } = useAuthStore();
  const otherId = Number(params.id);
  const [profile, setProfile] = useState<any>(null);
  const [relationship, setRelationship] = useState({ following: false, followedBy: false, mutual: false });
  const [messages, setMessages] = useState<any[]>([]);
  const [content, setContent] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (initialized && !isLoggedIn) router.replace('/login');
  }, [initialized, isLoggedIn, router]);

  useEffect(() => {
    if (!isLoggedIn || !otherId) return;
    Promise.all([api.getUserProfile(otherId), api.getMessageRelationship(otherId), api.getConversation(otherId)]).then(([p, r, m]) => { setProfile(p); setRelationship(r); setMessages(m); window.dispatchEvent(new Event('messages-read')); }).catch(() => {});
  }, [isLoggedIn, otherId]);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!content.trim() || sending) return;
    setSending(true);
    try {
      const message = await api.sendMessage(otherId, content.trim());
      setMessages(current => [...current, message]);
      setContent('');
    } finally { setSending(false); }
  }

  const otherName = profile?.nickname || profile?.username || '用户';
  const currentName = user?.nickname || user?.username || '我';
  return <div className="chat-shell page-swap">
    <header className="chat-header"><Link href={`/user/${otherId}`} aria-label="返回用户主页"><ArrowLeft size={19} /></Link><span className="person-avatar small">{profile?.avatar ? <img src={profile.avatar} alt="" /> : otherName[0]}</span><div><strong>{otherName}</strong><small>{relationship.mutual ? '互相关注 · 可正常聊天' : relationship.followedBy ? '对方已关注您' : '对方当前未关注您'}</small></div></header>
    {!relationship.mutual && !relationship.followedBy && <div className="chat-warning"><AlertCircle size={17} /><span>对方当前未关注您。您仍可发送消息，消息旁会显示感叹号提示。</span></div>}
    <main className="message-list">{messages.length === 0 && <div className="conversation-empty">还没有消息，打个招呼吧</div>}{messages.map(message => { const own = message.senderId === user?.id; const avatar = own ? user?.avatar : profile?.avatar; const name = own ? currentName : otherName; const avatarNode = <span className="message-avatar">{avatar ? <img src={avatar} alt={name} /> : name[0]}</span>; return <div key={message.id} className={`message-row ${own ? 'own' : ''}`}>{!own && avatarNode}<div className={`message-bubble ${own && !message.mutualAtSend ? 'unfollowed' : ''}`}>{own && !message.mutualAtSend && <span className="message-alert" title="对方发送时未与您互相关注"><AlertCircle size={17} /></span>}<p>{message.content}</p><time>{new Date(message.createdAt).toLocaleString([], { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}</time></div>{own && avatarNode}</div>; })}<div ref={bottomRef} /></main>
    <form className="message-compose" onSubmit={send}><textarea value={content} onChange={e => setContent(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} placeholder="输入消息，Enter 发送，Shift + Enter 换行" maxLength={2000} /><button disabled={!content.trim() || sending} aria-label="发送消息"><Send size={18} /></button></form>
  </div>;
}
