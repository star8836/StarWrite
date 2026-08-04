'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { api, mediaUrl } from '@/lib/api';
import { formatDate } from '@/lib/date';
import { useAuthStore } from '@/stores/auth';
import TextInputDialog from '@/components/TextInputDialog';
import CustomSelect from '@/components/CustomSelect';
import ConfirmDialog from '@/components/ConfirmDialog';
import { Flag, X } from 'lucide-react';

export default function UserProfilePage() {
  const params = useParams();
  const { user: currentUser, isLoggedIn } = useAuthStore();
  const [articles, setArticles] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<any>(null);
  const [following, setFollowing] = useState(false);
  const [followedBy, setFollowedBy] = useState(false);
  const [remark, setRemark] = useState('');
  const [remarkDialog, setRemarkDialog] = useState(false);
  const [articlePage, setArticlePage] = useState(1);
  const [articleTotal, setArticleTotal] = useState(0);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('spam');
  const [reportDetails, setReportDetails] = useState('');
  const [reportError, setReportError] = useState('');
  const [reportBusy, setReportBusy] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState('');
  const userId = Number(params.id);
  const isSelf = currentUser?.id === userId;

  const loadUserProfile = useCallback(async () => {
    try { const p = await api.getUserProfile(userId); setProfile(p); setLoadError(''); } catch (error:any) { setLoadError(error.message || '用户资料加载失败'); }
  }, [userId]);

  const loadUserArticles = useCallback(async (page = 1, append = false) => {
    setLoading(true);
    try {
      const data = await api.getUserArticles(userId, page, 20);
      setArticles(current => append ? [...current, ...(data.records || [])] : (data.records || []));
      setArticlePage(page);
      setArticleTotal(Number(data.total || 0));
    } catch (error:any) { setLoadError(error.message || '作品加载失败'); }
    setLoading(false);
  }, [userId]);

  useEffect(() => {
    void loadUserProfile();
    void loadUserArticles();
    if (isLoggedIn && !isSelf) {
      api.getMessageRelationship(userId).then(r => { setFollowing(r.following); setFollowedBy(r.followedBy); }).catch(() => {});
      api.getUserRemark(userId).then(r => setRemark(r.remark || '')).catch(() => {});
    }
  }, [isLoggedIn, isSelf, loadUserArticles, loadUserProfile, userId]);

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
      setNotice(err.message || (following ? '取消关注失败' : '关注失败'));
    }
  };

  const submitUserReport = async () => {
    setReportBusy(true); setReportError('');
    try {
      await api.submitReport('user', userId, reportReason, reportDetails);
      setReportOpen(false); setReportDetails('');
    } catch (error:any) {
      setReportError(error.message || '举报提交失败');
    } finally {
      setReportBusy(false);
    }
  };

  const saveRemark = async (value: string) => {
    try { await api.setUserRemark(userId, value); setRemark(value.trim()); }
    catch (err:any) { setNotice(err.message || '备注保存失败'); }
  };

  return (
    <div className="animate-fade-in max-w-4xl mx-auto public-profile-page">
      <div className="public-profile-hero flex items-center gap-4 mb-6 pb-6 border-b border-claude-border">
        <div className="public-profile-avatar w-16 h-16 rounded-full bg-claude-hover flex items-center justify-center text-xl text-claude-muted overflow-hidden">
          {profile?.avatar ? <img src={mediaUrl(profile.avatar)} alt={profile?.nickname || profile?.username || '头像'} className="w-full h-full object-cover" /> : (profile?.nickname || profile?.username || '?')[0]}
        </div>
        <div className="flex-1">
          <h1 className="text-xl font-semibold">{profile?.nickname || profile?.username || '用户 ' + userId}</h1>
          <p className="text-sm text-claude-muted">账号：{profile?.username}</p>
          {profile?.bio && <p className="text-sm text-claude-muted mt-1">{profile.bio}</p>}
        </div>
        {!isSelf && isLoggedIn && (
          <div className="public-profile-actions flex gap-2">
          <button onClick={() => setRemarkDialog(true)} className="px-4 py-1.5 rounded-md text-sm border border-claude-border bg-transparent">{remark ? `备注：${remark}` : '添加备注'}</button>
          <button type="button" onClick={() => setReportOpen(true)} className="public-profile-report" aria-label="举报用户"><Flag size={16}/><span>举报</span></button>
          {following && <a href={'/chat/' + userId} className="px-4 py-1.5 rounded-md text-sm border border-claude-border bg-white">发消息</a>}
          <button onClick={handleFollow}
            className={'px-4 py-1.5 rounded-md text-sm transition-all ' + (following ? 'border border-claude-border text-claude-muted hover:text-claude-text' : 'bg-claude-text text-white hover:opacity-90')}>
            {following ? (followedBy ? '互相关注' : '已关注') : (followedBy ? '回关' : '关注')}
          </button>
          </div>
        )}
        {profile && (
          <div className="public-profile-stats flex items-center gap-4 text-sm text-claude-muted">
            <span><strong className="text-claude-text">{profile.articleCount || 0}</strong> 作品</span>
            <span><strong className="text-claude-text">{profile.followerCount || 0}</strong> 粉丝</span>
            <span><strong className="text-claude-text">{profile.followingCount || 0}</strong> 关注</span>
          </div>
        )}
      </div>

      {loadError && <div className="content-error-state"><p>{loadError}</p><button type="button" onClick={() => { void loadUserProfile(); void loadUserArticles(); }}>重新加载</button></div>}

      {loading ? (
        <div className="flex items-center justify-center py-20 text-claude-muted">
          <div className="animate-spin w-6 h-6 border-2 border-claude-border border-t-claude-text rounded-full" />
        </div>
      ) : loadError && articles.length === 0 ? null : articles.length === 0 ? (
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
                <span>{formatDate(article.createdAt)}</span>
                <span>{article.viewCount || 0} 阅读</span>
                <span>{article.likeCount || 0} 点赞</span>
                <span className={'px-1.5 py-0.5 rounded text-xs ' + (article.status === 'published' ? 'bg-green-50 text-green-600' : 'bg-yellow-50 text-yellow-600')}>
                  {article.status === 'published' ? '已发布' : '草稿'}
                </span>
              </div>
            </a>
          ))}
          {articles.length < articleTotal && <button type="button" className="comments-load-more" onClick={() => loadUserArticles(articlePage + 1, true)}>加载更多作品</button>}
        </div>
      )}
      <TextInputDialog open={remarkDialog} title="设置用户备注" description="备注只对你可见，留空保存即可删除。" initialValue={remark} placeholder="输入备注名称" onCancel={() => setRemarkDialog(false)} onConfirm={saveRemark} />
      <ConfirmDialog open={Boolean(notice)} title="操作未完成" description={notice} confirmLabel="知道了" showCancel={false} onCancel={() => setNotice('')} onConfirm={() => setNotice('')}/>
      {reportOpen && <div className="system-modal-backdrop" onMouseDown={() => setReportOpen(false)}>
        <section className="system-modal-card report-user-card" role="dialog" aria-modal="true" onMouseDown={event => event.stopPropagation()}>
          <header><div><strong>举报用户</strong><small>{profile?.nickname || profile?.username || `用户 ${userId}`}</small></div><button onClick={() => setReportOpen(false)}><X size={18}/></button></header>
          <div className="system-modal-body space-y-3">
            <label className="auth-field"><span>举报原因</span><CustomSelect value={reportReason} onChange={setReportReason} ariaLabel="举报原因" options={[
              {value:'spam',label:'垃圾广告'},{value:'abuse',label:'辱骂骚扰'},{value:'privacy',label:'隐私泄露'},
              {value:'misinformation',label:'虚假信息'},{value:'other',label:'其他问题'}
            ]}/></label>
            <label className="auth-field"><span>补充说明</span><textarea value={reportDetails} onChange={event => setReportDetails(event.target.value)} maxLength={1000} placeholder="请描述具体问题，便于平台核实"/></label>
            {reportError && <p className="auth-error">{reportError}</p>}
          </div>
          <footer><button onClick={() => setReportOpen(false)}>取消</button><button className="primary-action" disabled={reportBusy} onClick={submitUserReport}>提交举报</button></footer>
        </section>
      </div>}
    </div>
  );
}
