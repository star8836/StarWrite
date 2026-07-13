'use client';

import { Suspense, useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';

function SearchPageContent() {
  const searchParams = useSearchParams();
  const q = searchParams.get('q') || '';
  const [query, setQuery] = useState(q);
  const [results, setResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const doSearch = useCallback(async (keyword: string) => {
    if (!keyword.trim()) return;
    setLoading(true);
    try {
      // 使用 ES 全文搜索
      const data = await api.getArticles();
      const filtered = (data.records || []).filter(
        (a: any) =>
          a.title?.includes(keyword) || a.summary?.includes(keyword) || a.content?.includes(keyword)
      );
      setResults(filtered);
    } catch {
      setResults([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (q) doSearch(q);
  }, [q, doSearch]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    doSearch(query);
  };

  return (
    <div className="animate-fade-in">
      <form onSubmit={handleSearch} className="mb-6">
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
      </form>

      {loading ? (
        <div className="flex items-center justify-center py-20 text-claude-muted">
          <div className="animate-spin w-6 h-6 border-2 border-claude-border border-t-claude-text rounded-full" />
        </div>
      ) : results.length === 0 ? (
        <div className="text-center py-20 text-claude-muted">
          {query ? `未找到"${query}"的相关结果` : '输入关键词搜索文章'}
        </div>
      ) : (
        <div className="space-y-3">
          {results.map((article: any) => (
            <a
              key={article.id}
              href={`/article/${article.id}`}
              className="block p-4 rounded-lg bg-claude-card border border-claude-border hover:border-claude-accent transition-all"
            >
              <h3 className="font-medium mb-1">{article.title}</h3>
              <p className="text-sm text-claude-muted line-clamp-2">{article.summary}</p>
              <div className="flex items-center gap-3 mt-2 text-xs text-claude-muted">
                <span>{new Date(article.createdAt).toLocaleDateString()}</span>
                <span>{article.likeCount || 0} 点赞</span>
              </div>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

export default function SearchPage() {
  return <Suspense fallback={<div className="loading-state"><span /></div>}><SearchPageContent /></Suspense>;
}
