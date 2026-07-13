'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth';

/** 递归评论组件 - 点击非功能区域直接进入回复 */
function CommentItem({ comment, depth, isLoggedIn, currentUserId, onReply, onDelete, onUserClick, allMap, highlightedId }: {
  comment: any;
  depth: number;
  isLoggedIn: boolean;
  currentUserId: number | undefined;
  onReply: (id: number, name: string) => void;
  onDelete: (id: number) => void;
  onUserClick: (userId: number) => void;
  allMap: Map<number, any>;
  highlightedId?: number;
}) {
  const [collapsed, setCollapsed] = useState(depth >= 2);
  const childIds = comment.childIds || [];
  const toggle = () => setCollapsed(v => !v);

  const isOwner = currentUserId && comment.userId === currentUserId;

  // 不同层级使用不同的卡片样式
  const cardBg = depth === 0
    ? 'bg-white border border-gray-200 shadow-sm'
    : depth === 1
      ? 'bg-white border border-gray-100 shadow-sm'
      : 'bg-white border border-gray-50';

  const leftBorder = depth === 0 ? '' : depth === 1 ? 'border-l-4 border-blue-300' : 'border-l-4 border-emerald-300';

  return (
    <div data-comment-id={comment.id}>
      {/* 评论主体 - 所有层级均有卡片样式 */}
      <div className={`p-3 rounded-lg ${cardBg} ${leftBorder}${comment.id === highlightedId ? ' ring-2 ring-yellow-400 animate-pulse-highlight' : ''}`}>
        <div className="flex items-center gap-2 text-xs text-gray-500 mb-1">
          <span className="font-medium text-gray-800 cursor-pointer hover:text-blue-600"
            onClick={(e) => { e.stopPropagation(); onUserClick(comment.userId); }}>
            {comment.authorName || '用户' + comment.userId}
          </span>
          <span>{new Date(comment.createdAt).toLocaleDateString()}</span>
          {childIds.length > 0 && (
            <button onClick={(e) => { e.stopPropagation(); toggle(); }}
              className="text-gray-400 hover:text-gray-700 text-xs px-1.5 py-0.5 rounded hover:bg-gray-100 transition-colors">
              {collapsed ? `展开${childIds.length}条回复` : `收起`}
            </button>
          )}
        </div>
        {/* 点击评论内容区域直接进入回复模式（功能按钮和用户名除外） */}
        <div onClick={() => { if (isLoggedIn) onReply(comment.id, comment.authorName || '用户' + comment.userId); }}
          className="cursor-pointer">
          <p className={depth === 0 ? 'text-sm text-gray-700' : 'text-xs text-gray-600 mt-0.5'}>{comment.content}</p>
        </div>
        <div className="flex items-center gap-2 mt-1.5">
          {isLoggedIn && (
            <button onClick={(e) => { e.stopPropagation(); onReply(comment.id, comment.authorName || '用户' + comment.userId); }}
              className="text-xs text-blue-600 hover:text-white px-2.5 py-1 rounded-md bg-blue-50 hover:bg-blue-500 border border-blue-200 transition-colors">
              回复
            </button>
          )}
          {isOwner && (
            <button onClick={(e) => { e.stopPropagation(); if (confirm('确定删除此评论？')) onDelete(comment.id); }}
              className="text-xs text-red-500 hover:text-white px-2.5 py-1 rounded-md bg-red-50 hover:bg-red-500 border border-red-200 transition-colors">
              删除
            </button>
          )}
        </div>
      </div>
      {/* 嵌套子回复 */}
      {childIds.length > 0 && !collapsed && (
        <div className={depth === 0 ? 'ml-5 mt-2' : 'ml-4 mt-1.5'}>
          {childIds.map((childId: number) => {
            const child = allMap.get(childId);
            return child ? (
              <CommentItem key={child.id} comment={child} depth={depth + 1} isLoggedIn={isLoggedIn} currentUserId={currentUserId} onReply={onReply} onDelete={onDelete} onUserClick={onUserClick} allMap={allMap} highlightedId={highlightedId} />
            ) : null;
          })}
        </div>
      )}
    </div>
  );
}

