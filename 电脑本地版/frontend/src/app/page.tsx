'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Columns2, Grid2X2, List, Search, SlidersHorizontal, Tags, X } from 'lucide-react';
import ArticleCard from '@/components/ArticleCard';
import CustomSelect from '@/components/CustomSelect';
import DragSegmented from '@/components/DragSegmented';
import TimeRangePicker from '@/components/TimeRangePicker';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth';
import { useUIStore } from '@/stores/ui';
import useContentTransition from '@/hooks/useContentTransition';

type TabKey = 'create' | 'recommend' | 'random';
const HOME_CACHE_KEY = 'starwrite:home-state:v2';
const tabs: { key: TabKey; label: string }[] = [
  { key: 'create', label: '创作' },
  { key: 'recommend', label: '推荐' },
  { key: 'random', label: '随机' },
];

function comprehensiveScore(article: any) {
  const ageHours = Math.max(0, (Date.now() - new Date(article.createdAt).getTime()) / 3600000);
  return (article.globalPinned ? 10000 : 0) + Math.log10(Number(article.viewCount || 0) + 1) * .25
    + Math.log10(Number(article.likeCount || 0) * 4 + 1) * .35
    + Math.log10(Number(article.commentCount || 0) * 6 + 1) * .30
    + Math.exp(-ageHours / 168) * .10;
}

