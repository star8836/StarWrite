'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { api, mediaUrl } from '@/lib/api';
import { useAuthStore } from '@/stores/auth';

export default function UserProfilePage() {
  const params = useParams();
  const { user: currentUser, isLoggedIn } = useAuthStore();
  const [articles, setArticles] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<any>(null);
  const [following, setFollowing] = useState(false);
  const [followedBy, setFollowedBy] = useState(false);
  const userId = Number(params.id);
  const isSelf = currentUser?.id === userId;

  useEffect(() => {
    loadUserProfile();
    loadUserArticles();
    if (isLoggedIn && !isSelf) {
      api.getMessageRelationship(userId).then(r => { setFollowing(r.following); setFollowedBy(r.followedBy); }).catch(() => {});
    }
  }, [userId, isLoggedIn]);

  async function loadUserProfile() {
    try { const p = await api.getUserProfile(userId); setProfile(p); } catch {}
  }

  async function loadUserArticles() {
    setLoading(true);
    try {
      const data = await api.getUserArticles(userId);
      setArticles(data.records || []);
    } catch {}
    setLoading(false);
  }

  const handleFollow = async () => {
    if (!isLoggedIn) return;
    try {
      if (following) {
        await api.unfollowUser(userId);
        setFollowing(false);
        setProfile((p: any) => ({ ...p, followerCount: Math.max(0, p.followerCount - 1) }));
      } else {
        await api.followUser(userId);
        setFollowing(true);
        setProfile((p: any) => ({ ...p, followerCount: (p.followerCount || 0) + 1 }));
      }
    } catch (err: any) {
      alert(err.message || (following ? '取消关注失败' : '关注失败'));
    }
  };

  return (
    <div className="animate-fade-in max-w-4xl mx-auto">
      <div className="flex items-center gap-4 mb-6 pb-6 border-b border-claude-border">
        <div className="w-16 h-16 rounded-full bg-claude-hover flex items-center justify-center text-xl text-claude-muted overflow-hidden">
          {profile?.avatar ? <img src={mediaUrl(profile.avatar)} alt={profile?.nickname || profile?.username || '头像'} className="w-full h-full object-cover" /> : (profile?.nickname || profile?.username || '?')[0]}
        </div>
        <div className="flex-1">
          <h1 className="text-xl font-semibold">{profile?.nickname || profile?.username || '用户 ' + userId}</h1>
          <p className="text-sm text-claude-muted">账号：{profile?.username}</p>
          {profile?.bio && <p className="text-sm text-claude-muted mt-1">{profile.bio}</p>}
        </div>
        {!isSelf && isLoggedIn && (
          <div className="flex gap-2">
          {following && <a href={'/chat/' + userId} className="px-4 py-1.5 rounded-md text-sm border border-claude-border bg-white">发消息</a>}
          <button onClick={handleFollow}
            className={'px-4 py-1.5 rounded-md text-sm transition-all ' + (following ? 'border border-claude-border text-claude-muted hover:text-claude-text' : 'bg-claude-text text-white hover:opacity-90')}>
            {following ? (followedBy ? '互相关注' : '已关注') : (followedBy ? '回关' : '关注')}
          </button>
          </div>
        )}
        {profile && (
          <div className="flex items-center gap-4 text-sm text-claude-muted">
            <span><strong className="text-claude-text">{profile.articleCount || 0}</strong> 作品</span>
            <span><strong className="text-claude-text">{profile.followerCount || 0}</strong> 粉丝</span>
            <span><strong className="text-claude-text">{profile.followingCount || 0}</strong> 关注</span>
          </div>
        )}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20 text-claude-muted">
          <div className="animate-spin w-6 h-6 border-2 border-claude-border border-t-claude-text rounded-full" />
        </div>
      ) : articles.length === 0 ? (
        <div className="text-center py-20 text-claude-muted">暂无文章</div>
      ) : (
        <div className="space-y-3">
          {articles.map((article: any) => (
            <a key={article.id} href={'/article/' + article.id}
              className="block p-4 rounded-lg bg-claude-card border border-claude-border hover:border-claude-accent transition-all">
              <div className="flex items-center justify-between">
                <h3 className="font-medium">{article.title}</h3>
                <span className="text-xs text-claude-muted">
                  {article.visibility === 'public' ? '公开' : article.visibility === 'private' ? '私密' : '仅标题'}
                </span>
              </div>
              <p className="text-sm text-claude-muted mt-1 line-clamp-1">{article.summary}</p>
              <div className="flex items-center gap-3 mt-2 text-xs text-claude-muted">
                <span>{new Date(article.createdAt).toLocaleDateString()}</span>
                <span>{article.viewCount || 0} 阅读</span>
                <span>{article.likeCount || 0} 点赞</span>
                <span className={'px-1.5 py-0.5 rounded text-xs ' + (article.status === 'published' ? 'bg-green-50 text-green-600' : 'bg-yellow-50 text-yellow-600')}>
                  {article.status === 'published' ? '已发布' : '草稿'}
                </span>
              </div>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
