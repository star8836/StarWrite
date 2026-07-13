'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { MessageCircle, UserRoundSearch } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth';

export default function ChatsPage() {
  const router = useRouter();
  const { initialized, isLoggedIn } = useAuthStore();
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!initialized) return;
    if (!isLoggedIn) { router.replace('/login'); return; }
    api.getConversations().then(setItems).catch(() => setItems([])).finally(() => setLoading(false));
  }, [initialized, isLoggedIn, router]);

  return <div className="chats-page page-swap">
    <header className="chats-title"><span><MessageCircle size={23} /></span><div><h1>我的聊天</h1><p>快速回到曾经联系过的用户和聊天记录。</p></div><Link href="/users"><UserRoundSearch size={16} /> 找用户</Link></header>
    {loading ? <div className="loading-state"><span /></div> : items.length === 0 ? <div className="chats-empty"><MessageCircle size={28} /><p>还没有聊天记录</p><Link href="/users">去找用户</Link></div> : <div className="conversation-list">{items.map(item => { const name = item.nickname || item.username || '用户'; return <Link href={`/chat/${item.userId}`} key={item.userId} className="conversation-item"><span className="conversation-avatar">{item.avatar ? <img src={item.avatar} alt="" /> : name[0]}</span><span className="conversation-content"><span className="conversation-name">{name}<small>@{item.username}</small>{item.mutual && <em>互相关注</em>}</span><span className="conversation-preview">{item.lastMessageMine ? '我：' : ''}{item.lastMessage}</span></span><span className="conversation-meta"><time>{new Date(item.lastMessageAt).toLocaleString([], { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}</time>{Number(item.unreadCount) > 0 && <b>{Number(item.unreadCount) > 99 ? '99+' : item.unreadCount}</b>}</span></Link>; })}</div>}
  </div>;
}
