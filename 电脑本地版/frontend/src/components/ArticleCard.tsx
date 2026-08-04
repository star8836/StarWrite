'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PointerEvent, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { api, mediaUrl } from '@/lib/api';
import { formatDateTime } from '@/lib/date';

interface ArticleCardProps {
  article: any;
  layout?: 'grid' | 'list' | 'double';
  onOpen?: () => void;
  href?: string;
  highlight?: string;
}

// 模块级缓存让同一首页会话中的卡片返回后保留已加载版本及用户停留位置。
const articleVersionCache = new Map<number, any[]>();
const articleVersionIndexCache = new Map<number, number>();

function preferredInitialVersionIndex(items: any[], article: any) {
  if (!items.length) return 0;
  // A historical search hit is the only case in which the feed should open on
  // an older version. Normal home-feed records use versionId 0.
  const requestedVersionId = Number(article.versionId ?? 0);
  if (requestedVersionId > 0) {
    const requestedIndex = items.findIndex(item => Number(item.versionId) === requestedVersionId);
    if (requestedIndex >= 0) return requestedIndex;
  }
  const showcaseIndex = items.findIndex(item => Boolean(item.historyShowcase) || Number(item.versionId) < 0);
  if (showcaseIndex >= 0) return showcaseIndex;
  const latestIndex = items.findIndex(item => Number(item.versionId) === 0);
  return latestIndex >= 0 ? latestIndex : 0;
}

function validCachedVersions(article: any) {
  const cached = articleVersionCache.get(article.id);
  if (!cached?.length || cached.length !== Number(article.versionCount || 1)) return undefined;
  const cachedCurrent = cached.find(item => Number(item.versionId) === 0) || cached[0];
  const liveStamp = article.currentVersionPublishedAt || article.updatedAt || article.createdAt;
  const cachedStamp = cachedCurrent.currentVersionPublishedAt || cachedCurrent.updatedAt || cachedCurrent.createdAt;
  return String(liveStamp || '') === String(cachedStamp || '') ? cached : undefined;
}

type MediaSlide = { type: 'image' | 'video'; url: string; poster?: string; crop?: { aspect:number; x:number; y:number; zoom:number }; excerpt: string };

function parseMediaSpec(value: string) {
  const [source, ...options] = value.split('|');
  const posterOption = options.find(option => option.startsWith('poster:'));
  const cropOption = options.find(option => option.startsWith('crop:'));
  const cropValues = cropOption?.slice('crop:'.length).split(',').map(Number);
  const crop = cropValues && cropValues.length >= 3 && cropValues.every(Number.isFinite)
    ? { aspect:Math.max(.5,Math.min(2,cropValues[0])), x:Math.max(0,Math.min(100,cropValues[1])), y:Math.max(0,Math.min(100,cropValues[2])), zoom:Math.max(1,Math.min(3,cropValues[3] || 1)) }
    : undefined;
  return {
    url: mediaUrl(source.trim()),
    poster: posterOption ? mediaUrl(posterOption.slice('poster:'.length).trim()) : undefined,
    crop,
  };
}

function VideoPreview({ slide, onError }: { slide: MediaSlide; onError?: () => void }) {
  return <video src={slide.url} poster={slide.poster} muted playsInline preload={slide.poster ? 'none' : 'metadata'} onError={onError}
    style={slide.crop ? { objectPosition:`${slide.crop.x}% ${slide.crop.y}%`, transform:`scale(${slide.crop.zoom})`, transformOrigin:`${slide.crop.x}% ${slide.crop.y}%` } : undefined}
    onLoadedMetadata={event => {
      if (slide.poster) return;
      const video = event.currentTarget;
      if (Number.isFinite(video.duration) && video.duration > 0) video.currentTime = Math.min(.08, video.duration);
    }} />;
}

function plainText(value: string) {
  return value
    .replace(/\[\[(?:image|video):[^\]]+\]\]/gi, ' ')
    .replace(/[#*【】→]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function previewText(value: string, title = '') {
  const normalizedTitle = plainText(title).toLocaleLowerCase();
  const seen = new Set<string>();
  const paragraphs = String(value || '')
    .replace(/\[\[(?:image|video):[^\]]+\]\]/gi, '\n')
    .split(/\r?\n+/)
    .map(plainText)
    .filter(Boolean)
    .filter(paragraph => {
      const normalized = paragraph.toLocaleLowerCase();
      if (seen.has(normalized)) return false;
      seen.add(normalized);
      return true;
    });
  const bodyParagraphs = normalizedTitle
    ? paragraphs.filter(paragraph => paragraph.toLocaleLowerCase() !== normalizedTitle)
    : paragraphs;
  // Preserve one copy when the body only repeats the title. Otherwise the
  // excerpt node disappears and this version's card becomes shorter.
  return (bodyParagraphs.length ? bodyParagraphs : paragraphs.slice(0, 1)).join(' ').trim();
}

