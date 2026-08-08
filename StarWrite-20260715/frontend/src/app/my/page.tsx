'use client';

import { useEffect, useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { api, mediaUrl } from '@/lib/api';
import { useAuthStore } from '@/stores/auth';
import DragSegmented from '@/components/DragSegmented';
import ImageCropper from '@/components/ImageCropper';

type TabType = 'articles' | 'drafts' | 'likes' | 'comments' | 'settings' | 'notifications' | 'admin' | 'access-reqs';

export default function MyProfilePage() {
  const router = useRouter();
  const { user: currentUser, isLoggedIn, initialized, logout } = useAuthStore();
  const [tab, setTab] = useState<TabType>('articles');
  const [loading, setLoading] = useState(true);

  const [stats, setStats] = useState<any>(null);
  const [articles, setArticles] = useState<any[]>([]);
  const [drafts, setDrafts] = useState<any[]>([]);
  const [likedArticles, setLikedArticles] = useState<any[]>([]);
  const [myComments, setMyComments] = useState<any[]>([]);
  const [receivedComments, setReceivedComments] = useState<any[]>([]);
  const [commentTab, setCommentTab] = useState<'sent' | 'received'>('sent');
  const [likeTab, setLikeTab] = useState<'sent' | 'received'>('sent');
  const [notifications, setNotifications] = useState<any[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadLikes, setUnreadLikes] = useState(0);
  const [unreadComments, setUnreadComments] = useState(0);
  const [unreadAccessReqs, setUnreadAccessReqs] = useState(0);
  const [prevNotifCount, setPrevNotifCount] = useState<{[key: string]: number}>({});
  const [justArrivedIds, setJustArrivedIds] = useState<Set<number>>(new Set());

  const [myProfile, setMyProfile] = useState<any>(null);
  const [myFollowers, setMyFollowers] = useState<any[]>([]);
  const [myFollowing, setMyFollowing] = useState<any[]>([]);

  const [nickname, setNickname] = useState('');
  const [avatar, setAvatar] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarCropFile, setAvatarCropFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);
  const [showDeleteAccountModal, setShowDeleteAccountModal] = useState(false);
  const [deleteAccountPassword, setDeleteAccountPassword] = useState('');
  const [deleteAccountConfirm, setDeleteAccountConfirm] = useState('');
  const [deleteAccountError, setDeleteAccountError] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);

  const [showGesturePanel, setShowGesturePanel] = useState(false);
  const [gesturePattern, setGesturePattern] = useState<number[]>([]);
  const [hasGesture, setHasGesture] = useState(false);
  const [showBadge, setShowBadge] = useState(true);

  const [myAccessRequests, setMyAccessRequests] = useState<any[]>([]);
  const [pendingRequests, setPendingRequests] = useState<any[]>([]);
  const [detailRequest, setDetailRequest] = useState<any>(null);
  const [showFollowerPanel, setShowFollowerPanel] = useState<'followers' | 'following' | null>(null);

  const [userRole, setUserRole] = useState('');
  const [adminStats, setAdminStats] = useState<any>(null);
  const [adminUsers, setAdminUsers] = useState<any[]>([]);
  const [adminFollows, setAdminFollows] = useState<any[]>([]);
  const [adminSubTab, setAdminSubTab] = useState<string>('received-requests');

  useEffect(() => {
    if (!initialized) return;
    if (!isLoggedIn) { router.push('/login'); return; }
    setNickname(currentUser?.nickname || currentUser?.username || '');
    setAvatar(currentUser?.avatar || '');
    loadData();
    loadUserInfo();
    loadMyProfile();
    loadNotifications();
    loadPendingRequests();
  }, [isLoggedIn, initialized]);

  useEffect(() => {
    if (tab === 'articles') loadArticles();
    else if (tab === 'drafts') loadDrafts();
    else if (tab === 'likes') { loadLiked(); markAllTypeAsRead('like'); }
    else if (tab === 'comments') { loadComments(); markAllTypeAsRead('comment'); }
    else if (tab === 'notifications') { loadNotifications(); markAllTypeAsRead('system'); markAllTypeAsRead('follow'); }
    else if (tab === 'admin') loadAdminData();
    else if (tab === 'access-reqs') { loadMyAccessRequests(); loadPendingRequests(); markAllTypeAsRead('access_req'); markAllTypeAsRead('access_resp'); }
  }, [tab]);

  async function loadData() {
    setLoading(true);
    try { const s = await api.getMyStats(); setStats(s); } catch {}
    setLoading(false);
  }
  async function loadMyProfile() {
    if (!currentUser) return;
    try { const p = await api.getUserProfile(currentUser.id); setMyProfile(p); } catch {}
  }
  async function loadUserInfo() {
    try {
      const info = await api.getMyInfo();
      setUserRole(info.role);
      setHasGesture(info.hasGesture);
      setShowBadge(info.showBadge !== false);
    } catch {}
  }
  async function loadArticles() {
    if (!currentUser) return;
    try {
      const data = await api.getUserArticles(currentUser.id);
      setArticles((data.records || []).filter((a: any) => a.status === 'published'));
    } catch {}
  }
  async function loadDrafts() {
    if (!currentUser) return;
    try {
      const data = await api.getUserArticles(currentUser.id);
      setDrafts((data.records || []).filter((a: any) => a.status === 'draft'));
    } catch {}
  }
  async function loadLiked() { try { setLikedArticles((await api.getLikedArticles()) || []); } catch {} }
  async function loadComments() { try { setMyComments((await api.getMyComments()) || []); setReceivedComments((await api.getReceivedComments()) || []); } catch {} }
  async function loadNotifications() { try { const n = (await api.getNotifications()) || []; 
    setPrevNotifCount(prev => {
      const counts: {[key: string]: number} = {};
      n.forEach((x: any) => { counts[x.type] = (counts[x.type] || 0) + 1; });
      // Detect newly arrived notifications (not in prev state)
      const oldIds = new Set(notifications.map((x: any) => x.id));
      const newArrivals = new Set<number>();
      n.forEach((x: any) => { if (!oldIds.has(x.id)) newArrivals.add(x.id); });
      if (newArrivals.size > 0) {
        setJustArrivedIds(newArrivals);
        setTimeout(() => setJustArrivedIds(new Set()), 2500);
      }
      return counts;
    });
    setNotifications(n); 
    const unread = n.filter((x: any) => !x.isRead); 
    setUnreadCount(unread.filter((x: any) => x.type === 'system' || x.type === 'follow').length); 
    setUnreadLikes(unread.filter((x: any) => x.type === 'like').length); 
    setUnreadComments(unread.filter((x: any) => x.type === 'comment').length); 
    const pendingReqNotifs = unread.filter((x: any) => x.type === 'access_req' || x.type === 'access_resp').length; 
    setUnreadAccessReqs(pendingReqNotifs); 
  } catch {} }
  async function loadPendingRequests() { try { setPendingRequests((await api.getReceivedAccessRequests()) || []); } catch {} }
  async function loadFollowers() { try { setMyFollowers((await api.getFollowers(currentUser!.id)) || []); } catch {} }
  async function loadFollowing() { try { setMyFollowing((await api.getFollowing(currentUser!.id)) || []); } catch {} }
  async function loadMyAccessRequests() { try { setMyAccessRequests((await api.getMyAccessRequests()) || []); } catch {} }
  async function loadAdminData() {
    try {
      setAdminStats(await api.getAdminStats());
      setAdminUsers((await api.getAdminUsers()) || []);
      setAdminFollows((await api.getAdminFollows()).follows || []);
      loadMyAccessRequests();
      loadPendingRequests();
    } catch {}
  }

  const approveRequest = async (id: number) => {
    try { await api.approveAccessRequest(id); loadPendingRequests(); loadNotifications(); } catch (err: any) { alert(err.message); }
  };
  const rejectRequest = async (id: number) => {
    try { await api.rejectAccessRequest(id); loadPendingRequests(); loadNotifications(); } catch (err: any) { alert(err.message); }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAvatarCropFile(file);
    e.target.value = '';
  };

  const uploadCroppedAvatar = async (file: File) => {
    setUploadingAvatar(true);
    try { const url = await api.uploadFile(file); setAvatar(url); setAvatarCropFile(null); } catch (err: any) { alert(err.message); } finally { setUploadingAvatar(false); }
  };

  const handleSaveProfile = async () => {
    setSaving(true);
    try { await api.updateProfile({ nickname, avatar }); window.location.reload(); } catch (err: any) { alert(err.message); } finally { setSaving(false); }
  };

  const handleChangePassword = async () => {
    if (!oldPassword || !newPassword) return;
    setChangingPassword(true); setPasswordError('');
    try { await api.changePassword(oldPassword, newPassword); alert('密码修改成功，请重新登录'); await logout(); router.replace('/login'); }
    catch (err: any) { setPasswordError(err.message); } finally { setChangingPassword(false); }
  };

  const handleDeleteAccount = async () => {
    if (!deleteAccountPassword) { setDeleteAccountError('请输入当前密码'); return; }
    if (deleteAccountConfirm !== '注销账号') { setDeleteAccountError('请完整输入“注销账号”'); return; }
    setDeletingAccount(true);
    setDeleteAccountError('');
    try {
      await api.deleteMyAccount(deleteAccountPassword, deleteAccountConfirm);
      await logout();
      router.replace('/');
      router.refresh();
    } catch (error: any) {
      setDeleteAccountError(error.message || '账号注销失败，请稍后重试');
    } finally {
      setDeletingAccount(false);
    }
  };

  const gestureDots = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  const handleGestureDot = (dot: number) => {
    if (gesturePattern.includes(dot)) return;
    setGesturePattern((prev) => [...prev, dot]);
  };
  const saveGesture = async () => {
    if (gesturePattern.length < 5) { alert('至少连接5个点'); return; }
    try { await api.setGesturePattern(gesturePattern.join('-')); setHasGesture(true); alert('手势密保设置成功'); setShowGesturePanel(false); }
    catch (err: any) { alert(err.message); }
  };
  const clearGesture = () => setGesturePattern([]);
  const handleToggleBadge = async () => {
    const newShow = !showBadge;
    try { await api.toggleBadge(newShow); setShowBadge(newShow); } catch {}
  };

  const handleAdminBan = async (userId: number, banned: boolean) => {
    if (!confirm(banned ? '确定封禁该用户？' : '确定解封该用户？')) return;
    try { await api.banUser(userId, banned); loadAdminData(); } catch (err: any) { alert(err.message); }
  };
  const handleAdminMute = async (userId: number, muted: boolean) => {
    try { await api.muteUser(userId, muted); loadAdminData(); } catch (err: any) { alert(err.message); }
  };
  const handleAdminDeleteArticle = async (userId: number) => {
    if (!confirm('确定删除该用户所有文章？删除后不可恢复。')) return;
    try { await api.deleteUserArticles(userId); loadAdminData(); } catch (err: any) { alert(err.message); }
  };
  const handleDeleteFollow = async (followId: number) => {
    if (!confirm('确定删除该关注关系？')) return;
    try { await api.deleteAdminFollow(followId); loadAdminData(); } catch (err: any) { alert(err.message); }
  };

  const markTypeUnreadState = (type: string, count: number) => {
    if (type === 'system' || type === 'follow') setUnreadCount(count);
    else if (type === 'like') setUnreadLikes(count);
    else if (type === 'comment') setUnreadComments(count);
    else if (type === 'access_req' || type === 'access_resp') setUnreadAccessReqs(count);
  };

  const markAllTypeAsRead = async (type: string) => {
    const unreadOfType = notifications.filter(n => n.type === type && !n.isRead);
    if (unreadOfType.length === 0) return;
    try {
      await Promise.allSettled(unreadOfType.map(n => api.markNotificationAsRead(n.id)));
    } catch {}
    setNotifications(prev => {
      const updated = prev.map(n => n.type === type ? { ...n, isRead: true } : n);
      const unread = updated.filter(x => !x.isRead);
      setUnreadCount(unread.filter(x => x.type === 'system' || x.type === 'follow').length);
      setUnreadLikes(unread.filter(x => x.type === 'like').length);
      setUnreadComments(unread.filter(x => x.type === 'comment').length);
      setUnreadAccessReqs(unread.filter(x => x.type === 'access_req' || x.type === 'access_resp').length);
      return updated;
    });
  };

  const markAsRead = async (notifId: number) => {
    try { await api.markNotificationAsRead(notifId); } catch {}
    setNotifications(prev => {
      const updated = prev.map(n => n.id === notifId ? { ...n, isRead: true } : n);
      const unread = updated.filter(x => !x.isRead);
      setUnreadCount(unread.filter(x => x.type === 'system' || x.type === 'follow').length);
      setUnreadLikes(unread.filter(x => x.type === 'like').length);
      setUnreadComments(unread.filter(x => x.type === 'comment').length);
      setUnreadAccessReqs(unread.filter(x => x.type === 'access_req' || x.type === 'access_resp').length);
      return updated;
    });
  };

  const notifTypeLabel = (type: string) => {
    const map: Record<string, string> = { system: '系统', like: '点赞', comment: '评论', follow: '关注', access_req: '访问申请', access_resp: '申请回复' };
    return map[type] || type;
  };
  const notifTypeColor = (type: string) => {
    const map: Record<string, string> = { system: 'bg-red-100 text-red-600', like: 'bg-pink-100 text-pink-600', comment: 'bg-blue-100 text-blue-600', follow: 'bg-green-100 text-green-600', access_req: 'bg-purple-100 text-purple-600', access_resp: 'bg-cyan-100 text-cyan-600' };
    return map[type] || 'bg-gray-100 text-gray-600';
  };

  const tabs: { key: TabType; label: string }[] = [
    { key: 'articles', label: '我的作品' },
    { key: 'likes', label: '我的点赞' },
    { key: 'comments', label: '我的评论' },
    { key: 'access-reqs', label: '访问申请' },
    { key: 'notifications', label: '系统通知' },
    { key: 'settings', label: '个人设置' },
    { key: 'drafts', label: '草稿箱' },
  ];
  if (userRole === 'admin') tabs.push({ key: 'admin', label: '管理中心' });

  const handleTabClick = (key: TabType) => {
    setTab(key);
  };

  const ArticleItem = ({ article, link }: { article: any; link: string }) => (
    <a href={link} className="block p-4 rounded-lg bg-claude-card border border-claude-border hover:border-claude-accent transition-all">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold truncate">{article.title || '无标题'}</h3>
        {article.visibility === 'title_only' && <span className="text-xs px-1.5 py-0.5 rounded bg-orange-100 text-orange-600">仅标题</span>}
      </div>
      <p className="text-sm text-claude-muted mt-1 line-clamp-2">{article.content ? article.content.replace(/[#*【】→\s]/g, '').substring(0, 150) : ''}</p>
      <div className="flex items-center gap-3 mt-2 text-xs text-claude-muted">
        <span>{article.createdAt ? new Date(article.createdAt).toLocaleDateString() : ''}</span>
        <span>{article.viewCount || 0} 阅读</span>
        <span>{article.likeCount || 0} 点赞</span>
        <span>{article.commentCount || 0} 评论</span>
      </div>
    </a>
  );

  if (loading && !stats) {
    return (
      <div className="flex items-center justify-center py-20 text-claude-muted">
        <div className="animate-spin w-6 h-6 border-2 border-claude-border border-t-claude-text rounded-full" />
      </div>
    );
  }

  return (
    <div className="animate-fade-in max-w-4xl mx-auto">
      <div className="flex items-center gap-4 mb-6 pb-6 border-b border-claude-border">
        <div className="relative">
              {avatar ? <img src={mediaUrl(avatar)} alt="avatar" className="w-16 h-16 rounded-full object-cover border-2 border-claude-border" /> :
            <div className="w-16 h-16 rounded-full bg-claude-hover flex items-center justify-center text-xl text-claude-muted">{(currentUser?.nickname || currentUser?.username || '?')[0]}</div>}
          {showBadge && unreadCount > 0 && (
            <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-red-500 text-white text-[10px] flex items-center justify-center">{unreadCount}</span>
          )}
        </div>
        <div>
          <h1 className="text-xl font-semibold">{currentUser?.nickname || currentUser?.username}</h1>
          <p className="text-sm text-claude-muted">账号：{currentUser?.username}</p>
        </div>
        {stats && (
          <div className="flex items-center gap-4 ml-auto text-sm text-claude-muted">
            <button onClick={() => handleTabClick('articles')} className="hover:text-claude-text transition-colors cursor-pointer"><strong className="text-claude-text">{stats.publishedCount}</strong> 作品</button>
            <button onClick={() => handleTabClick('likes')} className="hover:text-claude-text transition-colors cursor-pointer"><strong className="text-claude-text">{stats.totalLikes}</strong> 获赞</button>
            <button onClick={() => handleTabClick('comments')} className="hover:text-claude-text transition-colors cursor-pointer"><strong className="text-claude-text">{stats.totalComments}</strong> 评论</button>
            {myProfile && (
              <><button onClick={() => { loadFollowers(); setShowFollowerPanel('followers'); }} className="hover:text-claude-text transition-colors cursor-pointer"><strong className="text-claude-text">{myProfile.followerCount || 0}</strong> 粉丝</button>
              <button onClick={() => { loadFollowing(); setShowFollowerPanel('following'); }} className="hover:text-claude-text transition-colors cursor-pointer"><strong className="text-claude-text">{myProfile.followingCount || 0}</strong> 关注</button></>
            )}
          </div>
        )}
      </div>

      <DragSegmented scrollable className="profile-tabs mb-6" value={tab} onChange={handleTabClick} ariaLabel="个人中心栏目，可左右滑动查看更多" options={tabs.map(t => ({ value: t.key, label: <>{t.label}{t.key === 'notifications' && unreadCount > 0 && <span className="segment-count">{unreadCount}</span>}{t.key === 'likes' && unreadLikes > 0 && <span className="segment-dot" />}{t.key === 'comments' && unreadComments > 0 && <span className="segment-dot" />}{t.key === 'access-reqs' && unreadAccessReqs > 0 && <span className="segment-dot" />}</> }))} />

      {tab === 'articles' && (
        <div className="space-y-3">
          {articles.length === 0 ? <p className="text-center py-12 text-claude-muted">还没有发布过作品</p> :
            articles.map(a => <ArticleItem key={a.id} article={a} link={'/article/' + a.id} />)}
        </div>
      )}

      {tab === 'drafts' && (
        <div className="space-y-3">
          {drafts.length === 0 ? (
            <div className="text-center py-12"><p className="text-claude-muted mb-3">还没有草稿</p>
              <a href="/editor/new" className="px-4 py-2 rounded-md bg-claude-text text-white text-sm hover:opacity-90">开始写作</a></div>
          ) : drafts.map(a => <ArticleItem key={a.id} article={a} link={'/editor/' + a.id} />)}
        </div>
      )}

      {tab === 'likes' && (
        <div className="space-y-3">
          <DragSegmented className="sub-tabs" value={likeTab} onChange={setLikeTab} ariaLabel="点赞分类" options={[{ value: 'sent', label: '我发出的' }, { value: 'received', label: '收到的' }]} />
          {likeTab === 'sent' ? (
            likedArticles.length === 0 ? <p className="text-center py-12 text-claude-muted">还没有点赞的文章</p> :
              likedArticles.map((a: any) => <ArticleItem key={a.id} article={a} link={'/article/' + a.id} />)
          ) : (
            <div className="space-y-2">
              {notifications.filter((n: any) => n.type === 'like').length === 0 ? <p className="text-center py-12 text-claude-muted">还没有人赞过你的文章</p> :
                notifications.filter((n: any) => n.type === 'like').map((n: any) => {
                  const isNew = justArrivedIds.has(n.id);
                  return (
                  <a key={n.id} href={n.articleId ? '/article/' + n.articleId + '?highlight=' + n.commentId : undefined}
                    onClick={(e) => { if (!n.articleId) { e.preventDefault(); markAsRead(n.id); } }}
                    className={'block p-3 rounded-lg border transition-all cursor-pointer ' + (n.isRead ? 'bg-claude-card border-claude-border' : 'bg-blue-50 border-blue-200') + (isNew ? ' animate-new-item' : '') + ' hover:border-claude-accent'}>
                    <p className="text-sm">{n.content}</p>
                    <p className="text-xs text-claude-muted mt-1">{new Date(n.createdAt).toLocaleDateString()}</p>
                  </a>
                  );
                })}
            </div>
          )}
        </div>
      )}

      {tab === 'comments' && (
        <div>
          <DragSegmented className="sub-tabs mb-4" value={commentTab} onChange={setCommentTab} ariaLabel="评论分类" options={[{ value: 'sent', label: '我发出的' }, { value: 'received', label: '收到的' }]} />
          {commentTab === 'sent' && (
            <div className="space-y-3">
              {myComments.length === 0 ? <p className="text-center py-12 text-claude-muted">还没有评论</p> :
                myComments.map((c: any) => (
                  <a key={c.id} href={'/article/' + c.articleId} className="block p-4 rounded-lg bg-claude-card border border-claude-border hover:border-claude-accent transition-all">
                    <div className="flex items-center justify-between">
                      <p className="text-sm line-clamp-2 flex-1 min-w-0">{c.content}</p>
                      <button onClick={async (e) => { e.preventDefault(); if (confirm('确定删除此评论？')) { try { await api.deleteComment(c.id); loadComments(); } catch {} } }} className="text-red-400 hover:text-red-600 text-xs ml-2 flex-shrink-0">删除</button>
                    </div>
                    <p className="text-xs text-claude-muted mt-1">{new Date(c.createdAt).toLocaleDateString()}</p>
                  </a>
                ))}
            </div>
          )}
          {commentTab === 'received' && (
            <div className="space-y-2">
              {receivedComments.length === 0 && notifications.filter((n: any) => n.type === 'comment').length === 0 ? <p className="text-center py-12 text-claude-muted">还没有人评论你的文章</p> : <></>}
              {receivedComments.map((c: any) => (
                <a key={'c-' + c.id} href={'/article/' + c.articleId} className="block p-4 rounded-lg bg-claude-card border border-claude-border hover:border-claude-accent transition-all">
                  <div className="flex items-center gap-2 text-xs text-claude-muted mb-1">
                    <span className="font-medium text-claude-text">{c.authorName || '用户' + c.userId}</span>
                    <span>{new Date(c.createdAt).toLocaleDateString()}</span>
                  </div>
                  <p className="text-sm line-clamp-2">{c.content}</p>
                </a>
              ))}
              {notifications.filter((n: any) => n.type === 'comment').map((n: any) => {
                const isNew = justArrivedIds.has(n.id);
                const highlightParam = n.commentId ? '?highlight=' + n.commentId : '';
                const linkHref = n.articleId ? '/article/' + n.articleId + highlightParam : undefined;
                return (
                <a key={'n-' + n.id} href={linkHref}
                  onClick={(e) => { if (!linkHref) { e.preventDefault(); markAsRead(n.id); } }}
                  className={'block p-3 rounded-lg border transition-all cursor-pointer ' + (n.isRead ? 'bg-claude-card border-claude-border' : 'bg-blue-50 border-blue-200') + (isNew ? ' animate-new-item' : '') + ' hover:border-claude-accent'}>
                  <p className="text-sm">{n.content}</p>
                  <p className="text-xs text-claude-muted mt-1">{new Date(n.createdAt).toLocaleDateString()}</p>
                </a>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'notifications' && (
        <div className="space-y-2">
          {notifications.filter((n: any) => n.type === 'system' || n.type === 'follow').length === 0 ? <p className="text-center py-12 text-claude-muted">暂无系统通知</p> :
            notifications.filter((n: any) => n.type === 'system' || n.type === 'follow').map((n: any) => {
              const isNew = justArrivedIds.has(n.id);
              const linkHref = n.articleId ? '/article/' + n.articleId : undefined;
              return (
              <a key={n.id} href={linkHref}
                onClick={(e) => { if (!linkHref) { e.preventDefault(); markAsRead(n.id); } }}
                className={'block p-4 rounded-lg border transition-all cursor-pointer ' + (n.isRead ? 'bg-claude-card border-claude-border' : 'bg-blue-50 border-blue-200') + (isNew ? ' animate-new-item' : '') + ' hover:border-claude-accent'}>
                <div className="flex items-center gap-2">
                  <span className={'text-xs px-1.5 py-0.5 rounded ' + notifTypeColor(n.type)}>{notifTypeLabel(n.type)}</span>
                  {!n.isRead && <span className="w-2 h-2 rounded-full bg-red-500" />}
                </div>
                <p className="text-sm mt-1">{n.content}</p>
                <p className="text-xs text-claude-muted mt-1">{new Date(n.createdAt).toLocaleDateString()}</p>
              </a>
              );
            })}
        </div>
      )}

      {tab === 'settings' && (
        <div className="max-w-md">
          <div className="space-y-4">
            <div>
              <label className="block text-sm text-claude-muted mb-2">头像</label>
              <div className="flex items-center gap-4">
                {avatar ? <img src={mediaUrl(avatar)} alt="" className="w-20 h-20 rounded-full object-cover border-2 border-claude-border" /> :
                  <div className="w-20 h-20 rounded-full bg-claude-hover flex items-center justify-center text-2xl text-claude-muted">{(currentUser?.nickname || currentUser?.username || '?')[0]}</div>}
                <div>
                  <button onClick={() => fileInputRef.current?.click()} disabled={uploadingAvatar}
                    className="px-3 py-1.5 rounded-md border border-claude-border text-sm text-claude-muted hover:text-claude-text hover:border-claude-accent">{uploadingAvatar ? '上传中...' : '更换头像'}</button>
                  <p className="text-xs text-claude-muted/60 mt-1">支持 PNG, JPG, GIF, WebP, BMP</p>
                  <input ref={fileInputRef} type="file" accept="image/png,image/jpeg,image/gif,image/webp,image/bmp" onChange={handleAvatarUpload} className="hidden" />
                </div>
              </div>
            </div>
            <div>
              <label className="block text-sm text-claude-muted mb-1">昵称</label>
              <input type="text" value={nickname} onChange={e => setNickname(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-claude-border bg-claude-card focus:outline-none focus:border-claude-accent" />
            </div>
            <div className="pt-4 border-t border-claude-border">
              <button onClick={() => setShowPasswordModal(true)}
                className="px-4 py-2 rounded-md border border-claude-border text-sm text-claude-muted hover:text-claude-text hover:border-claude-accent">修改密码</button>
            </div>
            <div className="pt-4 border-t border-claude-border">
              <div className="flex items-center justify-between">
                <span className="text-sm text-claude-muted">手势密保</span>
                <span className="text-xs text-green-600">{hasGesture ? '已设置' : '未设置'}</span>
              </div>
              <button onClick={() => setShowGesturePanel(!showGesturePanel)}
                className="mt-2 px-4 py-2 rounded-md border border-claude-border text-sm text-claude-muted hover:text-claude-text">{showGesturePanel ? '收起' : hasGesture ? '重新设置' : '设置手势密保'}</button>
              {showGesturePanel && (
                <div className="mt-3 bg-claude-card border border-claude-border rounded-lg p-4">
                  <p className="text-xs text-red-500 mb-3">忘记密码后唯一重置密码方式</p>
                  <div className="grid grid-cols-3 gap-4 w-48 mx-auto">
                    {gestureDots.map(dot => (
                      <button key={dot} onClick={() => handleGestureDot(dot)}
                        className={'w-12 h-12 rounded-full border-2 transition-all ' + (gesturePattern.includes(dot) ? 'border-claude-text bg-claude-text text-white' : 'border-claude-border hover:border-claude-accent') + ' flex items-center justify-center text-sm'}>
                        {gesturePattern.includes(dot) ? gesturePattern.indexOf(dot) + 1 : ''}
                      </button>
                    ))}
                  </div>
                  {gesturePattern.length >= 2 && <p className="text-xs text-claude-muted text-center mt-2">已连接：{gesturePattern.join(' ')}</p>}
                  <div className="flex items-center justify-center gap-3 mt-3">
                    <button onClick={clearGesture} className="px-3 py-1.5 text-xs rounded border border-claude-border text-claude-muted hover:text-claude-text">清除</button>
                    <button onClick={saveGesture} disabled={gesturePattern.length < 5}
                      className="px-3 py-1.5 text-xs rounded bg-claude-text text-white hover:opacity-90 disabled:opacity-50">保存设置</button>
                  </div>
                </div>
              )}
            </div>
            <div className="pt-4 border-t border-claude-border">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={showBadge} onChange={handleToggleBadge} className="rounded border-claude-border" />
                <span className="text-sm text-claude-muted">显示未读消息红点</span>
              </label>
            </div>
            <button onClick={handleSaveProfile} disabled={saving}
              className="px-6 py-2 rounded-lg bg-claude-text text-white text-sm hover:opacity-90 disabled:opacity-50">{saving ? '保存中...' : '保存设置'}</button>
            <div className="pt-5 mt-2 border-t border-red-200">
              <div className="rounded-xl border border-red-200 bg-red-50/60 p-4">
                <h3 className="text-sm font-medium text-red-700">危险操作</h3>
                <p className="mt-1 text-xs leading-5 text-red-600/80">注销后账号及文章、评论、消息、关注和点赞等数据将永久删除，无法恢复。</p>
                <button type="button" onClick={() => { setDeleteAccountError(''); setShowDeleteAccountModal(true); }}
                  className="mt-3 px-4 py-2 rounded-md border border-red-300 bg-white text-sm text-red-600 hover:bg-red-600 hover:text-white">注销账号</button>
              </div>
            </div>
          </div>
          {showPasswordModal && (
            <div className="fixed inset-0 bg-black/20 flex items-center justify-center z-50">
              <div className="bg-claude-card rounded-xl p-6 w-full max-w-sm mx-4 animate-slide-up">
                <h3 className="font-medium mb-4">修改密码</h3>
                <div className="space-y-3">
                  <div><label className="text-xs text-claude-muted mb-1 block">旧密码</label>
                    <input type="password" value={oldPassword} onChange={e => setOldPassword(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-claude-border bg-claude-hover text-sm" /></div>
                  <div><label className="text-xs text-claude-muted mb-1 block">新密码</label>
                    <input type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-claude-border bg-claude-hover text-sm" minLength={8} maxLength={72} /></div>
                  {passwordError && <p className="text-red-500 text-xs">{passwordError}</p>}
                  <button onClick={handleChangePassword} disabled={changingPassword}
                    className="w-full py-2 rounded-lg bg-claude-text text-white text-sm hover:opacity-90 disabled:opacity-50">{changingPassword ? '修改中...' : '确认修改'}</button>
                  <button onClick={() => setShowPasswordModal(false)}
                    className="w-full py-2 text-sm text-claude-muted hover:text-claude-text">取消</button>
                </div>
              </div>
            </div>
          )}
          {showDeleteAccountModal && (
            <div className="fixed inset-0 bg-black/35 flex items-center justify-center z-50 p-4" onMouseDown={() => !deletingAccount && setShowDeleteAccountModal(false)}>
              <div className="bg-claude-card rounded-xl p-6 w-full max-w-sm shadow-2xl animate-slide-up" onMouseDown={event => event.stopPropagation()}>
                <h3 className="text-lg font-semibold text-red-700">永久注销账号</h3>
                <p className="mt-2 text-xs leading-5 text-claude-muted">此操作无法撤销。请输入当前密码，并输入“注销账号”完成确认。</p>
                <div className="space-y-3 mt-5">
                  <div><label className="text-xs text-claude-muted mb-1 block">当前密码</label>
                    <input type="password" value={deleteAccountPassword} onChange={event => { setDeleteAccountPassword(event.target.value); setDeleteAccountError(''); }} autoComplete="current-password"
                      className="w-full px-3 py-2 rounded-lg border border-claude-border bg-claude-hover text-sm" /></div>
                  <div><label className="text-xs text-claude-muted mb-1 block">请输入“注销账号”</label>
                    <input type="text" value={deleteAccountConfirm} onChange={event => { setDeleteAccountConfirm(event.target.value); setDeleteAccountError(''); }} placeholder="注销账号"
                      className="w-full px-3 py-2 rounded-lg border border-red-200 bg-red-50/40 text-sm" /></div>
                  {deleteAccountError && <p className="text-red-600 text-xs">{deleteAccountError}</p>}
                  <button type="button" onClick={handleDeleteAccount} disabled={deletingAccount || !deleteAccountPassword || deleteAccountConfirm !== '注销账号'}
                    className="w-full py-2 rounded-lg bg-red-600 text-white text-sm hover:bg-red-700 disabled:opacity-40">{deletingAccount ? '正在注销...' : '确认永久注销'}</button>
                  <button type="button" onClick={() => { setShowDeleteAccountModal(false); setDeleteAccountPassword(''); setDeleteAccountConfirm(''); setDeleteAccountError(''); }} disabled={deletingAccount}
                    className="w-full py-2 text-sm text-claude-muted hover:text-claude-text disabled:opacity-40">取消</button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'access-reqs' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-medium">收到的访问申请</h3>
            <span className="text-xs text-claude-muted">共 {pendingRequests.filter((r: any) => r.status === 'pending').length} 条待审批</span>
          </div>
          {pendingRequests.length === 0 ? (
            <p className="text-center py-8 text-claude-muted">暂无待审批的申请</p>
          ) : (
            <div className="space-y-2 mb-6">
              {pendingRequests.map((r: any) => (
                <div key={r.id} className="p-3 rounded-lg bg-claude-card border border-claude-border">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0 cursor-pointer" onClick={() => setDetailRequest(r)}>
                      <div className="flex items-center gap-2 mb-1">
                        <div className="w-6 h-6 rounded-full bg-claude-hover flex items-center justify-center text-xs overflow-hidden flex-shrink-0">
                            {r.requesterAvatar ? <img src={mediaUrl(r.requesterAvatar)} alt="" className="w-full h-full object-cover" /> : (r.requesterName || '?')[0]}
                        </div>
                        <a href={'/user/' + r.requesterId} onClick={e => e.stopPropagation()} className="text-sm font-medium truncate hover:text-claude-accent hover:underline">{r.requesterName || '用户 ' + r.requesterId}</a>
                      </div>
                      <p className="text-xs text-claude-muted line-clamp-2" title={r.reason}>申请理由：{r.reason}</p>
                      <p className="text-xs text-claude-muted/60 mt-0.5">文章：{r.articleTitle || '文章 ' + r.articleId} · {new Date(r.createdAt).toLocaleDateString()}</p>
                    </div>
                    <div className="flex flex-col items-end gap-1 flex-shrink-0">
                      <span className={'text-xs px-1.5 py-0.5 rounded ' + (r.status === 'approved' ? 'bg-green-100 text-green-600' : r.status === 'rejected' ? 'bg-red-100 text-red-600' : 'bg-yellow-100 text-yellow-600')}>
                        {r.status === 'approved' ? '已通过' : r.status === 'rejected' ? '已拒绝' : '待审批'}
                      </span>
                    </div>
                  </div>
                  {r.status === 'pending' && (
                    <div className="flex gap-2 mt-2 pt-2 border-t border-claude-border">
                      <button onClick={() => approveRequest(r.id)} className="px-3 py-1.5 text-xs rounded-md bg-green-500 text-white hover:bg-green-600 transition-colors">通过</button>
                      <button onClick={() => rejectRequest(r.id)} className="px-3 py-1.5 text-xs rounded-md bg-red-500 text-white hover:bg-red-600 transition-colors">拒绝</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          <h3 className="text-sm font-medium mb-2">我提交的访问申请</h3>
          {myAccessRequests.length === 0 ? (
            <p className="text-center py-8 text-claude-muted">暂无申请记录</p>
          ) : (
            <div className="space-y-2">
              {myAccessRequests.map((r: any) => (
                <div key={r.id} className="p-3 rounded-lg bg-claude-card border border-claude-border">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium truncate max-w-[200px]">{r.articleTitle || '文章 ' + r.articleId}</p>
                    <span className={'text-xs px-1.5 py-0.5 rounded ' + (r.status === 'approved' ? 'bg-green-100 text-green-600' : r.status === 'rejected' ? 'bg-red-100 text-red-600' : 'bg-yellow-100 text-yellow-600')}>
                      {r.status === 'approved' ? '已通过' : r.status === 'rejected' ? '已拒绝' : '待审批'}
                    </span>
                  </div>
                  <p className="text-xs text-claude-muted mt-1 line-clamp-2">理由：{r.reason}</p>
                  {r.reply && <p className="text-xs text-claude-muted mt-0.5">回复：{r.reply}</p>}
                  <p className="text-xs text-claude-muted/60 mt-1">{new Date(r.createdAt).toLocaleDateString()}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'admin' && userRole === 'admin' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-medium">待审批的访问申请</h3>
            <span className="text-xs text-claude-muted">共 {pendingRequests.filter((r: any) => r.status === 'pending').length} 条待审批</span>
          </div>
          {pendingRequests.length === 0 ? (
            <p className="text-center py-8 text-claude-muted">暂无待审批的申请</p>
          ) : (
            <div className="space-y-2 mb-6">
              {pendingRequests.map((r: any) => (
                <div key={r.id} className="p-3 rounded-lg bg-claude-card border border-claude-border">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium truncate max-w-[200px]">{r.articleTitle || '文章 ' + r.articleId}</p>
                    <span className={'text-xs px-1.5 py-0.5 rounded ' + (r.status === 'approved' ? 'bg-green-100 text-green-600' : r.status === 'rejected' ? 'bg-red-100 text-red-600' : 'bg-yellow-100 text-yellow-600')}>
                      {r.status === 'approved' ? '已通过' : r.status === 'rejected' ? '已拒绝' : '待审批'}
                    </span>
                  </div>
                  <p className="text-xs text-claude-muted mt-1">申请者：{r.requesterName || '用户 ' + r.requesterId} | 理由：{r.reason}</p>
                  {r.reply && <p className="text-xs text-claude-muted mt-0.5">回复：{r.reply}</p>}
                  <p className="text-xs text-claude-muted/60 mt-1">{new Date(r.createdAt).toLocaleDateString()}</p>
                  {r.status === 'pending' && (
                    <div className="flex gap-2 mt-2">
                      <button onClick={() => approveRequest(r.id)} className="px-3 py-1.5 text-xs rounded-md bg-green-500 text-white hover:bg-green-600 transition-colors">通过</button>
                      <button onClick={() => rejectRequest(r.id)} className="px-3 py-1.5 text-xs rounded-md bg-red-500 text-white hover:bg-red-600 transition-colors">拒绝</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* User management */}
          <h3 className="text-sm font-medium mb-3 mt-6">用户管理</h3>
          {adminUsers.length > 0 && (
            <div className="space-y-2 mb-6">
              {adminUsers.map((u: any) => (
                <div key={u.id} className="flex items-center justify-between p-3 rounded-lg bg-claude-card border border-claude-border">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-claude-hover flex items-center justify-center text-xs">{u.nickname?.[0] || u.username[0]}</div>
                    <div><p className="text-sm font-medium">{u.nickname || u.username}</p><p className="text-xs text-claude-muted">ID: {u.id} &middot; {u.role}</p></div>
                  </div>
                  <div className="flex items-center gap-2">
                    {u.isBanned ? (
                      <button onClick={() => handleAdminBan(u.id, false)} className="px-2 py-1 text-xs rounded bg-green-100 text-green-700 hover:bg-green-200">解封</button>
                    ) : (<button onClick={() => handleAdminBan(u.id, true)} className="px-2 py-1 text-xs rounded bg-red-100 text-red-700 hover:bg-red-200">封禁</button>)}
                    {u.isMuted ? (
                      <button onClick={() => handleAdminMute(u.id, false)} className="px-2 py-1 text-xs rounded bg-green-100 text-green-700 hover:bg-green-200">解禁</button>
                    ) : (<button onClick={() => handleAdminMute(u.id, true)} className="px-2 py-1 text-xs rounded bg-yellow-100 text-yellow-700 hover:bg-yellow-200">禁言</button>)}
                    <button onClick={() => handleAdminDeleteArticle(u.id)} className="px-2 py-1 text-xs rounded bg-red-100 text-red-700 hover:bg-red-200">删除所有文章</button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="flex gap-1 p-1 rounded-lg bg-claude-hover w-fit overflow-x-auto">
            {[
              { key: 'follows', label: '关注管理' },
            ].map(st => (
              <button key={st.key} onClick={() => setAdminSubTab(st.key)}
                className={'px-3 py-1.5 text-sm rounded-md whitespace-nowrap transition-all ' + (adminSubTab === st.key ? 'bg-claude-card shadow-sm text-claude-text' : 'text-claude-muted hover:text-claude-text')}>
                {st.label}
              </button>
            ))}
          </div>
          {adminSubTab === 'follows' && (
            <div className="space-y-2">
              {adminFollows.length === 0 ? <p className="text-center py-8 text-claude-muted">暂无关注关系</p> : (
                adminFollows.map((f: any) => (
                  <div key={f.id} className="flex items-center justify-between p-3 rounded-lg bg-claude-card border border-claude-border">
                    <div className="flex items-center gap-2 text-sm">
                      <span className="font-medium">{f.followerName || '用户 ' + f.followerId}</span>
                      <span className="text-claude-muted">&rarr;</span>
                      <span className="font-medium">{f.followeeName || '用户 ' + f.followeeId}</span>
                      <span className="text-xs text-claude-muted ml-2">{f.createdAt ? new Date(f.createdAt).toLocaleDateString() : ''}</span>
                    </div>
                    <button onClick={() => handleDeleteFollow(f.id)} className="px-2 py-1 text-xs rounded bg-red-100 text-red-700 hover:bg-red-200">删除</button>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* 粉丝/关注侧滑面板 */}
      {showFollowerPanel && (
        <div className="fixed inset-0 bg-black/20 flex items-center justify-center z-50">
          <div className="bg-claude-card rounded-xl p-6 w-full max-w-md mx-4 animate-slide-up max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-medium">{showFollowerPanel === 'followers' ? '我的粉丝' : '我的关注'}</h3>
              <button onClick={() => setShowFollowerPanel(null)} className="text-claude-muted hover:text-claude-text text-sm">关闭</button>
            </div>
            <div className="space-y-2 overflow-y-auto flex-1">
              {(showFollowerPanel === 'followers' ? myFollowers : myFollowing).length === 0 ? (
                <p className="text-center py-8 text-claude-muted">{showFollowerPanel === 'followers' ? '还没有粉丝' : '还没有关注的人'}</p>
              ) : (
                (showFollowerPanel === 'followers' ? myFollowers : myFollowing).map((f: any) => (
                  <a key={f.id} href={'/user/' + f.id} onClick={() => setShowFollowerPanel(null)}
                    className="flex items-center gap-3 p-3 rounded-lg bg-claude-card border border-claude-border hover:border-claude-accent transition-all">
                    <div className="w-8 h-8 rounded-full bg-claude-hover flex items-center justify-center text-xs overflow-hidden">
                            {f.avatar ? <img src={mediaUrl(f.avatar)} alt="" className="w-full h-full object-cover" /> : (f.nickname || f.username || '?')[0]}
                    </div>
                    <div><p className="text-sm font-medium">{f.nickname || f.username}</p>
                    <p className="text-xs text-claude-muted">{f.followedAt ? '关注于 ' + new Date(f.followedAt).toLocaleDateString() : ''}</p></div>
                  </a>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* 访问申请详情弹窗 */}
      {detailRequest && (
        <div className="fixed inset-0 bg-black/20 flex items-center justify-center z-50">
          <div className="bg-claude-card rounded-xl p-6 w-full max-w-lg mx-4 animate-slide-up">
            <h3 className="font-medium mb-4">访问申请详情</h3>
            <div className="space-y-3 text-sm">
              <div>
                <span className="text-claude-muted">申请者：</span>
                <span className="font-medium">
                  <a href={'/user/' + detailRequest.requesterId} className="hover:text-claude-accent hover:underline">{detailRequest.requesterName || '用户 ' + detailRequest.requesterId}</a>
                </span>
              </div>
              <div>
                <span className="text-claude-muted">文章：</span>
                <a href={'/article/' + detailRequest.articleId} className="hover:text-claude-accent hover:underline">{detailRequest.articleTitle || '文章 ' + detailRequest.articleId}</a>
              </div>
              <div>
                <span className="text-claude-muted">申请理由：</span>
                <p className="mt-1 p-2 rounded bg-claude-hover whitespace-pre-wrap">{detailRequest.reason}</p>
              </div>
              <div>
                <span className="text-claude-muted">状态：</span>
                <span className={'text-xs px-1.5 py-0.5 rounded ' + (detailRequest.status === 'approved' ? 'bg-green-100 text-green-600' : detailRequest.status === 'rejected' ? 'bg-red-100 text-red-600' : 'bg-yellow-100 text-yellow-600')}>
                  {detailRequest.status === 'approved' ? '已通过' : detailRequest.status === 'rejected' ? '已拒绝' : '待审批'}
                </span>
              </div>
              <div>
                <span className="text-claude-muted">申请时间：</span>
                <span>{new Date(detailRequest.createdAt).toLocaleString()}</span>
              </div>
              {detailRequest.reply && (
                <div>
                  <span className="text-claude-muted">回复：</span>
                  <p className="mt-1 p-2 rounded bg-claude-hover">{detailRequest.reply}</p>
                </div>
              )}
              {detailRequest.status === 'pending' && (
                <div className="flex gap-2 pt-2">
                  <button onClick={() => { approveRequest(detailRequest.id); setDetailRequest(null); }} className="flex-1 py-2 rounded-lg bg-green-500 text-white hover:bg-green-600 text-sm transition-colors">通过</button>
                  <button onClick={() => { rejectRequest(detailRequest.id); setDetailRequest(null); }} className="flex-1 py-2 rounded-lg bg-red-500 text-white hover:bg-red-600 text-sm transition-colors">拒绝</button>
                </div>
              )}
            </div>
            <button onClick={() => setDetailRequest(null)} className="w-full mt-4 py-2 rounded-lg border border-claude-border text-sm text-claude-muted hover:text-claude-text">关闭</button>
          </div>
        </div>
      )}
      {avatarCropFile && <ImageCropper file={avatarCropFile} title="裁切头像" initialAspect={1} aspects={[1]} onCancel={() => setAvatarCropFile(null)} onConfirm={uploadCroppedAvatar} />}
      <style>{`@keyframes newItemPulse { 0%,100% { background-color: transparent; } 30%,70% { background-color: #fff7ed; } } .animate-new-item { animation: newItemPulse 2.5s ease-in-out; }`}</style>
    </div>
  );
}
