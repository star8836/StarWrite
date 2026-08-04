'use client';

import { Suspense, useEffect, useState, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/date';

type SearchType = 'title'|'content'|'author';
interface SearchHistoryItem { keyword: string; type: SearchType; savedAt: number; }
const SEARCH_HISTORY_KEY = 'starwrite:search-history';

function SearchPageContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const q = searchParams.get('q') || '';
  const routeType = (['title', 'content', 'author'].includes(searchParams.get('type') || '')
    ? searchParams.get('type')
    : 'title') as 'title'|'content'|'author';
  const [query, setQuery] = useState(q);
  const [results, setResults] = useState<any[]>([]);
  const [type, setType] = useState<SearchType>(routeType);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState('');
  const [failedRequest, setFailedRequest] = useState<{ keyword: string; page: number; append: boolean; type: SearchType } | null>(null);
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState<SearchHistoryItem[]>([]);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(SEARCH_HISTORY_KEY) || '[]');
      if (Array.isArray(saved)) setHistory(saved.slice(0, 10));
    } catch { setHistory([]); }
  }, []);

  const rememberSearch = useCallback((keyword: string, searchType: SearchType) => {
    setHistory(current => {
      const next = [{ keyword, type: searchType, savedAt: Date.now() }, ...current.filter(item => item.keyword !== keyword || item.type !== searchType)].slice(0, 10);
      try { localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(next)); } catch { /* storage unavailable */ }
      return next;
    });
  }, []);

  const doSearch = useCallback(async (keyword: string, nextPage = 1, append = false, searchType: SearchType = 'title') => {
    if (!keyword.trim()) return;
    setLoading(true); setError('');
    try {
      const data = await api.searchArticles(nextPage, 20, keyword.trim(), searchType);
      setResults(current => append ? [...current, ...(data.records || [])] : (data.records || []));
      setPage(nextPage); setTotal(Number(data.total || 0));
      setFailedRequest(null);
      if (nextPage === 1) rememberSearch(keyword.trim(), searchType);
    } catch (error:any) {
      setError(error.message || '搜索失败，请重试');
      setFailedRequest({ keyword, page: nextPage, append, type: searchType });
    } finally {
      setLoading(false);
    }
  }, [rememberSearch]);

  useEffect(() => {
    setQuery(q);
    setType(routeType);
    if (q) doSearch(q, 1, false, routeType);
  }, [q, routeType, doSearch]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const keyword = query.trim();
    const params = new URLSearchParams({ q: keyword, type });
    if (keyword === q && type === routeType) {
      doSearch(keyword, 1, false, type);
      return;
    }
    router.push('/search?' + params.toString());
  };

  const clearHistory = () => {
    setHistory([]);
    try { localStorage.removeItem(SEARCH_HISTORY_KEY); } catch { /* storage unavailable */ }
  };

  const openHistoryItem = (item: SearchHistoryItem) => {
    setQuery(item.keyword); setType(item.type);
    router.push('/search?' + new URLSearchParams({ q: item.keyword, type: item.type }).toString());
  };

  return (
    <div className="animate-fade-in">
      <form onSubmit={handleSearch} className="mb-6">
        <div className="search-type-tabs" role="tablist" aria-label="搜索范围">{(['title','content','author'] as const).map(value => <button type="button" role="tab" aria-selected={type === value} className={type === value ? 'active' : ''} key={value} onClick={() => setType(value)}>{value === 'title' ? '标题' : value === 'content' ? '正文' : '作者'}</button>)}</div>
        <div className="relative">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索文章..."
            className="w-full px-4 py-3 rounded-lg border border-claude-border bg-claude-card focus:outline-none focus:border-claude-accent transition-colors"
          />
          <button
            type="submit"
            className="absolute right-2 top-1/2 -translate-y-1/2 px-4 py-1.5 rounded-md bg-claude-text text-white text-sm hover:opacity-90 transition-opacity"
          >
            搜索
          </button>
        </div>
        {history.length > 0 && <section className="search-history" aria-label="最近搜索">
          <header><span>最近搜索</span><button type="button" onClick={clearHistory}>清空</button></header>
          <div>{history.map(item => <button type="button" key={`${item.type}:${item.keyword}`} onClick={() => openHistoryItem(item)}>
            <span>{item.keyword}</span><small>{item.type === 'title' ? '标题' : item.type === 'content' ? '正文' : '作者'}</small>
          </button>)}</div>
        </section>}
      </form>

      {error && <div className="search-error-state"><p>{error}</p><button onClick={() => {
        const failed = failedRequest || { keyword: query, page: 1, append: false, type };
        void doSearch(failed.keyword, failed.page, failed.append, failed.type);
      }}>重新加载</button></div>}
      {!error && loading && results.length === 0 ? (
        <div className="flex items-center justify-center py-20 text-claude-muted">
          <div className="animate-spin w-6 h-6 border-2 border-claude-border border-t-claude-text rounded-full" />
        </div>
      ) : !error && results.length === 0 ? (
        <div className="text-center py-20 text-claude-muted">
          {query ? `未找到"${query}"的相关结果` : '输入关键词搜索文章'}
        </div>
      ) : results.length > 0 ? (
        <div className="space-y-3">
          {results.map((article: any) => (
            <a
              key={`${article.id}-${article.versionId ?? 0}`}
              href={`/article/${article.id}?versionId=${Number(article.versionId ?? 0)}`}
              className="block p-4 rounded-lg bg-claude-card border border-claude-border hover:border-claude-accent transition-all"
            >
              <h3 className="font-medium mb-1">{article.title}{Number(article.versionId || 0) > 0 && <span className="ml-2 text-xs px-2 py-0.5 rounded-full bg-amber-50 text-amber-700">{article.versionName || `历史版本 ${article.versionNo || ''}`}</span>}</h3>
              <p className="text-sm text-claude-muted line-clamp-2">{article.summary}</p>
              <div className="flex items-center gap-3 mt-2 text-xs text-claude-muted">
                <span>{formatDate(article.createdAt)}</span>
                <span>{article.likeCount || 0} 点赞</span>
              </div>
            </a>
          ))}
          {results.length < total && <button className="feed-load-more" disabled={loading} onClick={() => doSearch(query, page + 1, true, type)}>{loading ? '加载中…' : `加载更多（${results.length}/${total}）`}</button>}
        </div>
      ) : null}
    </div>
  );
}

export default function SearchPage() {
  return <Suspense fallback={<div className="loading-state"><span /></div>}><SearchPageContent /></Suspense>;
}
