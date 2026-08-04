'use client';

import { useEffect, useState, useCallback, useRef, useLayoutEffect } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { api, mediaUrl } from '@/lib/api';
import { formatDate, formatDateTime } from '@/lib/date';
import { useAuthStore } from '@/stores/auth';
import ArticleContent from '@/components/ArticleContent';
import TimeRangePicker from '@/components/TimeRangePicker';
import CustomSelect from '@/components/CustomSelect';
import { Bookmark, Check, ChevronDown, ChevronUp, Flag, GripVertical, MessageCircle, Pencil, RotateCcw, Send, Share2, Trash2, X } from 'lucide-react';

function localDateTimeValue(date = new Date()) {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:00`;
}

/** 将后端返回的扁平记录转换成当前页的评论树。 */
function buildCommentTree(flatComments: any[]): { roots: any[]; allMap: Map<number, any> } {
  const map = new Map<number, any>();
  (flatComments || []).forEach(comment => {
    if (comment?.id) map.set(comment.id, { ...comment, childIds: [] });
  });
  (flatComments || []).forEach(comment => {
    if (comment?.parentId && map.has(comment.parentId)) map.get(comment.parentId).childIds.push(comment.id);
  });
  const roots = (flatComments || [])
    .filter(comment => comment && !comment.parentId && map.has(comment.id))
    .map(comment => map.get(comment.id));
  return { roots, allMap: map };
}

/** 递归评论组件 - 点击非功能区域直接进入回复 */
function CommentItem({ comment, depth, isLoggedIn, currentUserId, onReply, onDelete, onEdit, onWithdraw, onReport, onUserClick, allMap, highlightedId }: {
  comment: any;
  depth: number;
  isLoggedIn: boolean;
  currentUserId: number | undefined;
  onReply: (id: number, name: string) => void;
  onDelete: (id: number) => void;
  onEdit: (comment: any) => void;
  onWithdraw: (comment: any) => void;
  onReport: (comment: any) => void;
  onUserClick: (userId: number) => void;
  allMap: Map<number, any>;
  highlightedId?: number;
}) {
  const [collapsed, setCollapsed] = useState(depth >= 2);
  const childIds = comment.childIds || [];
  const toggle = () => setCollapsed(v => !v);

  const isOwner = currentUserId && comment.userId === currentUserId;
  const canWithdraw = Boolean(isOwner && !comment.withdrawnAt && comment.createdAt &&
    Date.now() - new Date(comment.createdAt).getTime() <= 2 * 60 * 1000);

  return (
    <div className="comment-thread" data-comment-id={comment.id}>
      <div className={`comment-card comment-depth-${Math.min(depth, 2)}${comment.id === highlightedId ? ' comment-highlighted' : ''}`}
        role={isLoggedIn ? 'button' : undefined} tabIndex={isLoggedIn ? 0 : undefined}
        onClick={() => { if (isLoggedIn) onReply(comment.id, comment.authorName || '用户' + comment.userId); }}
        onKeyDown={event => { if (isLoggedIn && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); onReply(comment.id, comment.authorName || '用户' + comment.userId); } }}>
        <div className="comment-meta">
          <span className="comment-author"
            onClick={(e) => { e.stopPropagation(); onUserClick(comment.userId); }}>
            {comment.authorName || '用户' + comment.userId}
          </span>
          <span className="comment-date">{formatDate(comment.createdAt)}</span>
        </div>
        <div className="comment-content">
          <p>{comment.content}</p>
        </div>
        <div className="comment-actions">
          <div className="comment-primary-actions">
            {isOwner && !comment.withdrawnAt && (
              <>{canWithdraw && <button onClick={(e) => { e.stopPropagation(); onWithdraw(comment); }} className="comment-action"><RotateCcw size={13} /><span>撤回</span></button>}
                <button onClick={(e) => { e.stopPropagation(); onEdit(comment); }} className="comment-action"><Pencil size={13} /><span>编辑</span></button>
                <button onClick={(e) => { e.stopPropagation(); onDelete(comment.id); }} className="comment-action comment-delete-action"><Trash2 size={13} /><span>删除</span></button></>
            )}
            {!isOwner && isLoggedIn && <button onClick={(e) => { e.stopPropagation(); onReport(comment); }} className="comment-action"><Flag size={13}/><span>举报</span></button>}
          </div>
        </div>
      </div>
      {childIds.length > 0 && (
        <button onClick={toggle} className="comment-thread-toggle" aria-expanded={!collapsed}>
          <span className="comment-thread-toggle-line" />
          <span>{collapsed ? `展开更多 ${childIds.length}` : '收起'}</span>
          {collapsed ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
        </button>
      )}
      {childIds.length > 0 && !collapsed && (
        <div className="comment-children">
          {childIds.map((childId: number) => {
            const child = allMap.get(childId);
            return child ? (
              <CommentItem key={child.id} comment={child} depth={depth + 1} isLoggedIn={isLoggedIn} currentUserId={currentUserId} onReply={onReply} onDelete={onDelete} onEdit={onEdit} onWithdraw={onWithdraw} onReport={onReport} onUserClick={onUserClick} allMap={allMap} highlightedId={highlightedId} />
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
  // 列表卡片把当前滑到的 versionId 写入 URL；详情页据此打开同一个版本，而非总回到最新版。
  const requestedVersionId = Number(searchParams.get('versionId') ?? 0);
  const { user, isLoggedIn } = useAuthStore();
  const [article, setArticle] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [liked, setLiked] = useState(false);
  const [bookmarked, setBookmarked] = useState(false);
  const [bookmarkFolders, setBookmarkFolders] = useState<any[]>([]);
  const [bookmarkFolderId, setBookmarkFolderId] = useState<number | null>(null);
  const [showBookmarkFolders, setShowBookmarkFolders] = useState(false);
  const [bookmarkBusy, setBookmarkBusy] = useState(false);
  const [comments, setComments] = useState<any[]>([]);
  const [commentTotal, setCommentTotal] = useState(0);
  const [commentRootTotal, setCommentRootTotal] = useState(0);
  const [commentPage, setCommentPage] = useState(1);
  const [loadingMoreComments, setLoadingMoreComments] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [replyTo, setReplyTo] = useState<{ id: number; name: string } | null>(null);
  const [pendingDeleteCommentId, setPendingDeleteCommentId] = useState<number | null>(null);
  const [editingComment, setEditingComment] = useState<any | null>(null);
  const [editingCommentText, setEditingCommentText] = useState('');
  const [reportTarget, setReportTarget] = useState<{ type:'article'|'comment'; id:number; label:string } | null>(null);
  const [reportReason, setReportReason] = useState('spam');
  const [reportDetails, setReportDetails] = useState('');
  const [showAccessModal, setShowAccessModal] = useState(false);
  const [accessReason, setAccessReason] = useState('');
  const [following, setFollowing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [versions, setVersions] = useState<any[]>([]);
  const [activeVersion, setActiveVersion] = useState(0);
  const [showDeleteChoices, setShowDeleteChoices] = useState(false);
  const [versionOrderDraft, setVersionOrderDraft] = useState<any[]>([]);
  const [editingVersionId, setEditingVersionId] = useState<number | null>(null);
  const [versionNameDraft, setVersionNameDraft] = useState('');
  const [showVersionOrder, setShowVersionOrder] = useState(false);
  const [showPinOptions, setShowPinOptions] = useState(false);
  const [pinMode, setPinMode] = useState<'permanent' | 'until' | 'once'>('permanent');
  const [pinFrom, setPinFrom] = useState('');
  const [pinUntil, setPinUntil] = useState('');
  const [showPinTimePicker, setShowPinTimePicker] = useState(false);
  const [showHistoryEditor, setShowHistoryEditor] = useState(false);
  const [historyTitleDraft, setHistoryTitleDraft] = useState('');
  const [historyContentDraft, setHistoryContentDraft] = useState('');
  const [historyCoverDraft, setHistoryCoverDraft] = useState('');
  const [uploadingHistoryCover, setUploadingHistoryCover] = useState(false);
  const [removingHistoryShowcase, setRemovingHistoryShowcase] = useState(false);
  const [draggingVersionId, setDraggingVersionId] = useState<number | null>(null);
  const draggingVersionIdRef = useRef<number | null>(null);
  const versionOrderRowRefs = useRef(new Map<number, HTMLDivElement>());
  const versionOrderPreviousRects = useRef(new Map<number, DOMRect>());
  const reorderHoldTimer = useRef<number | null>(null);
  const reorderStart = useRef<{ x:number; y:number } | null>(null);
  const versionSwipeStart = useRef<number | null>(null);
  const [detailPreviewDirection, setDetailPreviewDirection] = useState<'next' | 'previous' | null>(null);
  const [scrubberPreviewIndex, setScrubberPreviewIndex] = useState<number | null>(null);
  const detailScrubberRect = useRef<{ left:number; width:number } | null>(null);
  const viewedVersionIds = useRef(new Set<number>());
  // 点赞、阅读和评论接口全部使用该值，从而维持各版本独立互动数据。
  const selectedVersionId = Number(versions[activeVersion]?.versionId ?? 0);
  const highlightValue = searchParams.get('highlight');
  const highlightCommentId = highlightValue ? Number(highlightValue) : null;
  const commentInputRef = useRef<HTMLInputElement>(null);
  const commentComposerRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!versionOrderPreviousRects.current.size) return;
    versionOrderPreviousRects.current.forEach((previousRect, id) => {
      if (id === draggingVersionIdRef.current) return;
      const row = versionOrderRowRefs.current.get(id);
      if (!row) return;
      const deltaY = previousRect.top - row.getBoundingClientRect().top;
      if (Math.abs(deltaY) < 1) return;
      row.animate(
        [{ transform:`translate3d(0,${deltaY}px,0)` }, { transform:'translate3d(0,0,0)' }],
        { duration:190, easing:'cubic-bezier(.2,.72,.3,1)' },
      );
    });
    versionOrderPreviousRects.current.clear();
  }, [versionOrderDraft]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2000);
  }, []);

  const isRestricted = article && article.visibility === 'title_only' && article.userId !== user?.id;
  const canViewContent = !isRestricted || user?.role === 'admin';

  const [flatMap, setFlatMap] = useState<Map<number, any> | null>(null);
  const flatMapRef = useRef<Map<number, any> | null>(null);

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

  useEffect(() => {
    if (!replyTo || typeof window === 'undefined') return;
    const viewport = window.visualViewport;
    const composerElement = commentComposerRef.current;
    const commentListElement = commentListRef.current;
    let frame = 0;
    const reposition = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        const composer = commentComposerRef.current;
        const commentList = commentListRef.current;
        const target = document.querySelector(`[data-comment-id="${replyTo.id}"] > .comment-card`) as HTMLElement | null;
        if (!composer || !commentList || !target) return;
        const visibleHeight = viewport?.height || window.innerHeight;
        const visibleTop = viewport?.offsetTop || 0;
        const composerTop = visibleTop + visibleHeight - composer.offsetHeight - 8;
        composer.style.setProperty('--reply-composer-top', `${Math.max(8, composerTop)}px`);
        if (!window.matchMedia('(max-width: 640px)').matches) return;

        // A fixed composer no longer contributes to the document height. Without
        // this room, a deeply nested last reply can never be scrolled above it.
        commentList.style.paddingBottom = `${composer.offsetHeight + 28}px`;
        commentList.style.scrollMarginBottom = `${composer.offsetHeight + 28}px`;

        const targetRect = target.getBoundingClientRect();
        const composerRect = composer.getBoundingClientRect();
        const availableTop = visibleTop + 12;
        const availableBottom = Math.min(composerRect.top - 12, visibleTop + visibleHeight - 12);
        let scrollDelta = 0;

        if (targetRect.bottom > availableBottom) {
          scrollDelta = targetRect.bottom - availableBottom;
        }
        if (targetRect.top - scrollDelta < availableTop) {
          scrollDelta = targetRect.top - availableTop;
        }
        if (Math.abs(scrollDelta) > 1) {
          // Keyboard resize can fire several times. An immediate correction avoids
          // competing smooth-scroll animations and always keeps the exact reply visible.
          window.scrollBy({ top: scrollDelta, behavior: 'auto' });
        }
      });
    };
    reposition();
    const firstTimer = window.setTimeout(reposition, 90);
    const keyboardTimer = window.setTimeout(reposition, 320);
    const settledKeyboardTimer = window.setTimeout(reposition, 560);
    viewport?.addEventListener('resize', reposition);
    viewport?.addEventListener('scroll', reposition);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(firstTimer);
      window.clearTimeout(keyboardTimer);
      window.clearTimeout(settledKeyboardTimer);
      viewport?.removeEventListener('resize', reposition);
      viewport?.removeEventListener('scroll', reposition);
      composerElement?.style.removeProperty('--reply-composer-top');
      if (commentListElement) {
        commentListElement.style.removeProperty('padding-bottom');
        commentListElement.style.removeProperty('scroll-margin-bottom');
      }
    };
  }, [replyTo]);

  const loadArticle = useCallback(async (id: number) => {
    setLoading(true);
    try {
      const data = await api.getArticle(id);
      setArticle(data);
      if (Number(data.versionCount || 1) > 1) {
        api.getArticleVersions(id).then(items => {
          const nextVersions = items || [];
          const requestedIndex = nextVersions.findIndex((item:any) => Number(item.versionId) === requestedVersionId);
          setVersions(nextVersions);
          setActiveVersion(requestedIndex >= 0 ? requestedIndex : 0);
        }).catch(() => showToast('文章版本列表暂时无法加载，请稍后重试'));
      } else setVersions([]);
      if (isLoggedIn) {
        if (data.userId && data.userId !== user?.id) {
          api.getFollowStatus(data.userId).then(r => setFollowing(r.following)).catch(() => {});
        }
      }
    } catch (e: any) {
      showToast(e.message || '文章加载失败');
      router.push('/');
    } finally {
      setLoading(false);
    }
  }, [isLoggedIn, requestedVersionId, router, showToast, user]);

  useEffect(() => {
    if (params.id) void loadArticle(Number(params.id));
  }, [loadArticle, params.id]);

  async function handleDelete(allVersions = true) {
    try {
      if (allVersions) await api.deleteArticle(article.id);
      else await api.deleteCurrentArticleVersion(article.id);
      router.push('/');
    } catch (e: any) {
      showToast(e.message || '删除失败');
    }
  }

  function startVersionSwipe(event: React.PointerEvent<HTMLDivElement>) {
    if (versions.length < 2) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    versionSwipeStart.current = event.clientX;
    setDetailPreviewDirection(null);
    event.currentTarget.setPointerCapture?.(event.pointerId);
    event.currentTarget.classList.add('is-dragging');
  }

  function moveVersionSwipe(event: React.PointerEvent<HTMLDivElement>) {
    if (versionSwipeStart.current == null) return;
    const delta = event.clientX - versionSwipeStart.current;
    if (Math.abs(delta) > 6) event.preventDefault();
    const edge = (activeVersion === 0 && delta > 0) || (activeVersion === versions.length - 1 && delta < 0);
    setDetailPreviewDirection(Math.abs(delta) < 7 || edge ? null : delta < 0 ? 'next' : 'previous');
    event.currentTarget.style.setProperty('--detail-version-x', `${edge ? delta * .18 : delta}px`);
  }

  function finishVersionSwipe(event: React.PointerEvent<HTMLDivElement>) {
    if (versionSwipeStart.current == null) return;
    const delta = event.clientX - versionSwipeStart.current;
    versionSwipeStart.current = null;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    event.currentTarget.classList.remove('is-dragging');
    event.currentTarget.style.removeProperty('--detail-version-x');
    setDetailPreviewDirection(null);
    if (Math.abs(delta) < 45) return;
    setActiveVersion(current => delta < 0 ? Math.min(versions.length - 1, current + 1) : Math.max(0, current - 1));
  }

  async function saveGlobalPin(pinned = true) {
    try {
      await api.pinArticle(article.id, { pinned, type: pinned ? pinMode : undefined, from: pinned && pinMode === 'until' ? pinFrom : undefined, until: pinned && pinMode === 'until' ? pinUntil : undefined });
      setArticle((current: any) => ({ ...current, globalPinned: pinned, pinType: pinned ? pinMode : null, pinnedFrom: pinned && pinMode === 'until' ? pinFrom : null, pinnedUntil: pinned && pinMode === 'until' ? pinUntil : null }));
      setShowPinOptions(false); showToast(pinned ? '全站置顶规则已保存' : '已取消全站置顶');
    }
    catch (error: any) { showToast(error.message || '操作失败'); }
  }

  function openVersionOrder() { setVersionOrderDraft(versions.filter(item => Number(item.versionId) >= 0)); setShowVersionOrder(true); }
  function beginVersionDrag(event: React.PointerEvent<HTMLDivElement>, item: any) {
    if ((event.target as HTMLElement).closest('button,input')) return;
    reorderStart.current = { x:event.clientX, y:event.clientY };
    event.currentTarget.setPointerCapture?.(event.pointerId);
    if (reorderHoldTimer.current) window.clearTimeout(reorderHoldTimer.current);
    reorderHoldTimer.current = window.setTimeout(() => {
      draggingVersionIdRef.current = Number(item.versionId);
      setDraggingVersionId(Number(item.versionId));
      navigator.vibrate?.(12);
    }, 260);
  }
  function moveDraggedVersion(event: React.PointerEvent<HTMLDivElement>) {
    const sourceId = draggingVersionIdRef.current;
    if (sourceId == null) {
      const start = reorderStart.current;
      if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8 && reorderHoldTimer.current) {
        window.clearTimeout(reorderHoldTimer.current);
        reorderHoldTimer.current = null;
        reorderStart.current = null;
      }
      return;
    }
    event.preventDefault();
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-version-id]');
    if (!target) return;
    const targetId = Number(target.dataset.versionId);
    if (targetId === sourceId) return;
    versionOrderPreviousRects.current = new Map(
      Array.from(versionOrderRowRefs.current.entries()).map(([id, row]) => [id, row.getBoundingClientRect()]),
    );
    setVersionOrderDraft(items => {
      const from = items.findIndex(item => Number(item.versionId) === sourceId);
      const to = items.findIndex(item => Number(item.versionId) === targetId);
      if (from < 0 || to < 0) return items;
      const next = [...items];
      const [moving] = next.splice(from, 1);
      next.splice(to, 0, moving);
      return next;
    });
  }
  function endVersionDrag(event: React.PointerEvent<HTMLDivElement>) {
    if (reorderHoldTimer.current) window.clearTimeout(reorderHoldTimer.current);
    reorderHoldTimer.current = null;
    reorderStart.current = null;
    draggingVersionIdRef.current = null;
    setDraggingVersionId(null);
    event.currentTarget.releasePointerCapture?.(event.pointerId);
  }
  async function saveVersionOrder() {
    try {
      await api.reorderArticleVersions(article.id, versionOrderDraft.map(item => item.versionId));
      setVersions(items => [...items.filter(item => Number(item.versionId) < 0), ...versionOrderDraft]); setActiveVersion(0); setShowVersionOrder(false); showToast('版本顺序已保存');
    } catch (error: any) { showToast(error.message || '保存失败'); }
  }

  async function saveVersionName(item: any) {
    const name = versionNameDraft.trim();
    if (!name) { showToast('版本名称不能为空'); return; }
    try {
      await api.renameArticleVersion(article.id, Number(item.versionId), name);
      const update = (entry: any) => Number(entry.versionId) === Number(item.versionId) ? { ...entry, versionName: name } : entry;
      setVersions(items => items.map(update));
      setVersionOrderDraft(items => items.map(update));
      setEditingVersionId(null);
      showToast('版本名称已保存');
    } catch (error: any) { showToast(error.message || '名称保存失败'); }
  }

  function openHistoryEditor() {
    setHistoryTitleDraft(article.historyTitle || `${article.title} · 版本合集`);
    setHistoryContentDraft(article.historyContent || '这里汇总记录这篇文章从最初发布到最新修改的全部版本。');
    setHistoryCoverDraft(article.historyCoverImage || article.coverImage || '');
    setShowHistoryEditor(true);
  }

  async function uploadHistoryCover(file?: File) {
    if (!file) return;
    setUploadingHistoryCover(true);
    try { setHistoryCoverDraft(await api.uploadFile(file, user?.role === 'admin')); }
    catch (error:any) { showToast(error.message || '封面上传失败'); }
    finally { setUploadingHistoryCover(false); }
  }

  async function saveHistoryShowcase() {
    if (!historyTitleDraft.trim()) { showToast('请填写合集标题'); return; }
    try {
      const saved = await api.updateHistoryShowcase(article.id, { title:historyTitleDraft.trim(), content:historyContentDraft, coverImage:historyCoverDraft });
      setArticle((current:any) => ({ ...current, ...saved }));
      const items = await api.getArticleVersions(article.id);
      setVersions(items || []); setActiveVersion(0); setShowHistoryEditor(false);
      showToast('版本合集封面已保存');
    } catch (error:any) { showToast(error.message || '保存失败'); }
  }

  async function removeHistoryShowcase() {
    if (removingHistoryShowcase) return;
    setRemovingHistoryShowcase(true);
    try {
      const saved = await api.updateHistoryShowcase(article.id, { title:'', content:'', coverImage:'' });
      setArticle((current:any) => ({ ...current, ...saved }));
      const items = await api.getArticleVersions(article.id);
      setVersions(items || []);
      setActiveVersion(0);
      setShowHistoryEditor(false);
      showToast('已取消使用合集封面');
    } catch (error:any) {
      showToast(error.message || '取消合集封面失败');
    } finally {
      setRemovingHistoryShowcase(false);
    }
  }

  function formatVersionTime(item: any) {
    const value = item.updatedAt || item.createdAt;
    return formatDateTime(value);
  }

  function detailVersionIndexAt(clientX: number) {
    const rect = detailScrubberRect.current;
    if (!rect || versions.length < 2) return activeVersion;
    const ratio = Math.max(0, Math.min(.999, (clientX - rect.left) / rect.width));
    return Math.floor(ratio * versions.length);
  }

  function startDetailVersionScrub(event: React.PointerEvent<HTMLDivElement>) {
    if (versions.length < 2) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    detailScrubberRect.current = { left:rect.left, width:Math.max(1, rect.width) };
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setScrubberPreviewIndex(detailVersionIndexAt(event.clientX));
  }

  function moveDetailVersionScrub(event: React.PointerEvent<HTMLDivElement>) {
    if (!event.currentTarget.hasPointerCapture?.(event.pointerId)) return;
    event.preventDefault();
    const next = detailVersionIndexAt(event.clientX);
    setScrubberPreviewIndex(current => current === next ? current : next);
  }

  function finishDetailVersionScrub(event: React.PointerEvent<HTMLDivElement>, cancelled = false) {
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture?.(event.pointerId);
    }
    const next = cancelled ? null : detailVersionIndexAt(event.clientX);
    detailScrubberRect.current = null;
    setScrubberPreviewIndex(null);
    if (next != null) setActiveVersion(current => current === next ? current : next);
  }

  const loadComments = useCallback(async (id: number, versionId = 0, page = 1, append = false) => {
    if (append) setLoadingMoreComments(true);
    try {
      const data = await api.getComments(id, page, 20, versionId);
      const records = append ? [...Array.from(flatMapRef.current?.values() || []), ...(data.records || [])] : (data.records || []);
      const unique = [...new Map(records.map((item:any) => [item.id, item])).values()];
      const { roots, allMap } = buildCommentTree(unique);
      setComments(roots);
      flatMapRef.current = allMap;
      setFlatMap(allMap);
      setCommentTotal(Number(data.total || 0));
      setCommentRootTotal(Number(data.rootTotal ?? data.total ?? 0));
      setCommentPage(page);
    } catch (e) {
      console.error('load comments error', e);
      showToast('评论加载失败，请重试');
    } finally {
      setLoadingMoreComments(false);
    }
  }, [showToast]);

  const articleId = article?.id;
  const articleOwnerId = article?.userId;
  useEffect(() => {
    if (!articleId || selectedVersionId < 0) {
      const emptyMap = new Map<number, any>();
      setComments([]); flatMapRef.current = emptyMap; setFlatMap(emptyMap); setLiked(false);
      return;
    }
    setCommentPage(1);
    void loadComments(articleId, selectedVersionId, 1, false);
    if (isLoggedIn) api.getLikeStatus(articleId, selectedVersionId).then(setLiked).catch(() => setLiked(false));
    if (isLoggedIn) api.getBookmarkInfo(articleId).then(info => {
      setBookmarked(Boolean(info.bookmarked));
      setBookmarkFolderId(info.folderId ? Number(info.folderId) : null);
    }).catch(() => { setBookmarked(false); setBookmarkFolderId(null); });
    if (isLoggedIn) api.recordArticleHistory(articleId).catch(() => {});
    if (selectedVersionId > 0 && !viewedVersionIds.current.has(selectedVersionId) && articleOwnerId !== user?.id) {
      viewedVersionIds.current.add(selectedVersionId);
      api.recordVersionView(articleId, selectedVersionId).catch(() => {});
    }
  }, [articleId, articleOwnerId, isLoggedIn, loadComments, selectedVersionId, user?.id]);

  const handleReply = (commentId: number, name: string) => {
    const input = commentInputRef.current;
    setReplyTo({ id: commentId, name });
    input?.focus({ preventScroll: true });
    const initialLength = input?.value.length || 0;
    input?.setSelectionRange(initialLength, initialLength);
    requestAnimationFrame(() => {
      commentInputRef.current?.focus({ preventScroll: true });
      const length = commentInputRef.current?.value.length || 0;
      commentInputRef.current?.setSelectionRange(length, length);
    });
  };

  const totalComments = commentTotal;

  async function handleLike() {
    if (!isLoggedIn) return router.push('/login');
    try {
      if (selectedVersionId < 0) return;
      const result = await api.toggleLike(article.id, selectedVersionId);
      setLiked(result);
      setVersions(items => items.map(item => Number(item.versionId) === selectedVersionId ? { ...item, likeCount: Math.max(0, Number(item.likeCount || 0) + (result ? 1 : -1)) } : item));
      if (selectedVersionId === 0) setArticle((prev: any) => ({ ...prev, likeCount: Math.max(0, Number(prev.likeCount || 0) + (result ? 1 : -1)) }));
    } catch {}
  }

  async function handleBookmark() {
    if (!isLoggedIn) return router.push('/login');
    setBookmarkBusy(true);
    try {
      const folders = await api.getBookmarkFolders();
      setBookmarkFolders(folders);
      if (!bookmarkFolderId) setBookmarkFolderId(Number(folders.find((folder:any) => folder.isDefault)?.id || folders[0]?.id || 0) || null);
      setShowBookmarkFolders(true);
    } catch (error:any) { showToast(error.message || '收藏夹加载失败'); }
    finally { setBookmarkBusy(false); }
  }

  async function saveBookmarkFolder() {
    if (!bookmarkFolderId || bookmarkBusy) return;
    setBookmarkBusy(true);
    try {
      if (!bookmarked) await api.toggleBookmark(article.id);
      await api.moveBookmark(article.id, bookmarkFolderId);
      setBookmarked(true);
      setShowBookmarkFolders(false);
      showToast('已保存到收藏夹');
    } catch (error:any) { showToast(error.message || '收藏操作失败'); }
    finally { setBookmarkBusy(false); }
  }

  async function removeBookmark() {
    if (!bookmarked || bookmarkBusy) return;
    setBookmarkBusy(true);
    try {
      const value = await api.toggleBookmark(article.id);
      setBookmarked(value);
      setBookmarkFolderId(null);
      setShowBookmarkFolders(false);
      showToast('已取消收藏');
    } catch (error:any) { showToast(error.message || '取消收藏失败'); }
    finally { setBookmarkBusy(false); }
  }

  async function handleShare() {
    const payload = { title: displayedArticle.title, text: displayedArticle.summary || displayedArticle.title, url: window.location.href };
    try {
      if (navigator.share) await navigator.share(payload);
      else { await navigator.clipboard.writeText(window.location.href); showToast('文章链接已复制'); }
    } catch (error:any) {
      if (error?.name !== 'AbortError') showToast('分享失败，请手动复制地址');
    }
  }

  async function handleComment() {
    if (!isLoggedIn) return router.push('/login');
    if (!commentText.trim()) return;
    try {
      await api.createComment(article.id, commentText, replyTo?.id, selectedVersionId);
      setVersions(items => items.map(item => Number(item.versionId) === selectedVersionId ? { ...item, commentCount:Number(item.commentCount || 0) + 1 } : item));
      if (selectedVersionId === 0) setArticle((current:any) => ({ ...current, commentCount:Number(current.commentCount || 0) + 1 }));
      setCommentText('');
      setReplyTo(null);
      loadComments(article.id, selectedVersionId, 1, false);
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
      setVersions(items => items.map(item => Number(item.versionId) === selectedVersionId ? { ...item, commentCount:Math.max(0, Number(item.commentCount || 0) - 1) } : item));
      if (selectedVersionId === 0) setArticle((current:any) => ({ ...current, commentCount:Math.max(0, Number(current.commentCount || 0) - 1) }));
      loadComments(article.id, selectedVersionId, 1, false);
      showToast('评论已删除');
    } catch (err: any) {
      showToast(err.message || '删除失败');
    } finally {
      setPendingDeleteCommentId(null);
    }
  }

  async function saveEditedComment() {
    if (!editingComment || !editingCommentText.trim()) return;
    try {
      await api.updateComment(editingComment.id, editingCommentText.trim());
      setEditingComment(null);
      await loadComments(article.id, selectedVersionId, 1, false);
      showToast('评论已更新');
    } catch (error:any) { showToast(error.message || '编辑失败'); }
  }

  async function withdrawComment(comment:any) {
    try {
      await api.withdrawComment(comment.id);
      await loadComments(article.id, selectedVersionId, 1, false);
      showToast('评论已撤回');
    } catch (error:any) {
      showToast(error.message || '撤回失败');
    }
  }

  async function submitReport() {
    if (!reportTarget) return;
    try {
      await api.submitReport(reportTarget.type, reportTarget.id, reportReason, reportDetails);
      setReportTarget(null); setReportDetails(''); setReportReason('spam');
      showToast('举报已提交，可在个人中心查看进度');
    } catch (error:any) { showToast(error.message || '举报失败'); }
  }

  async function handleAccessRequest() {
    if (!isLoggedIn) return router.push('/login');
    try {
      await api.submitAccessRequest(article.id, accessReason);
      showToast('申请已提交，请等待作者审核');
      setShowAccessModal(false);
    } catch (e: any) {
      showToast(e.message || '申请提交失败');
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
  const displayedScrubberIndex = scrubberPreviewIndex ?? activeVersion;
  const displayedArticle = versions[displayedScrubberIndex] || article;

  return (
    <div className="max-w-3xl mx-auto animate-fade-in">
      {displayedArticle.coverImage && canViewContent && (
        <div className="rounded-xl overflow-hidden mb-8">
          <img src={mediaUrl(displayedArticle.coverImage)} alt="" className="w-full object-cover max-h-96" />
        </div>
      )}

      <h1 className="text-3xl font-bold leading-tight mb-4">{displayedArticle.title}</h1>
      {isRestricted && !canViewContent && (
        <div className="mb-6 p-4 rounded-lg bg-orange-50 border border-orange-200">
          <p className="text-sm text-orange-700">本文仅限标题公开，内容已隐藏。</p>
          <button onClick={() => setShowAccessModal(true)}
            className="mt-2 px-4 py-1.5 rounded-md bg-orange-500 text-white text-sm hover:bg-orange-600 transition-colors">申请访问</button>
        </div>
      )}

      <div className="flex items-center gap-4 text-sm text-claude-muted mb-8 pb-6 border-b border-claude-border">
        <span>{formatVersionTime(displayedArticle)}</span>
        <span>{displayedArticle.viewCount || 0} 阅读</span>
        <span>{displayedArticle.likeCount || 0} 点赞</span>
        <span>{displayedArticle.commentCount || 0} 评论</span>
        {article.visibility === 'title_only' && <span className="text-xs px-2 py-0.5 rounded-full bg-orange-100 text-orange-600">仅标题</span>}
        {displayedArticle.summary && <span className="text-xs px-2 py-0.5 rounded-full bg-claude-hover">有摘要</span>}
      </div>
      <div className="flex items-center gap-3 mb-6 pb-4 border-b border-claude-border">
        <a href={'/user/' + article.userId} className={'inline-flex items-center gap-2 text-sm font-medium hover:underline ' + (following ? 'text-claude-accent' : 'text-claude-text')}>
          <span className="article-detail-author-avatar">{article.authorAvatar ? <img src={mediaUrl(article.authorAvatar)} alt={article.authorName || '作者'} /> : (article.authorName || '用')[0]}</span>
          <span>{article.authorName || '用户'}</span>
        </a>
        {isLoggedIn && article.userId && article.userId !== user?.id && (
          <button onClick={handleFollow}
            className={'text-xs px-2.5 py-1 rounded transition-all ' + (following ? 'border border-claude-border text-claude-muted hover:text-claude-text' : 'bg-claude-text text-white hover:opacity-90')}>
            {following ? '已关注' : '关注'}
          </button>
        )}
        {user?.id === article.userId && (selectedVersionId < 0
          ? <button onClick={openHistoryEditor} className="px-3 py-1 rounded-md bg-claude-text text-white text-xs hover:opacity-90">编辑合集封面</button>
          : <a href={'/editor/' + article.id + '?versionId=' + selectedVersionId} className="px-3 py-1 rounded-md bg-claude-text text-white text-xs hover:opacity-90">编辑此版本</a>
        )}
        {(user?.id === article.userId || user?.role === 'admin') && (
          <button onClick={() => versions.length > 1 ? setShowDeleteChoices(true) : handleDelete(true)} className="px-3 py-1 rounded-md border border-red-200 text-red-500 text-xs hover:bg-red-50">删除</button>
        )}
        {user?.role === 'admin' && <button onClick={() => { setPinMode(article.pinType || 'permanent'); setPinFrom(article.pinnedFrom ? String(article.pinnedFrom).slice(0,19) : ''); setPinUntil(article.pinnedUntil ? String(article.pinnedUntil).slice(0,19) : ''); setShowPinOptions(true); }} className="px-3 py-1 rounded-md border border-claude-border text-xs hover:bg-claude-hover">{article.globalPinned ? '管理全站置顶' : '全站置顶'}</button>}
      </div>
      {versions.length > 1 && <div className="article-version-bar">
        <strong>{displayedScrubberIndex + 1}/{versions.length}</strong>
        <span className="article-version-name">{displayedArticle.versionName || (displayedArticle.versionId === 0 ? '最新版' : `历史版本 ${displayedArticle.versionNo || ''}`)}</span>
        {user?.id === article.userId && <button className="version-order-trigger" onClick={openVersionOrder}>调整顺序</button>}
        {user?.id === article.userId && <div className="version-showcase-actions">
          <button className="version-showcase-trigger" onClick={openHistoryEditor}>{article.historyTitle ? '编辑合集封面' : '设置合集封面'}</button>
        </div>}
        <div className="article-version-scrubber"
          onPointerDown={startDetailVersionScrub}
          onPointerMove={moveDetailVersionScrub}
          onPointerUp={event => finishDetailVersionScrub(event)}
          onPointerCancel={event => finishDetailVersionScrub(event, true)}>
          {versions.map((_, index) => <button key={index} className={index === displayedScrubberIndex ? 'active' : ''}
            onClick={event => { event.stopPropagation(); setActiveVersion(index); }} aria-label={`查看第 ${index + 1} 个版本`} />)}
        </div>
      </div>}

      {canViewContent ? (
        <div className="detail-version-viewport">
          {detailPreviewDirection && (() => { const previewIndex = detailPreviewDirection === 'next' ? activeVersion + 1 : activeVersion - 1; const preview = versions[previewIndex]; return preview ? <div className={`detail-version-underlay is-${detailPreviewDirection}`} aria-hidden="true"><small>{preview.versionName || (Number(preview.versionId) === 0 ? '最新版' : `历史版本 ${preview.versionNo || ''}`)}</small><ArticleContent content={preview.content || ''} /></div> : null; })()}
          <div key={`detail-version-${Number(displayedArticle.versionId ?? 0)}`} className="article-version-swipe article-version-enter" onPointerDown={startVersionSwipe} onPointerMove={moveVersionSwipe} onPointerUp={finishVersionSwipe} onPointerCancel={event => { versionSwipeStart.current = null; setDetailPreviewDirection(null); event.currentTarget.classList.remove('is-dragging'); event.currentTarget.style.removeProperty('--detail-version-x'); }}><ArticleContent content={displayedArticle.content || ''} /></div>
        </div>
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

      {selectedVersionId >= 0 && <div className="flex items-center gap-4 py-4 border-t border-claude-border">
        <button onClick={handleLike}
          className={'flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm transition-all ' + (liked ? 'bg-red-50 text-red-500 border border-red-200' : 'bg-claude-hover text-claude-muted hover:text-claude-text border border-transparent')}>
          {liked ? '♥' : '♡'} {displayedArticle.likeCount || 0}
        </button>
        <button onClick={handleBookmark} disabled={bookmarkBusy} className={'article-secondary-action ' + (bookmarked ? 'active' : '')}>
          <Bookmark size={16} fill={bookmarked ? 'currentColor' : 'none'}/><span>{bookmarked ? '已收藏' : '收藏'}</span>
        </button>
        <button onClick={handleShare} className="article-secondary-action"><Share2 size={16}/><span>分享</span></button>
        {isLoggedIn && user?.id !== article.userId && <button onClick={() => setReportTarget({ type:'article', id:article.id, label:`文章《${article.title}》` })} className="article-secondary-action"><Flag size={16}/><span>举报</span></button>}
      </div>}

      {selectedVersionId >= 0 ? <div className="comments-section">
        <h3 className="comments-heading"><MessageCircle size={18} />评论 <span>{totalComments}</span></h3>
        {isLoggedIn && (
          <div ref={commentComposerRef} className={`comment-composer${replyTo ? ' is-replying' : ''}`}>
            <div className="comment-composer-row">
              <input ref={commentInputRef} type="text" value={commentText} onChange={e => setCommentText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) handleComment(); }} placeholder={replyTo ? '回复 ' + replyTo.name + '...' : '写评论...'}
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
                onEdit={(item) => { setEditingComment(item); setEditingCommentText(item.content); }}
                onWithdraw={withdrawComment}
                onReport={(item) => setReportTarget({ type:'comment', id:item.id, label:`${item.authorName || '用户'}的评论` })}
                onUserClick={(uid) => router.push('/user/' + uid)}
                allMap={flatMap || new Map()}
                highlightedId={highlightCommentId ?? undefined} />
            ))}
          {comments.length < commentRootTotal && <button className="comments-load-more" disabled={loadingMoreComments} onClick={() => loadComments(article.id, selectedVersionId, commentPage + 1, true)}>{loadingMoreComments ? '加载中…' : `加载更多评论主题（剩余 ${Math.max(0, commentRootTotal - comments.length)} 条）`}</button>}
          </div>
        )}
      </div> : null}

      {editingComment && <div className="version-delete-backdrop" onClick={() => setEditingComment(null)}><section className="compact-action-dialog" onClick={event => event.stopPropagation()}><h3>编辑评论</h3><textarea maxLength={2000} value={editingCommentText} onChange={event => setEditingCommentText(event.target.value)} autoFocus/><footer><button onClick={() => setEditingComment(null)}>取消</button><button className="primary" disabled={!editingCommentText.trim()} onClick={saveEditedComment}>保存</button></footer></section></div>}
      {reportTarget && <div className="version-delete-backdrop" onClick={() => setReportTarget(null)}><section className="compact-action-dialog report-action-dialog" onClick={event => event.stopPropagation()}><h3>举报{reportTarget.label}</h3><p>请选择最符合的原因。平台会保留记录并由管理员处理。</p><CustomSelect className="report-reason-select" value={reportReason} onChange={setReportReason} ariaLabel="选择举报原因" options={[{ value:'spam', label:'垃圾广告' }, { value:'abuse', label:'攻击或骚扰' }, { value:'copyright', label:'侵犯版权' }, { value:'privacy', label:'泄露隐私' }, { value:'misinformation', label:'虚假信息' }, { value:'other', label:'其他' }]} /><textarea maxLength={1000} value={reportDetails} onChange={event => setReportDetails(event.target.value)} placeholder="补充说明（选填）"/><footer><button onClick={() => setReportTarget(null)}>取消</button><button className="primary" onClick={submitReport}>提交举报</button></footer></section></div>}

      {showDeleteChoices && <div className="version-delete-backdrop" onClick={() => setShowDeleteChoices(false)}><section className="version-delete-card" onClick={event => event.stopPropagation()}><h3>删除文章版本</h3><p>请选择删除范围。删除当前版本后，将自动展示最近的历史版本。</p><button onClick={() => handleDelete(false)}>仅删除当前版本</button><button className="danger" onClick={() => handleDelete(true)}>删除全部版本</button><button onClick={() => setShowDeleteChoices(false)}>取消</button></section></div>}
      {showHistoryEditor && <div className="version-delete-backdrop" onClick={() => setShowHistoryEditor(false)}><section className="version-delete-card history-showcase-editor" onClick={event => event.stopPropagation()}><h3>设置版本合集封面</h3><p>这张封面会排在所有版本前面，并展示全部版本的阅读、点赞和评论总数。</p><label><span>合集标题</span><input maxLength={200} value={historyTitleDraft} onChange={event => setHistoryTitleDraft(event.target.value)} /></label><label><span>合集正文</span><textarea value={historyContentDraft} onChange={event => setHistoryContentDraft(event.target.value)} /></label><label className="history-cover-upload"><span>合集封面</span>{historyCoverDraft && <img src={mediaUrl(historyCoverDraft)} alt="合集封面预览" />}<input type="file" accept="image/*" onChange={event => uploadHistoryCover(event.target.files?.[0])} /><small>{uploadingHistoryCover ? '上传中…' : '点击选择图片'}</small></label><button onClick={saveHistoryShowcase} disabled={uploadingHistoryCover}>保存合集封面</button>{(article.historyTitle || article.historyContent || article.historyCoverImage) && <button className="danger" onClick={removeHistoryShowcase} disabled={removingHistoryShowcase}>{removingHistoryShowcase ? '取消中…' : '取消使用合集封面'}</button>}<button onClick={() => setShowHistoryEditor(false)}>取消</button></section></div>}
      {showVersionOrder && <div className="version-delete-backdrop" onClick={() => setShowVersionOrder(false)}><section className="version-delete-card version-order-card" onClick={event => event.stopPropagation()}><h3>调整全部版本顺序</h3><p>长按任意版本后上下拖动排序；也可以编辑名称，方便读者区分。</p><div className="version-order-list">{versionOrderDraft.map(item => <div ref={node => { const id=Number(item.versionId); if (node) versionOrderRowRefs.current.set(id,node); else versionOrderRowRefs.current.delete(id); }} className={`version-order-row${draggingVersionId === Number(item.versionId) ? ' is-dragging' : ''}`} data-version-id={item.versionId} key={item.versionId} onPointerDown={event => beginVersionDrag(event,item)} onPointerMove={moveDraggedVersion} onPointerUp={endVersionDrag} onPointerCancel={endVersionDrag}><GripVertical className="version-drag-handle" size={19} /><span>{editingVersionId === Number(item.versionId) ? <span className="version-name-editor"><input autoFocus maxLength={100} value={versionNameDraft} onPointerDown={event => event.stopPropagation()} onChange={event => setVersionNameDraft(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') saveVersionName(item); }} /><button onPointerDown={event => event.stopPropagation()} onClick={() => saveVersionName(item)}>保存</button></span> : <b>{item.versionName || (item.versionId === 0 ? '最新版' : `历史版本 ${item.versionNo || ''}`)} {item.versionId === 0 && <em>当前</em>}</b>}<small>发布时间：{formatVersionTime(item)}</small><button className="version-name-trigger" onPointerDown={event => event.stopPropagation()} onClick={() => { setEditingVersionId(Number(item.versionId)); setVersionNameDraft(item.versionName || (item.versionId === 0 ? '最新版' : `历史版本 ${item.versionNo || ''}`)); }}>编辑名称</button></span></div>)}</div><button onClick={saveVersionOrder}>保存顺序</button><button onClick={() => setShowVersionOrder(false)}>取消</button></section></div>}
      {showPinOptions && <div className="version-delete-backdrop" onClick={() => setShowPinOptions(false)}><section className="version-delete-card pin-options-card" onClick={event => event.stopPropagation()}><h3>设置全站置顶</h3><p>选择这篇文章在每位用户列表中的置顶方式。</p><label><input type="radio" checked={pinMode === 'permanent'} onChange={() => setPinMode('permanent')} /><span><b>永久置顶</b><small>持续显示在所有用户列表顶部</small></span></label><label><input type="radio" checked={pinMode === 'until'} onChange={() => { setPinMode('until'); setShowPinTimePicker(true); }} /><span><b>定时置顶</b><small>设置开始与结束日期，到期后自动结束</small></span></label>{pinMode === 'until' && <button className="pin-time-range-trigger" onClick={() => setShowPinTimePicker(true)}><small>置顶时间范围</small><strong>{pinFrom ? formatVersionTime({ createdAt:pinFrom }) : '现在'}　至　{pinUntil ? formatVersionTime({ createdAt:pinUntil }) : '请选择结束时间'}</strong></button>}<label><input type="radio" checked={pinMode === 'once'} onChange={() => setPinMode('once')} /><span><b>单次置顶</b><small>每位用户阅读后不再为其置顶</small></span></label><button onClick={() => saveGlobalPin(true)} disabled={pinMode === 'until' && !pinUntil}>保存置顶规则</button>{article.globalPinned && <button className="danger" onClick={() => saveGlobalPin(false)}>取消全站置顶</button>}<button onClick={() => setShowPinOptions(false)}>取消</button></section></div>}
      {showPinTimePicker && <TimeRangePicker title="设置置顶时间" from={pinFrom || localDateTimeValue()} to={pinUntil || localDateTimeValue(new Date(Date.now() + 86400000))} onClose={() => setShowPinTimePicker(false)} onApply={(from,to) => { setPinFrom(from); setPinUntil(to); setShowPinTimePicker(false); }} />}

      {showBookmarkFolders && <div className="system-dialog-backdrop" onMouseDown={() => setShowBookmarkFolders(false)}>
        <section className="system-dialog bookmark-folder-dialog" role="dialog" aria-modal="true" aria-labelledby="bookmark-folder-title" onMouseDown={event => event.stopPropagation()}>
          <header><div><span>MY LIBRARY</span><h2 id="bookmark-folder-title">保存到收藏夹</h2></div><button type="button" onClick={() => setShowBookmarkFolders(false)} aria-label="关闭"><X size={19}/></button></header>
          <p>收藏与点赞相互独立，选择一个收藏夹便于以后查找。</p>
          <div className="bookmark-folder-options">{bookmarkFolders.map(folder => <button type="button" key={folder.id} className={bookmarkFolderId === Number(folder.id) ? 'selected' : ''} onClick={() => setBookmarkFolderId(Number(folder.id))}><span><b>{folder.name}</b><small>{folder.itemCount || 0} 篇文章</small></span><em>{bookmarkFolderId === Number(folder.id) && <Check size={16}/>}</em></button>)}</div>
          <footer>{bookmarked && <button type="button" className="danger-text" onClick={removeBookmark} disabled={bookmarkBusy}>取消收藏</button>}<button type="button" onClick={() => setShowBookmarkFolders(false)} disabled={bookmarkBusy}>返回</button><button type="button" className="primary" onClick={saveBookmarkFolder} disabled={!bookmarkFolderId || bookmarkBusy}>{bookmarkBusy ? '保存中…' : '保存到这里'}</button></footer>
        </section>
      </div>}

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