export default function ArticleDetailPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, isLoggedIn } = useAuthStore();
  const [article, setArticle] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [liked, setLiked] = useState(false);
  const [comments, setComments] = useState<any[]>([]);
  const [commentText, setCommentText] = useState('');
  const [replyTo, setReplyTo] = useState<{ id: number; name: string } | null>(null);
  const [showAccessModal, setShowAccessModal] = useState(false);
  const [accessReason, setAccessReason] = useState('');
  const [following, setFollowing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [highlightCommentId, setHighlightCommentId] = useState<number | null>(() => {
    const h = searchParams.get('highlight');
    return h ? Number(h) : null;
  });

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2000);
  }, []);

  const isRestricted = article && article.visibility === 'title_only' && article.userId !== user?.id;
  const canViewContent = !isRestricted || user?.role === 'admin';

  /** 将扁平评论列表构建为嵌套树 */
  function buildCommentTree(flatComments: any[]): { roots: any[]; allMap: Map<number, any> } {
    const map = new Map<number, any>();
    (flatComments || []).forEach(c => {
      if (c && c.id) map.set(c.id, { ...c, childIds: [] });
    });
    (flatComments || []).forEach(c => {
      if (c && c.parentId && map.has(c.parentId)) {
        map.get(c.parentId).childIds.push(c.id);
      }
    });
    const roots: any[] = [];
    (flatComments || []).forEach(c => {
      if (c && !c.parentId && map.has(c.id)) {
        roots.push(map.get(c.id));
      }
    });
    return { roots, allMap: map };
  }

  useEffect(() => {
    if (params.id) {
      loadArticle(Number(params.id));
    }
  }, [params.id]);

  const [flatMap, setFlatMap] = useState<Map<number, any> | null>(null);

  // Scroll to and highlight target comment when comments load
  const commentListRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!highlightCommentId || !flatMap) return;
    const timer = setTimeout(() => {
      const el = document.querySelector(`[data-comment-id="${highlightCommentId}"]`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 600);
    return () => clearTimeout(timer);
  }, [highlightCommentId, flatMap, comments]);

  async function loadArticle(id: number) {
    setLoading(true);
    try {
      const data = await api.getArticle(id);
      setArticle(data);
      if (isLoggedIn) {
        api.getLikeStatus(id).then(setLiked).catch(() => {});
        if (data.userId && data.userId !== user?.id) {
          api.getFollowStatus(data.userId).then(r => setFollowing(r.following)).catch(() => {});
        }
      }
      loadComments(id);
    } catch (e: any) {
      alert(e.message);
      router.push('/');
    } finally {
      setLoading(false);
    }
  }

  async function handleDelete() {
    if (!confirm('确定删除这篇文章吗？删除后不可恢复。')) return;
    try {
      await api.deleteArticle(article.id);
      alert('删除成功');
      router.push('/');
    } catch (e: any) {
      alert(e.message);
    }
  }

  async function loadComments(id: number) {
    try {
      const data = await api.getComments(id);
      const { roots, allMap } = buildCommentTree(data.records || []);
      setComments(roots);
      setFlatMap(allMap);
    } catch (e) {
      console.error('load comments error', e);
    }
  }

  const handleReply = (commentId: number, name: string) => {
    setReplyTo({ id: commentId, name });
  };

  const totalComments = flatMap ? flatMap.size : 0;

  async function handleLike() {
    if (!isLoggedIn) return router.push('/login');
    try {
      const result = await api.toggleLike(article.id);
      setLiked(result);
      setArticle((prev: any) => ({ ...prev, likeCount: prev.likeCount + (result ? 1 : -1) }));
    } catch {}
  }

  async function handleComment() {
    if (!isLoggedIn) return router.push('/login');
    if (!commentText.trim()) return;
    try {
      await api.createComment(article.id, commentText, replyTo?.id);
      setCommentText('');
      setReplyTo(null);
      loadComments(article.id);
    } catch (err: any) {
      showToast(err.message || '评论失败');
    }
  }

  async function handleDeleteComment(commentId: number) {
    try {
      await api.deleteComment(commentId);
      loadComments(article.id);
      showToast('评论已删除');
    } catch (err: any) {
      showToast(err.message || '删除失败');
    }
  }

  async function handleAccessRequest() {
    if (!isLoggedIn) return router.push('/login');
    try {
      await api.submitAccessRequest(article.id, accessReason);
      alert('申请已提交，请等待作者审核');
      setShowAccessModal(false);
    } catch (e: any) {
      alert(e.message);
    }
  }

  const handleFollow = async () => {
    if (!isLoggedIn) return router.push('/login');
    try {
      if (following) {
        await api.unfollowUser(article.userId);
        setFollowing(false);
        showToast('已取消关注 ' + (article.authorName || '用户'));
      } else {
        await api.followUser(article.userId);
        setFollowing(true);
        showToast('已关注 ' + (article.authorName || '用户'));
      }
    } catch (err: any) {
      showToast(err.message || (following ? '取消关注失败' : '关注失败'));
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-claude-muted">
        <div className="animate-spin w-6 h-6 border-2 border-claude-border border-t-claude-text rounded-full" />
      </div>
    );
  }

  if (!article) return null;

  return (
    <div className="max-w-3xl mx-auto animate-fade-in">
      {article.coverImage && canViewContent && (
        <div className="rounded-xl overflow-hidden mb-8">
          <img src={article.coverImage} alt="" className="w-full object-cover max-h-96" />
        </div>
      )}

      <h1 className="text-3xl font-bold leading-tight mb-4">{article.title}</h1>

      {isRestricted && !canViewContent && (
        <div className="mb-6 p-4 rounded-lg bg-orange-50 border border-orange-200">
          <p className="text-sm text-orange-700">本文仅限标题公开，内容已隐藏。</p>
          <button onClick={() => setShowAccessModal(true)}
            className="mt-2 px-4 py-1.5 rounded-md bg-orange-500 text-white text-sm hover:bg-orange-600 transition-colors">申请访问</button>
        </div>
      )}

      <div className="flex items-center gap-4 text-sm text-claude-muted mb-8 pb-6 border-b border-claude-border">
        <span>{new Date(article.createdAt).toLocaleDateString()}</span>
        <span>{article.viewCount || 0} 阅读</span>
        <span>{article.likeCount || 0} 点赞</span>
        <span>{article.commentCount || 0} 评论</span>
        {article.visibility === 'title_only' && <span className="text-xs px-2 py-0.5 rounded-full bg-orange-100 text-orange-600">仅标题</span>}
        {article.summary && <span className="text-xs px-2 py-0.5 rounded-full bg-claude-hover">有摘要</span>}
      </div>
      <div className="flex items-center gap-3 mb-6 pb-4 border-b border-claude-border">
        <a href={'/user/' + article.userId} className={'text-sm font-medium hover:underline ' + (following ? 'text-claude-accent' : 'text-claude-text')}>
          {article.authorName || '用户'}
        </a>
        {isLoggedIn && article.userId && article.userId !== user?.id && (
          <button onClick={handleFollow}
            className={'text-xs px-2.5 py-1 rounded transition-all ' + (following ? 'border border-claude-border text-claude-muted hover:text-claude-text' : 'bg-claude-text text-white hover:opacity-90')}>
            {following ? '已关注' : '关注'}
          </button>
        )}
        {user?.id === article.userId && (
          <a href={'/editor/' + article.id} className="px-3 py-1 rounded-md bg-claude-text text-white text-xs hover:opacity-90">编辑</a>
        )}
        {(user?.id === article.userId || user?.role === 'admin') && (
          <button onClick={handleDelete} className="px-3 py-1 rounded-md border border-red-200 text-red-500 text-xs hover:bg-red-50">删除</button>
        )}
      </div>

      {canViewContent ? (
        <div className="font-serif leading-relaxed text-lg whitespace-pre-wrap mb-12">{article.content}</div>
      ) : (
        <div className="mb-12">
          <div className="font-serif leading-relaxed text-lg whitespace-pre-wrap blur-md select-none">
            {Array(30).fill('内容已隐藏，请申请访问').join(' ')}
          </div>
          <div className="flex items-center justify-center mt-8">
            <button onClick={() => setShowAccessModal(true)}
              className="px-6 py-2 rounded-lg bg-claude-text text-white hover:opacity-90 transition-opacity">申请访问完整内容</button>
          </div>
        </div>
      )}

      <div className="flex items-center gap-4 py-4 border-t border-claude-border">
        <button onClick={handleLike}
          className={'flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm transition-all ' + (liked ? 'bg-red-50 text-red-500 border border-red-200' : 'bg-claude-hover text-claude-muted hover:text-claude-text border border-transparent')}>
          {liked ? '♥' : '♡'} {article.likeCount || 0}
        </button>
      </div>

      <div className="mt-8 border-t border-claude-border pt-6">
        <h3 className="font-medium mb-4">评论 ({totalComments})</h3>
        {isLoggedIn && (
          <div className="flex flex-col gap-3 mb-6">
            <div className="flex gap-3">
              <input type="text" value={commentText} onChange={e => setCommentText(e.target.value)} placeholder={replyTo ? '回复 ' + replyTo.name + '...' : '写评论...'}
                className="flex-1 px-3 py-2 rounded-lg border border-claude-border bg-claude-card text-sm focus:outline-none focus:border-claude-accent transition-colors" />
              <button onClick={handleComment} className="px-4 py-2 rounded-lg bg-claude-text text-white text-sm hover:opacity-90 transition-opacity">发送</button>
            </div>
            {replyTo && (
              <div className="flex items-center gap-2 text-xs text-claude-muted">
                <span>正在回复 <strong>{replyTo.name}</strong></span>
                <button onClick={() => { setReplyTo(null); setCommentText(''); }} className="text-claude-accent hover:underline">取消回复</button>
              </div>
            )}
          </div>
        )}
        {!comments || comments.length === 0 ? (
          <p className="text-claude-muted text-sm">暂无评论</p>
        ) : (
          <div className="space-y-4" ref={commentListRef}>
            {comments.map((comment: any) => (
              <CommentItem key={comment.id} comment={comment} depth={0} isLoggedIn={!!isLoggedIn}
                currentUserId={user?.id}
                onReply={handleReply}
                onDelete={handleDeleteComment}
                onUserClick={(uid) => router.push('/user/' + uid)}
                allMap={flatMap || new Map()}
                highlightedId={highlightCommentId ?? undefined} />
            ))}
          </div>
        )}
      </div>

      {toast && (
        <div className="fixed bottom-8 left-1/2 -translate-x-1/2 z-50 animate-slide-up">
          <div className="px-5 py-2.5 rounded-lg bg-claude-text text-white text-sm shadow-lg"
            style={{ animation: 'fadeOut 2s ease-in forwards' }}>
            {toast}
          </div>
          <style>{'@keyframes fadeOut { 0% { opacity: 1; } 70% { opacity: 1; } 100% { opacity: 0; } }'}</style>
          <style>{'@keyframes pulseHighlight { 0%,100% { box-shadow: 0 0 0 0 rgba(250,204,21,0.5); } 50% { box-shadow: 0 0 0 8px rgba(250,204,21,0); } } .animate-pulse-highlight { animation: pulseHighlight 2s ease-in-out 3; }'}</style>
        </div>
      )}

      {showAccessModal && (
        <div className="fixed inset-0 bg-black/20 flex items-center justify-center z-50">
          <div className="bg-claude-card rounded-xl p-6 w-full max-w-md mx-4 animate-slide-up">
            <h3 className="font-medium mb-3">申请访问</h3>
            <textarea value={accessReason} onChange={e => setAccessReason(e.target.value)} placeholder="请输入申请理由..."
              className="w-full px-3 py-2 rounded-lg border border-claude-border bg-claude-hover text-sm focus:outline-none focus:border-claude-accent min-h-[100px] resize-none" />
            <div className="flex gap-2 mt-4">
              <button onClick={() => setShowAccessModal(false)}
                className="flex-1 py-2 rounded-lg border border-claude-border text-sm hover:bg-claude-hover transition-colors">取消</button>
              <button onClick={handleAccessRequest}
                className="flex-1 py-2 rounded-lg bg-claude-text text-white text-sm hover:opacity-90 transition-opacity">提交申请</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
