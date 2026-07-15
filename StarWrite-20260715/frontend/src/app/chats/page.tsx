'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { MessageCircle, MessageSquarePlus, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { api, mediaUrl } from '@/lib/api';
import { useAuthStore } from '@/stores/auth';

export default function ChatsPage() {
  const router = useRouter();
  const { initialized, isLoggedIn, user } = useAuthStore();
  const [items, setItems] = useState<any[]>([]);
  const [following, setFollowing] = useState<any[]>([]);
  const [showNewChat, setShowNewChat] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!initialized) return;
    if (!isLoggedIn) { router.replace('/login'); return; }
    if (!user?.id) return;
    Promise.allSettled([api.getConversations(), api.getFollowing(user.id)]).then(([conversationResult, followingResult]) => {
      setItems(conversationResult.status === 'fulfilled' ? conversationResult.value : []);
      setFollowing(followingResult.status === 'fulfilled' ? followingResult.value : []);
    }).finally(() => setLoading(false));
  }, [initialized, isLoggedIn, router, user?.id]);

  return <div className="chats-page page-swap">
    <header className="chats-title"><span><MessageCircle size={23} /></span><div><h1>我的聊天</h1><p>快速回到曾经联系过的用户和聊天记录。</p></div><button type="button" onClick={() => setShowNewChat(value => !value)}><MessageSquarePlus size={16} /> 发起聊天</button></header>
    {showNewChat && <section className="new-chat-panel"><div className="new-chat-heading"><div><strong>选择聊天对象</strong><small>可向你关注的人发起聊天</small></div><button type="button" onClick={() => setShowNewChat(false)} aria-label="关闭"><X size={16} /></button></div>{following.length === 0 ? <div className="new-chat-empty">你还没有关注任何用户，<Link href="/users">去查找用户</Link></div> : <div className="new-chat-users">{following.map(person => { const name = person.nickname || person.username || '用户'; return <Link key={person.id} href={`/chat/${person.id}`}><span className="conversation-avatar">{person.avatar ? <img src={mediaUrl(person.avatar)} alt={name} /> : name[0]}</span><span><strong>{name}</strong><small>@{person.username}</small></span><MessageCircle size={17} /></Link>; })}</div>}</section>}
    {loading ? <div className="loading-state"><span /></div> : items.length === 0 ? <div className="chats-empty"><MessageCircle size={28} /><p>还没有聊天记录</p><button type="button" onClick={() => setShowNewChat(true)}>发起第一次聊天</button></div> : <div className="conversation-list">{items.map(item => { const name = item.nickname || item.username || '用户'; return <Link href={`/chat/${item.userId}`} key={item.userId} className="conversation-item"><span className="conversation-avatar">{item.avatar ? <img src={mediaUrl(item.avatar)} alt={name} /> : name[0]}</span><span className="conversation-content"><span className="conversation-name">{name}<small>@{item.username}</small>{item.mutual && <em>互相关注</em>}</span><span className="conversation-preview">{item.lastMessageMine ? '我：' : ''}{item.lastMessage}</span></span><span className="conversation-meta"><time>{new Date(item.lastMessageAt).toLocaleString([], { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}</time>{Number(item.unreadCount) > 0 && <b>{Number(item.unreadCount) > 99 ? '99+' : item.unreadCount}</b>}</span></Link>; })}</div>}
  </div>;
}
