'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Grid2X2, List, Search, SlidersHorizontal, Tags, X } from 'lucide-react';
import ArticleCard from '@/components/ArticleCard';
import CustomSelect from '@/components/CustomSelect';
import DragSegmented from '@/components/DragSegmented';
import TimeRangePicker from '@/components/TimeRangePicker';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth';
import { useUIStore } from '@/stores/ui';

type TabKey = 'create' | 'recommend' | 'random';
const tabs: { key: TabKey; label: string }[] = [
  { key: 'create', label: '创作' },
  { key: 'recommend', label: '推荐' },
  { key: 'random', label: '真随机' },
];

export default function HomePage() {
  const router = useRouter();
  const { layout, setLayout, activeTab, setActiveTab, showPublicOnly, setShowPublicOnly } = useUIStore();
  const { isLoggedIn, user } = useAuthStore();
  const [articles, setArticles] = useState<any[]>([]);
  const [followingArticles, setFollowingArticles] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [sort, setSort] = useState('time');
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
  const [showTags, setShowTags] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [searchType, setSearchType] = useState<'title' | 'author'>('title');
  const [customTimeOpen, setCustomTimeOpen] = useState(false);
  const [customTimeTarget, setCustomTimeTarget] = useState<'recommend' | 'random'>('random');
  const [customDateFrom, setCustomDateFrom] = useState('');
  const [customDateTo, setCustomDateTo] = useState('');
  const [layoutFallbackMotion, setLayoutFallbackMotion] = useState(false);
  const layoutMotionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressTriggeredRef = useRef(false);

  useEffect(() => { api.getTags().then(setTags).catch(() => setTags([])); }, []);
  useEffect(() => {
    if (!isLoggedIn) return setFollowingArticles([]);
    api.getFollowingArticles().then(setFollowingArticles).catch(() => setFollowingArticles([]));
  }, [isLoggedIn]);

  const loadArticles = useCallback(async () => {
    if (activeTab === 'create') return;
    setLoading(true);
    try {
      const days = activeTab === 'random' ? randomDays : recommendDays;
      const range = activeTab === 'random' ? randomCustomRange : recommendCustomRange;
      if (articleScope === 'mine') {
        if (!user?.id) { setArticles([]); return; }
        const data = await api.getUserArticles(user.id, 1, 100);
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
        if (activeTab === 'recommend' && sort === 'likes') records.sort((a: any, b: any) => (b.likeCount || 0) - (a.likeCount || 0));
        if (activeTab === 'recommend' && sort === 'comments') records.sort((a: any, b: any) => (b.commentCount || 0) - (a.commentCount || 0));
        setArticles(records);
        return;
      }
      if (keyword.trim()) {
        const data = await api.searchArticles(1, 50, keyword.trim(), searchType, selectedTags, days, range.from || undefined, range.to || undefined);
        const records = data.records || [];
        if (activeTab === 'random') records.sort(() => Math.random() - 0.5);
        if (activeTab === 'recommend' && sort === 'likes') records.sort((a: any, b: any) => (b.likeCount || 0) - (a.likeCount || 0));
        if (activeTab === 'recommend' && sort === 'comments') records.sort((a: any, b: any) => (b.commentCount || 0) - (a.commentCount || 0));
        setArticles(records);
      } else if (activeTab === 'random') {
        setArticles(range.from && range.to ? await api.getRandomArticlesByDate(range.from, range.to, 30, selectedTags) : await api.getRandomArticles(30, randomDays, selectedTags));
      } else {
        const data = await api.getArticles(1, 50, sort === 'time' ? undefined : sort, recommendDays, selectedTags, range.from || undefined, range.to || undefined);
        setArticles(data.records || []);
      }
    } catch {
      setArticles([]);
    } finally {
      setLoading(false);
    }
  }, [activeTab, articleScope, keyword, randomDays, randomCustomRange, recommendDays, recommendCustomRange, searchType, selectedTags, sort, tags, user]);

  useEffect(() => { loadArticles(); }, [loadArticles]);

  function setTab(tab: TabKey) {
    setActiveTab(tab);
    if (tab === 'create') {
      setShowSearch(false);
      setShowTags(false);
    }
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
    return [...followed.filter(a => !a.read), ...followed.filter(a => a.read), ...base.filter(a => !ids.has(a.id))];
  }, [activeTab, articleScope, articles, followingArticles, keyword, recommendCustomRange, recommendDays, selectedTags, showPublicOnly, tags]);

  function changeArticleScope(value: 'all' | 'public' | 'mine') {
    if (value === 'mine' && !isLoggedIn) { router.push('/login'); return; }
    setArticleScope(value);
    setShowPublicOnly(value === 'public');
  }

  const filteredTags = useMemo(() => {
    const query = tagKeyword.trim().toLocaleLowerCase();
    return tags
      .filter(tag => !query || String(tag.name).toLocaleLowerCase().includes(query))
      .sort((a, b) => Number(selectedTags.includes(b.id)) - Number(selectedTags.includes(a.id)));
  }, [selectedTags, tagKeyword, tags]);

  function toggleTag(id: number) {
    setSelectedTags(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id]);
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
      alert(error.message || '添加标签失败，请稍后重试');
    } finally { setCreatingTag(false); }
  }

  async function deleteCustomTag(tag: any) {
    cancelTagLongPress();
    try {
      await api.deleteTag(tag.id);
      setTags(current => current.filter(item => item.id !== tag.id));
      setSelectedTags(current => current.filter(id => id !== tag.id));
    } catch (error: any) {
      alert(error.message || '删除标签失败');
    }
  }

  function startTagLongPress(tag: any) {
    longPressTriggeredRef.current = false;
    if (!tag.ownedByMe) return;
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
    setFollowingArticles(current => current.map(a => a.id === id ? { ...a, read: true } : a));
  }

  function changeLayout(nextLayout: 'grid' | 'list') {
    if (nextLayout === layout) return;
    if (window.matchMedia('(max-width: 640px), (prefers-reduced-motion: reduce)').matches) {
      setLayoutFallbackMotion(false);
      setLayout(nextLayout);
      return;
    }
    setLayout(nextLayout);
    setLayoutFallbackMotion(false);
    requestAnimationFrame(() => setLayoutFallbackMotion(true));
    if (layoutMotionTimerRef.current) clearTimeout(layoutMotionTimerRef.current);
    layoutMotionTimerRef.current = setTimeout(() => setLayoutFallbackMotion(false), 220);
  }

  return (
    <div className="discover-page">
      <div className="discover-toolbar">
        <DragSegmented className="home-tabs" options={tabs.map(tab => ({ value: tab.key, label: tab.label }))} value={activeTab as TabKey} onChange={setTab} ariaLabel="内容栏目" />
        <DragSegmented className="view-tabs" options={[{ value: 'grid', label: <Grid2X2 size={17} />, ariaLabel: '网格布局' }, { value: 'list', label: <List size={18} />, ariaLabel: '列表布局' }]} value={layout} onChange={changeLayout} ariaLabel="文章布局" />
      </div>

      {activeTab === 'create' ? (
        <section className="create-panel page-swap" key="create">
          <h2>开始创作</h2>
          <p>写下你的想法，AI 辅助你完成精彩内容</p>
          <Link href="/editor/new" className="primary-action">新建文章</Link>
        </section>
      ) : (
        <div className="page-swap" key={activeTab}>
          <section className="filter-panel">
            <div className={`filter-main-row ${activeTab === 'random' ? 'random-filter-row' : 'recommend-filter-row'}`}>
              <DragSegmented className="compact-tabs scope-tabs" options={[{ value: 'all', label: '全部' }, { value: 'public', label: '仅公开' }, { value: 'mine', label: '我的' }]} value={articleScope} onChange={changeArticleScope} ariaLabel="可见范围" />

              {activeTab === 'recommend' ? (
                <><CustomSelect value={sort} onChange={setSort} ariaLabel="推荐排序" options={[{ value: 'time', label: '最新发布' }, { value: 'likes', label: '最多点赞' }, { value: 'comments', label: '最多评论' }]} />
                  <CustomSelect value={recommendCustomRange.from ? 'custom' : recommendDays || 0} onChange={value => { if (value === 'custom') openCustomTime('recommend'); else { setRecommendCustomRange({ from: '', to: '' }); setRecommendDays(Number(value) || undefined); } }} ariaLabel="推荐时间范围" options={[{ value: '0', label: '所有时间' }, { value: '1', label: '今天' }, { value: '3', label: '近三天' }, { value: '7', label: '近一周' }, { value: '30', label: '近一月' }, { value: 'custom', label: '自定义时间' }]} /></>
              ) : (
                <CustomSelect value={randomCustomRange.from ? 'custom' : randomDays || 0} onChange={value => { if (value === 'custom') openCustomTime('random'); else { setRandomCustomRange({ from: '', to: '' }); setRandomDays(Number(value) || undefined); } }} ariaLabel="随机时间范围" options={[{ value: '0', label: '所有时间' }, { value: '1', label: '今天' }, { value: '3', label: '近三天' }, { value: '7', label: '近一周' }, { value: '30', label: '近一月' }, { value: 'custom', label: '自定义时间' }]} />
              )}

              <button className={`filter-button ${showTags || selectedTags.length ? 'active' : ''}`} onClick={() => setShowTags(value => !value)}><Tags size={15} /> 标签{selectedTags.length ? ` ${selectedTags.length}` : ''}</button>
              <button className={`filter-button search-toggle ${showSearch || keyword ? 'active' : ''}`} onClick={() => setShowSearch(value => !value)}><Search size={15} /> 搜索</button>
              <span className="result-count">{loading ? '正在更新' : `${visibleArticles.length} 篇`}</span>
            </div>

            {showTags && (
              <div className="tag-filter animate-slide-down">
                <div className="tag-filter-title"><span><SlidersHorizontal size={14} /> 选择标签（多选时需同时包含）</span>{selectedTags.length > 0 && <button onClick={() => setSelectedTags([])}>清空</button>}</div>
                <div className="tag-search-box"><Search size={15} /><input value={tagKeyword} onChange={e => setTagKeyword(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); const exact = tags.find(tag => String(tag.name).toLocaleLowerCase() === tagKeyword.trim().toLocaleLowerCase()); if (exact && !selectedTags.includes(exact.id)) toggleTag(exact.id); } }} placeholder="搜索系统标签或用户自定义标签" />{tagKeyword && <button onClick={() => setTagKeyword('')} aria-label="清空标签搜索"><X size={14} /></button>}</div>
                <div className="tag-cloud">{filteredTags.length > 0 ? filteredTags.map(tag => <button key={tag.id} className={`${selectedTags.includes(tag.id) ? 'selected' : ''} ${tag.ownedByMe ? 'custom-tag' : ''}`} onPointerDown={() => startTagLongPress(tag)} onPointerUp={cancelTagLongPress} onPointerCancel={cancelTagLongPress} onPointerLeave={cancelTagLongPress} onContextMenu={e => { if (tag.ownedByMe) { e.preventDefault(); deleteCustomTag(tag); } }} onClick={() => { if (!longPressTriggeredRef.current) toggleTag(tag.id); longPressTriggeredRef.current = false; }} title={tag.ownedByMe ? '长按直接删除' : undefined}>#{tag.name}{tag.ownedByMe && <span className="custom-tag-delete" role="button" aria-label={`删除标签${tag.name}`} onPointerDown={e => { e.stopPropagation(); cancelTagLongPress(); }} onPointerUp={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); deleteCustomTag(tag); }}><X size={11} /></span>}</button>) : <span className="tag-no-result">没有找到这个标签</span>}
                  {!tagKeyword.trim() && (addingTag ? <span className="add-tag-editor"><input value={customTagName} onChange={e => setCustomTagName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') createCustomTag(); if (e.key === 'Escape') { setAddingTag(false); setCustomTagName(''); } }} placeholder="输入标签" maxLength={50} autoFocus /><button onClick={createCustomTag} disabled={!customTagName.trim() || creatingTag}>{creatingTag ? '…' : '确定'}</button><button onClick={() => { setAddingTag(false); setCustomTagName(''); }} aria-label="取消添加"><X size={12} /></button></span> : <button className="add-tag-button" onClick={() => { if (!isLoggedIn) router.push('/login'); else setAddingTag(true); }}>＋ 添加标签</button>)}</div>
              </div>
            )}

            {showSearch && (
              <div className="search-filter animate-slide-down">
                <DragSegmented className="compact-tabs" options={[{ value: 'title', label: '标题' }, { value: 'author', label: '作者' }]} value={searchType} onChange={setSearchType} ariaLabel="搜索类型" />
                <div className="search-input-wrap"><Search size={16} /><input value={keyword} onChange={e => setKeyword(e.target.value)} placeholder={`在已选标签中搜索${searchType === 'title' ? '标题' : '作者'}…`} autoFocus />{keyword && <button onClick={() => setKeyword('')} aria-label="清空搜索"><X size={15} /></button>}</div>
              </div>
            )}
          </section>

          {loading ? <div className="loading-state"><span /></div> : visibleArticles.length === 0 ? (
            <div className="empty-state"><Tags size={28} /><h3>没有找到符合条件的文章</h3><p>可以减少标签或清空搜索词后再试。</p></div>
          ) : (
            <div className={`${layout === 'grid' ? 'article-grid' : 'article-list'}${layoutFallbackMotion ? ' article-layout-fallback' : ''}`}>
              {visibleArticles.map(article => <Link key={article.id} href={`/article/${article.id}`} onClick={() => markRead(article.id)} className="article-entry"><ArticleCard article={article} layout={layout} /></Link>)}
            </div>
          )}
        </div>
      )}

      {customTimeOpen && <TimeRangePicker title={`${customTimeTarget === 'recommend' ? '推荐页' : '真随机'}·自定义时间`} from={customDateFrom} to={customDateTo} onClose={() => setCustomTimeOpen(false)} onApply={applyCustomTime} />}
    </div>
  );
}
