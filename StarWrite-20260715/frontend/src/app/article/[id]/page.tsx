'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { api, mediaUrl } from '@/lib/api';
import { useAuthStore } from '@/stores/auth';
import ArticleContent from '@/components/ArticleContent';
import { ChevronDown, ChevronUp, MessageCircle, Reply, Send, Trash2, X } from 'lucide-react';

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

  return (
    <div className="comment-thread" data-comment-id={comment.id}>
      <div className={`comment-card comment-depth-${Math.min(depth, 2)}${comment.id === highlightedId ? ' comment-highlighted' : ''}`}>
        <div className="comment-meta">
          <span className="comment-author"
            onClick={(e) => { e.stopPropagation(); onUserClick(comment.userId); }}>
            {comment.authorName || '用户' + comment.userId}
          </span>
          <span className="comment-date">{new Date(comment.createdAt).toLocaleDateString()}</span>
          {childIds.length > 0 && (
            <button onClick={(e) => { e.stopPropagation(); toggle(); }}
              className="comment-collapse-action" aria-expanded={!collapsed}>
              {collapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
              <span>{collapsed ? `展开 ${childIds.length} 条回复` : '收起回复'}</span>
            </button>
          )}
        </div>
        <div onClick={() => { if (isLoggedIn) onReply(comment.id, comment.authorName || '用户' + comment.userId); }}
          className="comment-content">
          <p>{comment.content}</p>
        </div>
        <div className="comment-actions">
          {isLoggedIn && (
            <button onClick={(e) => { e.stopPropagation(); onReply(comment.id, comment.authorName || '用户' + comment.userId); }}
              className="comment-action comment-reply-action">
              <Reply size={13} /><span>回复</span>
            </button>
          )}
          {isOwner && (
            <button onClick={(e) => { e.stopPropagation(); onDelete(comment.id); }}
              className="comment-action comment-delete-action">
              <Trash2 size={13} /><span>删除</span>
            </button>
          )}
        </div>
      </div>
      {childIds.length > 0 && !collapsed && (
        <div className="comment-children">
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
  const [pendingDeleteCommentId, setPendingDeleteCommentId] = useState<number | null>(null);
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

  function handleDeleteComment(commentId: number) {
    setPendingDeleteCommentId(commentId);
  }

  async function confirmDeleteComment() {
    if (!pendingDeleteCommentId) return;
    try {
      await api.deleteComment(pendingDeleteCommentId);
      loadComments(article.id);
      showToast('评论已删除');
    } catch (err: any) {
      showToast(err.message || '删除失败');
    } finally {
      setPendingDeleteCommentId(null);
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
          <img src={mediaUrl(article.coverImage)} alt="" className="w-full object-cover max-h-96" />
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
        <ArticleContent content={article.content || ''} />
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

      <div className="comments-section">
        <h3 className="comments-heading"><MessageCircle size={18} />评论 <span>{totalComments}</span></h3>
        {isLoggedIn && (
          <div className="comment-composer">
            <div className="comment-composer-row">
              <input type="text" value={commentText} onChange={e => setCommentText(e.target.value)} placeholder={replyTo ? '回复 ' + replyTo.name + '...' : '写评论...'}
                className="comment-composer-input" />
              <button onClick={handleComment} className="comment-send-action"><Send size={15} /><span>发送</span></button>
            </div>
            {replyTo && (
              <div className="replying-indicator">
                <span>正在回复 <strong>{replyTo.name}</strong></span>
                <button onClick={() => { setReplyTo(null); setCommentText(''); }}><X size={12} />取消回复</button>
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

      {pendingDeleteCommentId && (
        <div className="comment-delete-backdrop" onMouseDown={() => setPendingDeleteCommentId(null)}>
          <div className="comment-delete-card" role="alertdialog" aria-modal="true" aria-labelledby="delete-comment-title" onMouseDown={event => event.stopPropagation()}>
            <span className="comment-delete-icon"><Trash2 size={19} /></span>
            <h3 id="delete-comment-title">删除这条评论？</h3>
            <p>删除后无法恢复，相关回复也可能一并移除。</p>
            <div><button onClick={() => setPendingDeleteCommentId(null)}>取消</button><button className="confirm-delete" onClick={confirmDeleteComment}>确认删除</button></div>
          </div>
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