export default function HomePage() {
  // 浏览器缓存只在挂载后读取，保证服务端首屏与客户端首次渲染完全一致。
  const restoredCacheRef = useRef<any>(false);
  const randomSeedRef = useRef(0);
  const router = useRouter();
  const { layout, setLayout, activeTab, setActiveTab, showPublicOnly, setShowPublicOnly } = useUIStore();
  const { isLoggedIn, user } = useAuthStore();
  const { className: contentTransitionClass, transition: transitionContent } = useContentTransition();
  const [articles, setArticles] = useState<any[]>([]);
  const [followingArticles, setFollowingArticles] = useState<any[]>([]);
  const [cacheReady, setCacheReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [feedError, setFeedError] = useState('');
  const [auxiliaryNotice, setAuxiliaryNotice] = useState('');
  const [feedPage, setFeedPage] = useState(1);
  const [feedTotal, setFeedTotal] = useState(0);
  const [sort, setSort] = useState('default');
  const [articleScope, setArticleScope] = useState<'all' | 'public' | 'mine'>(showPublicOnly ? 'public' : 'all');
  const [recommendDays, setRecommendDays] = useState<number | undefined>();
  const [randomDays, setRandomDays] = useState<number | undefined>();
  const [recommendCustomRange, setRecommendCustomRange] = useState({ from: '', to: '' });
  const [randomCustomRange, setRandomCustomRange] = useState({ from: '', to: '' });
  const [tags, setTags] = useState<any[]>([]);
  const [selectedTags, setSelectedTags] = useState<number[]>([]);
  const [tagKeyword, setTagKeyword] = useState('');
  const [addingTag, setAddingTag] = useState(false);
  const [customTagName, setCustomTagName] = useState('');
  const [creatingTag, setCreatingTag] = useState(false);
  const [pendingDeleteTag, setPendingDeleteTag] = useState<any | null>(null);
  const [deletingTag, setDeletingTag] = useState(false);
  const [tagDeleteError, setTagDeleteError] = useState('');
  const [showTags, setShowTags] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [searchType, setSearchType] = useState<'title' | 'content' | 'author'>('title');
  const [customTimeOpen, setCustomTimeOpen] = useState(false);
  const [customTimeTarget, setCustomTimeTarget] = useState<'recommend' | 'random'>('random');
  const [customDateFrom, setCustomDateFrom] = useState('');
  const [customDateTo, setCustomDateTo] = useState('');
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressTriggeredRef = useRef(false);
  const hasLoadedArticlesRef = useRef(false);
  const skipInitialLoadRef = useRef(false);
  const articleRequestRef = useRef(0);

  useEffect(() => {
    let cached:any = null;
    try { cached = JSON.parse(sessionStorage.getItem(HOME_CACHE_KEY) || 'null'); } catch { cached = null; }
    randomSeedRef.current = Number(cached?.randomSeed || 0) || Math.floor(Math.random() * 2_147_483_647) + 1;
    if (cached?.articles?.length) {
      restoredCacheRef.current = cached;
      setArticles(cached.articles);
      setFollowingArticles(cached.followingArticles || []);
      setFeedPage(Number(cached.feedPage || 1));
      setFeedTotal(Number(cached.feedTotal || cached.articles.length));
      const filters = cached.filters || {};
      setSort(filters.sort || 'default');
      setArticleScope(filters.articleScope || 'all');
      setRecommendDays(filters.recommendDays);
      setRandomDays(filters.randomDays);
      setRecommendCustomRange(filters.recommendCustomRange || { from:'', to:'' });
      setRandomCustomRange(filters.randomCustomRange || { from:'', to:'' });
      setSelectedTags(filters.selectedTags || []);
      setKeyword(filters.keyword || '');
      setSearchType(filters.searchType || 'title');
      hasLoadedArticlesRef.current = true;
      skipInitialLoadRef.current = true;
    }
    setCacheReady(true);
  }, []);

  const querySignature = JSON.stringify({ activeTab, articleScope, keyword, randomDays, randomCustomRange, recommendDays, recommendCustomRange, searchType, selectedTags, sort, userId: user?.id || null });

  useEffect(() => {
    api.getTags().then(setTags)
      .catch(() => setAuxiliaryNotice('标签目录暂时无法加载，文章列表仍可继续浏览'));
  }, []);
  useEffect(() => {
    if (!cacheReady) return;
    if (!isLoggedIn) return setFollowingArticles([]);
    api.getFollowingArticles(1, 20).then(result => setFollowingArticles(result.records || [])).catch((error:any) => setFeedError(error.message || '关注内容加载失败'));
  }, [cacheReady, isLoggedIn]);

  const loadArticles = useCallback(async (page = 1, append = false) => {
    if (activeTab === 'create') return;
    // 筛选条件快速切换时旧请求可能后返回；requestId 只允许最后一次请求提交结果。
    const requestId = ++articleRequestRef.current;
    const commitArticles = (records: any[], total = records.length) => {
      if (articleRequestRef.current === requestId) {
        setArticles(current => append ? [...current, ...records.filter(item => !current.some(existing => existing.id === item.id))] : records);
        setFeedPage(page);
        setFeedTotal(total);
      }
    };
    if (append) setLoadingMore(true); else setLoading(true);
    setFeedError('');
    if (keyword.trim() && !append) setArticles([]);
    try {
      const days = activeTab === 'random' ? randomDays : recommendDays;
      const range = activeTab === 'random' ? randomCustomRange : recommendCustomRange;
      if (articleScope === 'mine') {
        if (!user?.id) { commitArticles([]); return; }
        const data = await api.getUserArticles(user.id, page, 20);
        let records = data.records || [];
        const query = keyword.trim().toLocaleLowerCase();
        const selectedNames = selectedTags.map(id => tags.find(tag => tag.id === id)?.name).filter(Boolean);
        const threshold = days ? Date.now() - days * 86400000 : 0;
        records = records.filter((article: any) => {
          const target = searchType === 'author' ? (article.authorName || user.nickname || user.username || '') : article.title;
          if (query && !String(target || '').toLocaleLowerCase().includes(query)) return false;
          if (selectedNames.length && !selectedNames.every(name => (article.tags || []).includes(name))) return false;
          const created = new Date(article.createdAt).getTime();
          if (threshold && created < threshold) return false;
          if (range.from && created < new Date(range.from).getTime()) return false;
          if (range.to && created > new Date(range.to).getTime()) return false;
          return true;
        });
        if (activeTab === 'random') records.sort(() => Math.random() - .5);
        if (activeTab === 'recommend' && sort === 'default') records.sort((a: any, b: any) => comprehensiveScore(b) - comprehensiveScore(a));
        if (activeTab === 'recommend' && sort === 'likes') records.sort((a: any, b: any) => (b.likeCount || 0) - (a.likeCount || 0));
        if (activeTab === 'recommend' && sort === 'comments') records.sort((a: any, b: any) => (b.commentCount || 0) - (a.commentCount || 0));
        commitArticles(records, Number(data.total || records.length));
        return;
      }
      if (keyword.trim()) {
        const data = await api.searchArticles(page, 20, keyword.trim(), searchType, selectedTags, days, range.from || undefined, range.to || undefined);
        const records = data.records || [];
        if (activeTab === 'random') records.sort(() => Math.random() - 0.5);
        if (activeTab === 'recommend' && sort === 'default') records.sort((a: any, b: any) => comprehensiveScore(b) - comprehensiveScore(a));
        if (activeTab === 'recommend' && sort === 'likes') records.sort((a: any, b: any) => (b.likeCount || 0) - (a.likeCount || 0));
        if (activeTab === 'recommend' && sort === 'comments') records.sort((a: any, b: any) => (b.commentCount || 0) - (a.commentCount || 0));
        commitArticles(records, Number(data.total || records.length));
      } else if (activeTab === 'random') {
        const data = await api.getRandomArticlePage(page, 20, randomSeedRef.current, randomDays, selectedTags, range.from || undefined, range.to || undefined);
        commitArticles(data.records || [], Number(data.total || 0));
      } else {
        const data = await api.getArticles(page, 20, sort, recommendDays, selectedTags, range.from || undefined, range.to || undefined);
        commitArticles(data.records || [], Number(data.total || 0));
      }
    } catch (error:any) {
      if (!append) setArticles(current => current.length ? current : []);
      setFeedError(error.message || '内容加载失败，请检查网络后重试。');
    } finally {
      if (articleRequestRef.current === requestId) {
        hasLoadedArticlesRef.current = true;
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, [activeTab, articleScope, keyword, randomDays, randomCustomRange, recommendDays, recommendCustomRange, searchType, selectedTags, sort, tags, user]);

  useEffect(() => {
    if (!cacheReady) return;
    if (restoredCacheRef.current?.querySignature === querySignature) return;
    restoredCacheRef.current = false;
    if (skipInitialLoadRef.current) skipInitialLoadRef.current = false;
    loadArticles(1, false);
  }, [cacheReady, loadArticles, querySignature]);

  function setTab(tab: TabKey) {
    if (tab === activeTab) return;
    transitionContent(() => {
      setActiveTab(tab);
      if (tab === 'create') {
        setShowSearch(false);
        setShowTags(false);
      }
    });
  }

  const visibleArticles = useMemo(() => {
    const base = articleScope === 'public' ? articles.filter(a => a.visibility === 'public') : articles;
    if (articleScope === 'mine' || activeTab !== 'recommend' || keyword.trim()) return base;
    const selectedNames = selectedTags.map(id => tags.find(tag => tag.id === id)?.name).filter(Boolean);
    const threshold = recommendDays ? Date.now() - recommendDays * 86400000 : 0;
    const followed = (showPublicOnly ? followingArticles.filter(a => a.visibility === 'public') : followingArticles).filter(article => {
      if (selectedNames.length && !selectedNames.every(name => (article.tags || []).includes(name))) return false;
      const created = new Date(article.createdAt).getTime();
      if (threshold && created < threshold) return false;
      if (recommendCustomRange.from && created < new Date(recommendCustomRange.from).getTime()) return false;
      if (recommendCustomRange.to && created > new Date(recommendCustomRange.to).getTime()) return false;
      return true;
    });
    const ids = new Set(followed.map(a => a.id));
    const combined = [...followed.filter(a => !a.read), ...followed.filter(a => a.read), ...base.filter(a => !ids.has(a.id))];
    return sort === 'default' ? [...combined].sort((a, b) => {
      if (Boolean(a.globalPinned) !== Boolean(b.globalPinned)) return a.globalPinned ? -1 : 1;
      const aNew = Boolean(a.following && !a.read), bNew = Boolean(b.following && !b.read);
      if (aNew !== bNew) return aNew ? -1 : 1;
      return comprehensiveScore(b) - comprehensiveScore(a);
    }) : combined;
  }, [activeTab, articleScope, articles, followingArticles, keyword, recommendCustomRange, recommendDays, selectedTags, showPublicOnly, sort, tags]);

  useEffect(() => {
    if (loading || visibleArticles.length === 0) return;
    const saved = sessionStorage.getItem('starwrite:home-scroll');
    if (!saved) return;
    const target = Number(saved);
    const restore = () => window.scrollTo({ top: target, behavior: 'auto' });
    // 两帧后恢复滚动位置，确保 React 已提交卡片；图片解码后再补偿数次高度变化。
    requestAnimationFrame(() => requestAnimationFrame(restore));
    // 图片解码会继续改变双列卡片高度，短时间内重复恢复可避免停在较早的最大滚动位置。
    const timers = [120, 360, 800].map(delay => window.setTimeout(restore, delay));
    const clear = window.setTimeout(() => sessionStorage.removeItem('starwrite:home-scroll'), 900);
    return () => { timers.forEach(window.clearTimeout); window.clearTimeout(clear); };
  }, [loading, visibleArticles.length]);

  function changeArticleScope(value: 'all' | 'public' | 'mine') {
    if (value === 'mine' && !isLoggedIn) { router.push('/login'); return; }
    if (value === articleScope) return;
    transitionContent(() => {
      setArticleScope(value);
      setShowPublicOnly(value === 'public');
    });
  }

  const filteredTags = useMemo(() => {
    const query = tagKeyword.trim().toLocaleLowerCase();
    return tags
      .filter(tag => !query || String(tag.name).toLocaleLowerCase().includes(query))
      .sort((a, b) => Number(selectedTags.includes(b.id)) - Number(selectedTags.includes(a.id)));
  }, [selectedTags, tagKeyword, tags]);

  function toggleTag(id: number) {
    transitionContent(() => setSelectedTags(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id]));
  }

  async function createCustomTag() {
    const name = customTagName.trim();
    if (!name || creatingTag) return;
    setCreatingTag(true);
    try {
      const created = await api.createTag(name);
      setTags(current => current.some(tag => tag.id === created.id) ? current.map(tag => tag.id === created.id ? created : tag) : [...current, created]);
      setCustomTagName('');
      setAddingTag(false);
    } catch (error: any) {
      setFeedError(error.message || '添加标签失败，请稍后重试');
    } finally { setCreatingTag(false); }
  }

  function deleteCustomTag(tag: any) {
    cancelTagLongPress();
    if (!isLoggedIn || !tag) return;
    setTagDeleteError('');
    setPendingDeleteTag(tag);
  }

  async function confirmDeleteCustomTag() {
    if (!pendingDeleteTag || deletingTag) return;
    setDeletingTag(true);
    setTagDeleteError('');
    try {
      await api.deleteTag(pendingDeleteTag.id);
      setTags(current => current.filter(item => item.id !== pendingDeleteTag.id));
      setSelectedTags(current => current.filter(id => id !== pendingDeleteTag.id));
      setPendingDeleteTag(null);
    } catch (error: any) {
      setTagDeleteError(error.message || '删除标签失败，请稍后重试');
    } finally { setDeletingTag(false); }
  }

  function startTagLongPress(tag: any) {
    longPressTriggeredRef.current = false;
    if (!isLoggedIn || !tag) return;
    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = setTimeout(() => {
      longPressTriggeredRef.current = true;
      deleteCustomTag(tag);
    }, 650);
  }

  function cancelTagLongPress() {
    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = null;
  }

  function applyCustomTime(from = customDateFrom, to = customDateTo) {
    if (!from || !to) return;
    if (customTimeTarget === 'recommend') {
      setRecommendDays(undefined);
      setRecommendCustomRange({ from, to });
    } else {
      setRandomDays(undefined);
      setRandomCustomRange({ from, to });
    }
    setCustomDateFrom(from);
    setCustomDateTo(to);
    setCustomTimeOpen(false);
  }

  function openCustomTime(target: 'recommend' | 'random') {
    const range = target === 'recommend' ? recommendCustomRange : randomCustomRange;
    setCustomTimeTarget(target);
    setCustomDateFrom(range.from);
    setCustomDateTo(range.to);
    setCustomTimeOpen(true);
  }

  function markRead(id: number) {
    api.markArticleAsRead(id).catch(() => {});
    setArticles(current => current.map(a => a.id === id && a.pinType === 'once' ? { ...a, globalPinned: false } : a));
    setFollowingArticles(current => current.map(a => a.id === id ? { ...a, read: true } : a));
  }

  function preserveHomeState(openedId?: number) {
    try {
      sessionStorage.setItem('starwrite:home-scroll', String(window.scrollY));
      // Keep only the latest visible window. Long infinite-scroll sessions must
      // not fill the browser's sessionStorage with entire article bodies.
      sessionStorage.setItem(HOME_CACHE_KEY, JSON.stringify({
        articles: articles.slice(-20).map(item => item.id === openedId && item.pinType === 'once' ? { ...item, globalPinned: false } : item),
        followingArticles: followingArticles.slice(-20).map(item => item.id === openedId ? { ...item, read: true, ...(item.pinType === 'once' ? { globalPinned: false } : {}) } : item),
        feedPage,
        feedTotal,
        randomSeed: randomSeedRef.current,
        querySignature,
        filters: { sort, articleScope, recommendDays, randomDays, recommendCustomRange, randomCustomRange, selectedTags, keyword, searchType },
        savedAt: Date.now(),
      }));
    } catch {
      // Quota or privacy-mode failures should never block article navigation.
      try { sessionStorage.removeItem(HOME_CACHE_KEY); } catch {}
    }
  }

  function changeLayout(nextLayout: 'grid' | 'list' | 'double') {
    if (nextLayout === layout) return;
    transitionContent(() => setLayout(nextLayout));
  }

  return (
    <div className="discover-page">
      <div className="discover-toolbar">
        <div data-tutorial="home-tabs"><DragSegmented className="home-tabs" options={tabs.map(tab => ({ value: tab.key, label: tab.label }))} value={activeTab as TabKey} onChange={setTab} ariaLabel="内容栏目" /></div>
        <div data-tutorial="home-layout"><DragSegmented className="view-tabs" options={[{ value: 'grid', label: <Grid2X2 size={17} />, ariaLabel: '网格布局' }, { value: 'list', label: <List size={18} />, ariaLabel: '列表布局' }, { value: 'double', label: <Columns2 size={18} />, ariaLabel: '双列布局' }]} value={layout} onChange={changeLayout} ariaLabel="文章布局" /></div>
      </div>

      <div>
      {activeTab === 'create' ? (
        <section className={`create-panel ${contentTransitionClass}`} key="create">
          <h2>开始创作</h2>
          <p>写下你的想法，AI 辅助你完成精彩内容</p>
          <Link href="/editor/new" data-tutorial="new-article" className="primary-action">新建文章</Link>
        </section>
      ) : (
        <div>
          <section className="filter-panel">
            <div className={`filter-main-row ${activeTab === 'random' ? 'random-filter-row' : 'recommend-filter-row'}`}>
              <DragSegmented className="compact-tabs scope-tabs" options={[{ value: 'all', label: '全部' }, { value: 'public', label: '仅公开' }, { value: 'mine', label: '我的' }]} value={articleScope} onChange={changeArticleScope} ariaLabel="可见范围" />

              {activeTab === 'recommend' ? (
                <><CustomSelect value={sort} onChange={value => transitionContent(() => setSort(value))} ariaLabel="推荐排序" options={[{ value: 'default', label: '默认排序' }, { value: 'time', label: '最新发布' }, { value: 'likes', label: '最多点赞' }, { value: 'comments', label: '最多评论' }]} />
                  <CustomSelect value={recommendCustomRange.from ? 'custom' : recommendDays || 0} onChange={value => { if (value === 'custom') openCustomTime('recommend'); else transitionContent(() => { setRecommendCustomRange({ from: '', to: '' }); setRecommendDays(Number(value) || undefined); }); }} ariaLabel="推荐时间范围" options={[{ value: '0', label: '所有时间' }, { value: '1', label: '今天' }, { value: '3', label: '近三天' }, { value: '7', label: '近一周' }, { value: '30', label: '近一月' }, { value: 'custom', label: '自定义时间' }]} /></>
              ) : (
                <CustomSelect value={randomCustomRange.from ? 'custom' : randomDays || 0} onChange={value => { if (value === 'custom') openCustomTime('random'); else transitionContent(() => { setRandomCustomRange({ from: '', to: '' }); setRandomDays(Number(value) || undefined); }); }} ariaLabel="随机时间范围" options={[{ value: '0', label: '所有时间' }, { value: '1', label: '今天' }, { value: '3', label: '近三天' }, { value: '7', label: '近一周' }, { value: '30', label: '近一月' }, { value: 'custom', label: '自定义时间' }]} />
              )}

              <button data-tutorial="home-tags" className={`filter-button ${showTags || selectedTags.length ? 'active' : ''}`} onClick={() => setShowTags(value => !value)}><Tags size={15} /> 标签{selectedTags.length ? ` ${selectedTags.length}` : ''}</button>
              <button className={`filter-button search-toggle ${showSearch || keyword ? 'active' : ''}`} onClick={() => setShowSearch(value => !value)}><Search size={15} /> 搜索</button>
              <span className="result-count">{loading ? '正在更新' : `${visibleArticles.length} 篇`}</span>
            </div>

            {showTags && (
              <div className="tag-filter animate-slide-down" data-tutorial="tag-panel">
                <div className="tag-filter-title"><span><SlidersHorizontal size={14} /> 选择标签（多选时需同时包含）</span>{selectedTags.length > 0 && <button onClick={() => setSelectedTags([])}>清空</button>}</div>
                <div className="tag-search-box"><Search size={15} /><input value={tagKeyword} onChange={e => setTagKeyword(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); const exact = tags.find(tag => String(tag.name).toLocaleLowerCase() === tagKeyword.trim().toLocaleLowerCase()); if (exact && !selectedTags.includes(exact.id)) toggleTag(exact.id); } }} placeholder="搜索系统标签或用户自定义标签" />{tagKeyword && <button onClick={() => setTagKeyword('')} aria-label="清空标签搜索"><X size={14} /></button>}</div>
                <div className="tag-cloud">{filteredTags.length > 0 ? filteredTags.map(tag => <span key={tag.id} className={`tag-choice ${selectedTags.includes(tag.id) ? 'selected' : ''} ${tag.ownedByMe ? 'custom-tag' : 'system-tag'} ${isLoggedIn ? 'removable-tag' : ''}`} onPointerDown={() => startTagLongPress(tag)} onPointerUp={cancelTagLongPress} onPointerCancel={cancelTagLongPress} onPointerLeave={cancelTagLongPress} onContextMenu={e => { if (isLoggedIn) { e.preventDefault(); deleteCustomTag(tag); } }}><button onClick={() => { if (!longPressTriggeredRef.current) toggleTag(tag.id); longPressTriggeredRef.current = false; }}>#{tag.name}</button>{isLoggedIn && <button className="custom-tag-delete" aria-label={`从我的标签中隐藏${tag.name}`} onClick={e => { e.stopPropagation(); deleteCustomTag(tag); }}><X size={11} /></button>}</span>) : <span className="tag-no-result">{tagKeyword.trim() ? '没有找到这个标签' : '当前无标签'}</span>}
                  {!tagKeyword.trim() && (addingTag ? <span className="add-tag-editor"><input value={customTagName} onChange={e => setCustomTagName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') createCustomTag(); if (e.key === 'Escape') { setAddingTag(false); setCustomTagName(''); } }} placeholder="输入标签" maxLength={50} autoFocus /><button onClick={createCustomTag} disabled={!customTagName.trim() || creatingTag}>{creatingTag ? '…' : '确定'}</button><button onClick={() => { setAddingTag(false); setCustomTagName(''); }} aria-label="取消添加"><X size={12} /></button></span> : <button className="add-tag-button" onClick={() => { if (!isLoggedIn) router.push('/login'); else setAddingTag(true); }}>＋ 添加标签</button>)}</div>
              </div>
            )}

            {showSearch && (
              <div className="search-filter animate-slide-down">
                <DragSegmented className="compact-tabs" options={[{ value: 'title', label: '标题' }, { value: 'content', label: '正文' }, { value: 'author', label: '作者' }]} value={searchType} onChange={setSearchType} ariaLabel="搜索类型" />
                <div className="search-input-wrap"><Search size={16} /><input value={keyword} onChange={e => setKeyword(e.target.value)} placeholder={`在已选标签中搜索${searchType === 'title' ? '标题' : searchType === 'content' ? '正文' : '作者'}…`} autoFocus />{keyword && <button onClick={() => setKeyword('')} aria-label="清空搜索"><X size={15} /></button>}</div>
              </div>
            )}
          </section>

          <div className={contentTransitionClass}>
            {auxiliaryNotice && <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-700" role="status">{auxiliaryNotice}</p>}
            {feedError && <div className="feed-error-state" role="alert"><span>{feedError}</span><button type="button" onClick={() => loadArticles(feedPage || 1, false)}>重新加载</button></div>}
            {loading ? <div className="loading-state"><span /></div> : feedError && visibleArticles.length === 0 ? null : visibleArticles.length === 0 ? (
              <div className="empty-state"><Tags size={28} /><h3>没有找到符合条件的文章</h3><p>可以减少标签或清空搜索词后再试。</p></div>
            ) : (
              <div className={layout === 'grid' ? 'article-grid' : layout === 'double' ? 'article-double' : 'article-list'}>
                {visibleArticles.map(article => <ArticleCard key={article.id} article={article} layout={layout} highlight={keyword} onOpen={() => { preserveHomeState(article.id); markRead(article.id); }} />)}
              </div>
            )}
            {!loading && articles.length < feedTotal && <button className="feed-load-more" disabled={loadingMore} onClick={() => loadArticles(feedPage + 1, true)}>{loadingMore ? '正在加载…' : `继续加载（已显示 ${articles.length} / ${feedTotal}）`}</button>}
          </div>
        </div>
      )}
      </div>

      {customTimeOpen && <TimeRangePicker title="自定义时间" from={customDateFrom} to={customDateTo} onClose={() => setCustomTimeOpen(false)} onApply={applyCustomTime} />}
      {pendingDeleteTag && (
        <div className="version-delete-backdrop" onPointerDown={() => { if (!deletingTag) setPendingDeleteTag(null); }}>
          <section className="compact-action-dialog tag-delete-dialog" role="dialog" aria-modal="true" aria-labelledby="tag-delete-title"
            onPointerDown={event => event.stopPropagation()}>
            <h3 id="tag-delete-title">{pendingDeleteTag.ownedByMe ? '移除自定义标签？' : '隐藏系统标签？'}</h3>
            <p>将从你的标签列表中移除 <strong>#{pendingDeleteTag.name}</strong>。这不会删除系统数据，也不会影响已发布文章上的标签；以后重新添加同名标签即可恢复。</p>
            {tagDeleteError && <p className="tag-delete-error">{tagDeleteError}</p>}
            <footer>
              <button type="button" disabled={deletingTag} onClick={() => setPendingDeleteTag(null)}>取消</button>
              <button type="button" className="danger" disabled={deletingTag} onClick={confirmDeleteCustomTag}>{deletingTag ? '处理中…' : pendingDeleteTag.ownedByMe ? '确认移除' : '确认隐藏'}</button>
            </footer>
          </section>
        </div>
      )}
    </div>
  );
}