function firstParagraph(value: string) {
  const cleaned = value.replace(/\[\[(?:image|video):[^\]]+\]\]/gi, '').trim();
  const paragraph = cleaned.split(/\n\s*\n|\r?\n/).map(plainText).find(Boolean);
  return paragraph || plainText(cleaned);
}

function lastParagraph(value: string) {
  const cleaned = value.replace(/\[\[(?:image|video):[^\]]+\]\]/gi, '').trim();
  const paragraphs = cleaned.split(/\n\s*\n|\r?\n/).map(plainText).filter(Boolean);
  return paragraphs[paragraphs.length - 1] || plainText(cleaned);
}

function mediaSlides(article: any): MediaSlide[] {
  const content = String(article.content || '');
  const matches = [...content.matchAll(/\[\[(image|video):([^\]]+)\]\]/gi)];
  const slides: MediaSlide[] = [];
  if (article.coverImage) {
    const beforeFirstMedia = matches.length ? content.slice(0, matches[0].index || 0) : content;
    slides.push({ type: 'image', url: mediaUrl(article.coverImage), excerpt: firstParagraph(beforeFirstMedia) || plainText(content) });
  }
  matches.forEach((match, index) => {
    const start = (match.index || 0) + match[0].length;
    const end = index + 1 < matches.length ? (matches[index + 1].index || content.length) : content.length;
    const { url, poster, crop } = parseMediaSpec(match[2]);
    if (!url || slides.some(slide => slide.url === url)) return;
    const previousStart = index > 0 ? (matches[index - 1].index || 0) + matches[index - 1][0].length : 0;
    const followingParagraph = firstParagraph(content.slice(start, end));
    const precedingParagraph = lastParagraph(content.slice(previousStart, match.index || 0));
    slides.push({
      type: match[1].toLowerCase() as 'image' | 'video',
      url,
      poster,
      crop,
      excerpt: followingParagraph || precedingParagraph || plainText(content),
    });
  });
  return slides;
}

function highlightedText(value: string, query?: string) {
  const needle = query?.trim();
  if (!needle) return value;
  const index = value.toLocaleLowerCase().indexOf(needle.toLocaleLowerCase());
  if (index < 0) return value;
  return <>{value.slice(0, index)}<mark>{value.slice(index, index + needle.length)}</mark>{value.slice(index + needle.length)}</>;
}

export default function ArticleCard({ article, layout = 'grid', onOpen, href, highlight }: ArticleCardProps) {
  const router = useRouter();
  const initialVersions = validCachedVersions(article) || [article];
  const [articleVersions, setArticleVersions] = useState<any[]>(initialVersions);
  const [articleVersionIndex, setArticleVersionIndex] = useState(() => articleVersionIndexCache.has(article.id)
    ? Math.min(articleVersionIndexCache.get(article.id) || 0, initialVersions.length - 1)
    : preferredInitialVersionIndex(initialVersions, article));
  const shownArticle = articleVersions[articleVersionIndex] || article;
  const isHistoryShowcase = Boolean(shownArticle.historyShowcase || Number(shownArticle.versionId) < 0);
  const slides = useMemo(() => mediaSlides(shownArticle).map(slide => ({
    ...slide,
    excerpt: previewText(slide.excerpt, shownArticle.title),
  })), [shownArticle]);
  const [active, setActive] = useState(0);
  const [slideDirection, setSlideDirection] = useState<'next' | 'previous' | null>(null);
  const [outgoing, setOutgoing] = useState<{ slide: MediaSlide; index: number; direction: 'next' | 'previous'; offset: number } | null>(null);
  const [slideStartOffset, setSlideStartOffset] = useState(0);
  const [dragPreviewDirection, setDragPreviewDirection] = useState<'next' | 'previous' | null>(null);
  const cleanContent = previewText(shownArticle.summary || shownArticle.content || '', shownArticle.title);
  const [displayedExcerpt, setDisplayedExcerpt] = useState(() => slides[0]?.excerpt || cleanContent);
  const [textSlideIndex, setTextSlideIndex] = useState(0);
  const [excerptPhase, setExcerptPhase] = useState<'idle' | 'hidden' | 'out' | 'in'>('idle');
  const [versionMotion, setVersionMotion] = useState<'next' | 'previous' | null>(null);
  const [versionPreviewDirection, setVersionPreviewDirection] = useState<'next' | 'previous' | null>(null);
  const displayedExcerptRef = useRef(displayedExcerpt);
  const [failed, setFailed] = useState<Set<string>>(() => new Set());
  // startX 服务于图片堆叠；contentStart 服务于非图片区域的历史版本切换。
  // 两套手势状态必须隔离，才能避免滑图片时误切文章版本或触发链接跳转。
  const startX = useRef<number | null>(null);
  const historyStartX = useRef<number | null>(null);
  const pendingHistoryIndex = useRef<number | null>(null);
  const contentStart = useRef<{ x:number; y:number; startedAt:number; axis?:'horizontal'|'vertical' } | null>(null);
  const versionPreviewDirectionRef = useRef<'next' | 'previous' | null>(null);
  const versionDragFrameRef = useRef<number | null>(null);
  const versionDragTargetRef = useRef<HTMLDivElement | null>(null);
  const versionBodyRef = useRef<HTMLDivElement | null>(null);
  const pendingVersionDragXRef = useRef(0);
  const swiped = useRef(false);
  const slideTimerRef = useRef<number | null>(null);
  const versionMotionTimerRef = useRef<number | null>(null);
  const versionSwapTimerRef = useRef<number | null>(null);
  const dragFrameRef = useRef<number | null>(null);
  const dragTargetRef = useRef<HTMLAnchorElement | null>(null);
  const pendingDragXRef = useRef(0);
  const current = slides[Math.min(active, Math.max(0, slides.length - 1))];
  const authorName = article.authorName || '用户' + (article.userId || '');
  const authorAvatar = mediaUrl(article.authorAvatar);
  const displayTags = (article.tags || []).slice(0, layout === 'grid' ? 2 : 3);
  const isTitleOnly = article.visibility === 'title_only';
  const isFollowingAuthor = article.following;
  const selectedCardVersionId = Number(shownArticle.versionId ?? 0);
  const articleHref = href || `/article/${article.id}?versionId=${selectedCardVersionId}`;
  const versionPreviewIndex = versionPreviewDirection === 'next' ? articleVersionIndex + 1 : versionPreviewDirection === 'previous' ? articleVersionIndex - 1 : -1;
  // 拖动尚未松手时直接渲染相邻版本作为底层预览，松手后再提交 active index。
  const versionPreviewArticle = versionPreviewIndex >= 0 && versionPreviewIndex < articleVersions.length ? articleVersions[versionPreviewIndex] : null;
  const shownTimeLabel = formatDateTime(shownArticle.updatedAt || shownArticle.createdAt);
  const previewTime = versionPreviewArticle ? new Date(versionPreviewArticle.updatedAt || versionPreviewArticle.createdAt) : null;
  const previewTimeLabel = formatDateTime(previewTime);

  useEffect(() => {
    const cached = validCachedVersions(article);
    if (cached?.length) {
      setArticleVersions(cached);
      setArticleVersionIndex(articleVersionIndexCache.has(article.id)
        ? Math.min(articleVersionIndexCache.get(article.id) || 0, cached.length - 1)
        : preferredInitialVersionIndex(cached, article));
      return;
    }
    setArticleVersions([article]);
    setArticleVersionIndex(0);
    if (Number(article.versionCount || 1) > 1) api.getArticleVersions(article.id).then(items => {
      const next = items?.length ? items : [article];
      articleVersionCache.set(article.id, next);
      setArticleVersions(next);
      setArticleVersionIndex(preferredInitialVersionIndex(next, article));
    }).catch(() => {});
  }, [article]);

  useEffect(() => { articleVersionIndexCache.set(article.id, articleVersionIndex); }, [article.id, articleVersionIndex]);

  useEffect(() => { setActive(0); }, [articleVersionIndex]);

  useEffect(() => () => {
    if (slideTimerRef.current) window.clearTimeout(slideTimerRef.current);
    if (versionMotionTimerRef.current) window.clearTimeout(versionMotionTimerRef.current);
    if (versionSwapTimerRef.current) window.clearTimeout(versionSwapTimerRef.current);
    if (dragFrameRef.current) window.cancelAnimationFrame(dragFrameRef.current);
    if (versionDragFrameRef.current) window.cancelAnimationFrame(versionDragFrameRef.current);
  }, []);

  function showArticleVersion(nextIndex: number, _animate = true) {
    const safeIndex = Math.max(0, Math.min(articleVersions.length - 1, nextIndex));
    if (safeIndex === articleVersionIndex) return;
    const nextArticle = articleVersions[safeIndex] || article;
    const nextSlides = mediaSlides(nextArticle);
    const nextExcerpt = previewText(nextSlides[0]?.excerpt || nextArticle.summary || nextArticle.content || '', nextArticle.title);
    displayedExcerptRef.current = nextExcerpt;
    setDisplayedExcerpt(nextExcerpt);
    setTextSlideIndex(0);
    setActive(0);
    // The neighbouring version already follows the finger as the underlay.
    // Keep hand-off visually continuous: a second text/body entrance animation
    // here causes a flash after the drag has already revealed the new version.
    setExcerptPhase('idle');
    setVersionMotion(null);
    setArticleVersionIndex(safeIndex);
    if (versionMotionTimerRef.current) window.clearTimeout(versionMotionTimerRef.current);
    versionMotionTimerRef.current = window.setTimeout(() => setExcerptPhase('idle'), 80);
  }

  useEffect(() => {
    const nextExcerpt = current?.excerpt || cleanContent;
    if (nextExcerpt === displayedExcerptRef.current) {
      setTextSlideIndex(active);
      setExcerptPhase(currentPhase => currentPhase === 'in' ? currentPhase : 'idle');
      return;
    }
    const swapTimer = window.setTimeout(() => {
      displayedExcerptRef.current = nextExcerpt;
      setDisplayedExcerpt(nextExcerpt);
      setTextSlideIndex(active);
      setExcerptPhase('in');
    }, 150);
    const finishTimer = window.setTimeout(() => setExcerptPhase('idle'), 330);
    return () => { window.clearTimeout(swapTimer); window.clearTimeout(finishTimer); };
  }, [active, cleanContent, current?.excerpt]);

  const showPrimaryHeading = active === 0 && textSlideIndex === 0;

  function openCard(event: React.MouseEvent<HTMLElement>) {
    if (swiped.current) { event.preventDefault(); return; }
    const target = event.target as HTMLElement;
    if (target.closest('a,button,input,select,textarea,[role="button"]')) return;
    onOpen?.();
    router.push(articleHref);
  }

  function contentPointerDown(event: PointerEvent<HTMLElement>) {
    if (articleVersions.length < 2) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const origin = event.target as HTMLElement;
    if (origin.closest('.article-media-carousel,.article-history-picker')) return;
    window.getSelection()?.removeAllRanges();
    contentStart.current = { x:event.clientX, y:event.clientY, startedAt:performance.now() };
    versionPreviewDirectionRef.current = null;
    setVersionPreviewDirection(null);
  }

  function contentPointerMove(event: PointerEvent<HTMLElement>) {
    const gesture = contentStart.current;
    if (!gesture) return;
    const delta = event.clientX - gesture.x;
    const deltaY = event.clientY - gesture.y;
    if (!gesture.axis && Math.hypot(delta, deltaY) >= 7) {
      gesture.axis = Math.abs(delta) > Math.abs(deltaY) * 1.15 ? 'horizontal' : 'vertical';
      if (gesture.axis === 'horizontal') {
        event.currentTarget.setPointerCapture?.(event.pointerId);
        const target = versionBodyRef.current;
        target?.classList.add('is-version-dragging');
        target?.style.setProperty('--version-drag-x', '0px');
        swiped.current = true;
        window.getSelection()?.removeAllRanges();
        event.preventDefault();
      }
    }
    if (gesture.axis !== 'horizontal') return;
    const atStart = articleVersionIndex === 0 && delta > 0;
    const atEnd = articleVersionIndex === articleVersions.length - 1 && delta < 0;
    const nextPreviewDirection = Math.abs(delta) < 7 || atStart || atEnd ? null : delta < 0 ? 'next' : 'previous';
    if (nextPreviewDirection !== versionPreviewDirectionRef.current) {
      versionPreviewDirectionRef.current = nextPreviewDirection;
      setVersionPreviewDirection(nextPreviewDirection);
    }
    pendingVersionDragXRef.current = atStart || atEnd ? delta * .18 : delta;
    versionDragTargetRef.current = versionBodyRef.current;
    if (versionDragFrameRef.current == null) {
      versionDragFrameRef.current = window.requestAnimationFrame(() => {
        versionDragTargetRef.current?.style.setProperty('--version-drag-x', `${pendingVersionDragXRef.current}px`);
        versionDragFrameRef.current = null;
      });
    }
    event.preventDefault();
  }

  function contentPointerUp(event: PointerEvent<HTMLElement>) {
    const gesture = contentStart.current;
    if (!gesture || articleVersions.length < 2) return;
    const delta = event.clientX - gesture.x;
    const horizontal = gesture.axis === 'horizontal';
    const gestureDuration = performance.now() - gesture.startedAt;
    contentStart.current = null;
    const captureTarget = event.currentTarget;
    const target = versionBodyRef.current;
    if (!target) return;
    if (versionDragFrameRef.current) {
      window.cancelAnimationFrame(versionDragFrameRef.current);
      versionDragFrameRef.current = null;
      target.style.setProperty('--version-drag-x', `${pendingVersionDragXRef.current}px`);
    }
    if (captureTarget.hasPointerCapture?.(event.pointerId)) captureTarget.releasePointerCapture?.(event.pointerId);
    const nextIndex = delta < 0 ? articleVersionIndex + 1 : articleVersionIndex - 1;
    const canSwitch = horizontal && Math.abs(delta) >= 38 && nextIndex >= 0 && nextIndex < articleVersions.length;
    const commitWithoutReplay = canSwitch && gestureDuration >= 260;
    if (horizontal && commitWithoutReplay) {
      target.classList.remove('is-version-dragging');
      target.classList.add('is-version-handoff');
      target.style.removeProperty('--version-drag-x');
      flushSync(() => {
        showArticleVersion(nextIndex, false);
        versionPreviewDirectionRef.current = null;
        setVersionPreviewDirection(null);
      });
      window.setTimeout(() => target.classList.remove('is-version-handoff'), 48);
    } else if (horizontal) {
      target.classList.remove('is-version-dragging');
      target.classList.add('is-version-settling');
      target.style.setProperty('--version-drag-x', canSwitch ? `${delta < 0 ? -target.clientWidth : target.clientWidth}px` : '0px');
      if (versionSwapTimerRef.current) window.clearTimeout(versionSwapTimerRef.current);
      versionSwapTimerRef.current = window.setTimeout(() => {
        target.classList.add('is-version-handoff');
        target.classList.remove('is-version-settling');
        target.style.removeProperty('--version-drag-x');
        flushSync(() => {
          if (canSwitch) showArticleVersion(nextIndex, false);
          versionPreviewDirectionRef.current = null;
          setVersionPreviewDirection(null);
        });
        window.requestAnimationFrame(() => target.classList.remove('is-version-handoff'));
      }, canSwitch ? 180 : 150);
    } else {
      target.classList.remove('is-version-dragging');
      target.style.removeProperty('--version-drag-x');
      versionPreviewDirectionRef.current = null;
      setVersionPreviewDirection(null);
    }
    if (canSwitch) {
      event.preventDefault(); event.stopPropagation(); swiped.current = true;
    }
    window.setTimeout(() => { swiped.current = false; }, 320);
  }

  function contentPointerCancel(_event: PointerEvent<HTMLElement>) {
    contentStart.current = null;
    if (versionDragFrameRef.current) window.cancelAnimationFrame(versionDragFrameRef.current);
    versionDragFrameRef.current = null;
    versionPreviewDirectionRef.current = null;
    setVersionPreviewDirection(null);
    const target = versionBodyRef.current;
    target?.classList.remove('is-version-dragging');
    target?.style.removeProperty('--version-drag-x');
    window.setTimeout(() => { swiped.current = false; }, 80);
  }

  function selectVersionFromPointer(event: PointerEvent<HTMLSpanElement>) {
    if (articleVersions.length < 2) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(0.999, (event.clientX - rect.left) / rect.width));
    // The scrubber follows the finger directly. Replaying an entrance animation
    // for every crossed dot produces a visible second bounce on mobile.
    showArticleVersion(Math.floor(ratio * articleVersions.length), false);
  }

  function historyPointerDown(event: PointerEvent<HTMLSpanElement>) {
    event.preventDefault();
    event.stopPropagation();
    swiped.current = true;
    historyStartX.current = event.clientX;
    const versionControl = (event.target as HTMLElement).closest<HTMLElement>('[data-version-index]');
    const exactVersionIndex = Number(versionControl?.dataset.versionIndex);
    pendingHistoryIndex.current = versionControl && Number.isInteger(exactVersionIndex) ? exactVersionIndex : null;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    // Do not swap the selected version during pointerdown. Re-rendering the
    // scrubber before the synthetic click lands can retarget a mobile tap to
    // the article card and unexpectedly open the detail page. Exact dots are
    // committed by their click handler; dragging is still live in pointermove.
  }

  function historyPointerMove(event: PointerEvent<HTMLSpanElement>) {
    if (!event.currentTarget.hasPointerCapture?.(event.pointerId)) return;
    if (historyStartX.current == null || Math.abs(event.clientX - historyStartX.current) < 4) return;
    pendingHistoryIndex.current = null;
    event.preventDefault();
    swiped.current = true;
    selectVersionFromPointer(event);
  }

  function historyPointerUp(event: PointerEvent<HTMLSpanElement>) {
    event.preventDefault();
    event.stopPropagation();
    swiped.current = true;
    historyStartX.current = null;
    const exactVersionIndex = pendingHistoryIndex.current;
    pendingHistoryIndex.current = null;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    if (event.type !== 'pointercancel' && exactVersionIndex != null) {
      if (event.pointerType === 'touch') window.setTimeout(() => showArticleVersion(exactVersionIndex, false), 0);
      else showArticleVersion(exactVersionIndex, false);
    }
    window.setTimeout(() => { swiped.current = false; }, 320);
  }

  function blockClickAfterSwipe(event: React.MouseEvent<HTMLDivElement>) {
    if (!swiped.current) return;
    event.preventDefault();
    event.stopPropagation();
  }

  function openCardByKeyboard(event: React.KeyboardEvent<HTMLElement>) {
    if (event.target !== event.currentTarget || event.key !== 'Enter') return;
    event.preventDefault();
    onOpen?.();
    router.push(articleHref);
  }

  function moveToSlide(index: number, releaseOffset = 0) {
    if (!current || index === active || index < 0 || index >= slides.length) return;
    const direction = index > active ? 'next' : 'previous';
    const nextExcerpt = slides[index]?.excerpt || cleanContent;
    if (nextExcerpt !== displayedExcerptRef.current) setExcerptPhase('out');
    else {
      setTextSlideIndex(index);
      setExcerptPhase('idle');
    }
    setOutgoing({ slide: current, index: active, direction, offset: releaseOffset });
    setSlideStartOffset(releaseOffset);
    setSlideDirection(direction);
    setActive(index);
    if (slideTimerRef.current) window.clearTimeout(slideTimerRef.current);
    slideTimerRef.current = window.setTimeout(() => setOutgoing(null), 300);
  }

  function openArticle(event?: React.MouseEvent) {
    if (swiped.current) {
      event?.preventDefault();
      return;
    }
    onOpen?.();
  }

  function pointerDown(event: PointerEvent<HTMLAnchorElement>) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (slideTimerRef.current) {
      window.clearTimeout(slideTimerRef.current);
      slideTimerRef.current = null;
    }
    // A new gesture takes control immediately instead of waiting for the old
    // outgoing layer (which sits above the current image) to finish fading.
    if (outgoing) setOutgoing(null);
    if (slideDirection) setSlideDirection(null);
    setSlideStartOffset(0);
    setDragPreviewDirection(null);
    startX.current = event.clientX;
    swiped.current = false;
    event.currentTarget.style.setProperty('--media-drag-x', '0px');
    event.currentTarget.setPointerCapture?.(event.pointerId);
    event.currentTarget.classList.add('is-pointer-dragging');
  }

  function pointerMove(event: PointerEvent<HTMLAnchorElement>) {
    if (startX.current == null) return;
    const rawDelta = event.clientX - startX.current;
    const atStart = active === 0 && rawDelta > 0;
    const atEnd = active === slides.length - 1 && rawDelta < 0;
    const visualDelta = atStart || atEnd ? rawDelta * .28 : rawDelta;
    const nextDirection = rawDelta < -8 && active < slides.length - 1 ? 'next' : rawDelta > 8 && active > 0 ? 'previous' : null;
    if (nextDirection !== dragPreviewDirection) setDragPreviewDirection(nextDirection);
    pendingDragXRef.current = visualDelta;
    dragTargetRef.current = event.currentTarget;
    if (dragFrameRef.current == null) {
      dragFrameRef.current = window.requestAnimationFrame(() => {
        dragTargetRef.current?.style.setProperty('--media-drag-x', `${pendingDragXRef.current}px`);
        dragFrameRef.current = null;
      });
    }
    if (Math.abs(rawDelta) > 7) swiped.current = true;
  }

  function pointerUp(event: PointerEvent<HTMLAnchorElement>) {
    if (startX.current == null) return;
    const delta = event.clientX - startX.current;
    startX.current = null;
    if (dragFrameRef.current) {
      window.cancelAnimationFrame(dragFrameRef.current);
      dragFrameRef.current = null;
    }
    event.currentTarget.style.setProperty('--media-drag-x', `${delta}px`);
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    setDragPreviewDirection(null);
    if (slides.length < 2) {
      event.currentTarget.classList.remove('is-pointer-dragging');
      event.currentTarget.style.removeProperty('--media-drag-x');
      return;
    }
    if (Math.abs(delta) < 35) {
      event.currentTarget.classList.remove('is-pointer-dragging');
      event.currentTarget.style.removeProperty('--media-drag-x');
      window.setTimeout(() => { swiped.current = false; }, 80);
      return;
    }
    swiped.current = true;
    moveToSlide(delta < 0 ? Math.min(slides.length - 1, active + 1) : Math.max(0, active - 1), delta);
    event.currentTarget.classList.remove('is-pointer-dragging');
    event.currentTarget.style.removeProperty('--media-drag-x');
    window.setTimeout(() => { swiped.current = false; }, 80);
  }

  function cancelPointer(event: PointerEvent<HTMLAnchorElement>) {
    startX.current = null;
    setDragPreviewDirection(null);
    if (dragFrameRef.current) {
      window.cancelAnimationFrame(dragFrameRef.current);
      dragFrameRef.current = null;
    }
    event.currentTarget.classList.remove('is-pointer-dragging');
    event.currentTarget.style.removeProperty('--media-drag-x');
    swiped.current = false;
  }

  function selectStackedSlide(event: React.MouseEvent | React.KeyboardEvent, index: number) {
    event.preventDefault();
    event.stopPropagation();
    swiped.current = true;
    moveToSlide(index);
    window.setTimeout(() => { swiped.current = false; }, 80);
  }

  function stackPreview(index: number, className: string, label: string) {
    const slide = slides[index];
    if (!slide) return null;
    return <span className={`media-stack-card ${className}`} role="button" tabIndex={0} aria-label={label}
      onPointerDown={event => event.stopPropagation()}
      onClick={event => selectStackedSlide(event, index)}
      onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') selectStackedSlide(event, index); }}>
      {slide.type === 'video'
        ? <VideoPreview slide={slide} />
        : <img src={slide.url} alt="" loading="lazy" decoding="async" draggable={false} />}
    </span>;
  }

  function fail(url: string) {
    setFailed(value => new Set(value).add(url));
  }

  const media = current && !failed.has(current.url) ? (
    <Link href={articleHref} onClick={openArticle} className={`article-media-carousel ${layout === 'list' ? 'is-list' : ''}`}
      onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={cancelPointer} onDragStart={event => event.preventDefault()} draggable={false}>
      {isHistoryShowcase && <span className="history-collection-ribbon">版本合集</span>}
      {!dragPreviewDirection && active > 0 && stackPreview(active - 1, 'media-stack-left', '切换到上一张图片')}
      {!dragPreviewDirection && active < slides.length - 1 && stackPreview(active + 1, 'media-stack-right', '切换到下一张图片')}
      {dragPreviewDirection === 'previous' && stackPreview(active - 1, 'media-stack-revealed', '切换到上一张图片')}
      {dragPreviewDirection === 'next' && stackPreview(active + 1, 'media-stack-revealed', '切换到下一张图片')}
      <span className="media-motion-viewport">
        {outgoing && <span key={`out-${outgoing.index}-${active}`} className={`media-slide media-slide-out media-slide-out-${outgoing.direction}`} style={{ '--media-release-x': `${outgoing.offset}px` } as React.CSSProperties} aria-hidden="true">
          {outgoing.slide.type === 'video'
            ? <VideoPreview slide={outgoing.slide} />
            : <img src={outgoing.slide.url} alt="" draggable={false} />}
        </span>}
        <span key={`current-${active}`} className={`media-slide${slideDirection ? ` media-slide-in media-slide-in-${slideDirection}` : ''}`} style={{ '--media-release-x': `${slideStartOffset}px` } as React.CSSProperties}>
          {current.type === 'video'
            ? <VideoPreview slide={current} onError={() => fail(current.url)} />
            : <img src={current.url} alt="" loading="lazy" decoding="async" draggable={false} onError={() => fail(current.url)} />}
          {slides.length > 1 && <span className="media-count">{active + 1}/{slides.length}</span>}
        </span>
      </span>
    </Link>
  ) : null;

  const author = (
    <Link href={`/user/${article.userId}`} className={`article-card-author ${isFollowingAuthor ? 'following' : ''}`}>
      <span className="article-author-avatar">{authorAvatar ? <img src={authorAvatar} alt={authorName} loading="lazy" decoding="async" /> : authorName[0]}</span>
      <span>{authorName}</span>
    </Link>
  );

  const floatingHistoryPicker = articleVersions.length > 1 ? (
    <span className="article-history-picker article-history-floating" onClick={event => { event.preventDefault(); event.stopPropagation(); }} onPointerDown={historyPointerDown} onPointerMove={historyPointerMove} onPointerUp={historyPointerUp} onPointerCancel={historyPointerUp} aria-label={`文章版本 ${articleVersionIndex + 1}/${articleVersions.length}`}>
      {articleVersions.map((_:any,index:number) => (
        <i
          key={index}
          className={index === articleVersionIndex ? 'active' : ''}
          role="button"
          tabIndex={0}
          data-version-index={index}
          aria-label={`切换到版本 ${index + 1}`}
          onClick={event => {
            event.preventDefault();
            event.stopPropagation();
            showArticleVersion(index, false);
          }}
          onKeyDown={event => {
            if (event.key !== 'Enter' && event.key !== ' ') return;
            event.preventDefault();
            event.stopPropagation();
            showArticleVersion(index, false);
          }}
        />
      ))}
    </span>
  ) : null;

  const cardMeta = (
    <footer className="article-card-meta-stack">
      <div className="article-card-meta-primary">
        {author}
        <div className="article-card-stat-line"><span className="article-card-engagement"><span>{shownArticle.viewCount || 0} 阅读</span><span>{shownArticle.likeCount || 0} 赞</span><span>{shownArticle.commentCount || 0} 评</span></span><time>{shownTimeLabel}</time></div>
      </div>
    </footer>
  );

  const previewSlides = versionPreviewArticle ? mediaSlides(versionPreviewArticle) : [];
  const previewExcerpt = previewText(previewSlides[0]?.excerpt || versionPreviewArticle?.summary || versionPreviewArticle?.content || '', versionPreviewArticle?.title || '');
  const versionUnderlay = versionPreviewArticle ? <div className={`article-version-underlay article-card-body is-${versionPreviewDirection}`} aria-hidden="true">
    <div className="article-card-title-row"><strong>{versionPreviewArticle.title}</strong>{Boolean(versionPreviewArticle.historyShowcase || Number(versionPreviewArticle.versionId) < 0) && <em className="history-showcase-badge">版本合集</em>}</div>
    {previewExcerpt && <p className="article-card-excerpt">{previewExcerpt}</p>}
    <div className="article-card-tags">{displayTags.map((tag: string) => <span key={tag}>{tag}</span>)}</div>
    {layout === 'list' && <footer className="article-card-meta-stack"><div className="article-card-meta-primary"><span className="article-card-author"><span className="article-author-avatar">{authorAvatar ? <img src={authorAvatar} alt="" /> : authorName[0]}</span><span>{authorName}</span></span><div className="article-card-stat-line"><span className="article-card-engagement"><span>{versionPreviewArticle.viewCount || 0} 阅读</span><span>{versionPreviewArticle.likeCount || 0} 赞</span><span>{versionPreviewArticle.commentCount || 0} 评</span></span><time>{previewTimeLabel}</time></div></div></footer>}
  </div> : null;

  if (layout === 'list') {
    return <article data-tutorial="article-card" className={`article-entry article-card-shell article-card-list${isHistoryShowcase ? ' is-history-showcase' : ''}`} role="link" tabIndex={0} onClick={openCard} onKeyDown={openCardByKeyboard} onPointerDown={contentPointerDown} onPointerMove={contentPointerMove} onPointerUp={contentPointerUp} onPointerCancel={contentPointerCancel} onDragStart={event => event.preventDefault()}>
      {media}
      <div className="article-card-version-viewport">{versionUnderlay}<div ref={versionBodyRef} className={`article-card-body${showPrimaryHeading ? '' : ' is-without-title'}${versionMotion ? ` version-pop-${versionMotion}` : ''}`} onClickCapture={blockClickAfterSwipe}>
        {showPrimaryHeading && <div className={`article-card-title-row excerpt-${excerptPhase}`}><Link href={articleHref} draggable={false} onDragStart={event => event.preventDefault()} onClick={openArticle}>{highlightedText(shownArticle.title, highlight)}</Link>{isHistoryShowcase && <em className="history-showcase-badge">版本合集</em>}{article.globalPinned && <em className="feed-pin-badge">全站置顶</em>}{article.following && !article.read && <em className="feed-new-badge">关注新作</em>}{isTitleOnly && <em>仅标题</em>}</div>}
        {isTitleOnly ? <p className="restricted-excerpt">内容已隐藏，申请访问可查看</p> : <p className={`article-card-excerpt excerpt-${excerptPhase}`}>{displayedExcerpt}</p>}
        <div className="article-card-tags">{displayTags.map((tag: string) => <span key={tag}>{tag}</span>)}</div>
        {!showPrimaryHeading && <span className="article-title-reserver" aria-hidden="true" />}
        {cardMeta}
      </div></div>
      {floatingHistoryPicker}
    </article>;
  }

  return <article data-tutorial="article-card" className={`article-entry article-card-shell article-card-grid${isHistoryShowcase ? ' is-history-showcase' : ''}`} role="link" tabIndex={0} onClick={openCard} onKeyDown={openCardByKeyboard} onPointerDown={contentPointerDown} onPointerMove={contentPointerMove} onPointerUp={contentPointerUp} onPointerCancel={contentPointerCancel} onDragStart={event => event.preventDefault()}>
    {media}
    <div className="article-card-version-viewport">{versionUnderlay}<div ref={versionBodyRef} className={`article-card-body${showPrimaryHeading ? '' : ' is-without-title'}${versionMotion ? ` version-pop-${versionMotion}` : ''}`} onClickCapture={blockClickAfterSwipe}>
      {showPrimaryHeading && <div className={`article-card-title-row excerpt-${excerptPhase}`}><Link href={articleHref} draggable={false} onDragStart={event => event.preventDefault()} onClick={openArticle}>{highlightedText(shownArticle.title, highlight)}</Link>{isHistoryShowcase && <em className="history-showcase-badge">版本合集</em>}{article.globalPinned && <em className="feed-pin-badge">全站置顶</em>}{article.following && !article.read && <em className="feed-new-badge">关注新作</em>}{isTitleOnly && <em>仅标题</em>}</div>}
      {isTitleOnly ? <p className="restricted-excerpt">内容已隐藏，申请访问可查看</p> : <p className={`article-card-excerpt excerpt-${excerptPhase}`}>{displayedExcerpt}</p>}
      <div className="article-card-tags">{displayTags.map((tag: string) => <span key={tag}>{tag}</span>)}</div>
      {!showPrimaryHeading && <span className="article-title-reserver" aria-hidden="true" />}
    </div></div>
    {cardMeta}{floatingHistoryPicker}
  </article>;
}
