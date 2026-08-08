'use client';

import { useState } from 'react';

interface ArticleCardProps {
  article: any;
  layout?: 'grid' | 'list';
}

export default function ArticleCard({ article, layout = 'grid' }: ArticleCardProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const cleanContent = (article.content || '').replace(/\[\[(?:image|video):[^\]]+\]\]/g, ' ').replace(/[#*【】→\s]/g, '');
  const apiOrigin = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080/api/v1').replace(/\/api\/v1\/?$/, '');
  const coverUrl = article.coverImage
    ? (/^https?:\/\//i.test(article.coverImage) ? article.coverImage : `${apiOrigin}/${String(article.coverImage).replace(/^\//, '')}`)
    : '';
  const hasCover = !!coverUrl && !imageFailed;
  const authorName = article.authorName || '用户' + (article.userId || '');
  const tags = article.tags || [];
  const displayTags = tags.slice(0, 3);
  const isTitleOnly = article.visibility === 'title_only';
  const isFollowingAuthor = article.following;

  const authorClass = 'font-medium text-xs truncate max-w-[100px] inline-block align-bottom leading-none ' + (isFollowingAuthor ? 'text-claude-accent' : 'text-claude-text');

  if (layout === 'list') {
    return (
      <div className="article-card-shell flex gap-3 p-4 rounded-lg bg-claude-card border border-claude-border hover:border-claude-accent">
          {hasCover && (
            <div className="w-20 h-20 rounded-lg overflow-hidden bg-claude-hover flex-shrink-0">
              <img src={coverUrl} alt="" loading="lazy" decoding="async" onError={() => setImageFailed(true)} className="w-full h-full object-cover" />
            </div>
          )}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5 mb-1 flex-wrap">
              <h3 className="text-base font-semibold text-claude-text truncate max-w-full min-w-0">{article.title}</h3>
              {isTitleOnly && (
                <span className="px-1.5 py-0.5 rounded text-[10px] bg-orange-100 text-orange-600 flex-shrink-0 leading-none">仅标题</span>
              )}
              {displayTags.length > 0 && (
                <div className="flex gap-1 flex-shrink-0">
                  {displayTags.map((t: string) => (
                    <span key={t} className="px-1.5 py-0.5 rounded-full text-[9px] bg-claude-hover text-claude-muted leading-none">{t}</span>
                  ))}
                </div>
              )}
            </div>
            {isTitleOnly ? (
              <div className="relative overflow-hidden mt-1">
                <p className="text-sm text-claude-muted line-clamp-2 blur-sm select-none">内容已隐藏 内容已隐藏</p>
                <div className="absolute inset-0 flex items-center justify-center">
                  <span className="text-xs px-2 py-0.5 rounded bg-orange-100 text-orange-600">申请访问可查看</span>
                </div>
              </div>
            ) : (
              <p className="text-sm text-claude-muted mt-1 line-clamp-2">{cleanContent.substring(0, 150)}</p>
            )}
            <div className="flex items-center gap-1.5 mt-2 text-[11px] text-claude-muted flex-wrap">
              <span className={authorClass}>{authorName}</span>
              <span className="flex-shrink-0">·</span>
              <span className="flex-shrink-0">{new Date(article.createdAt).toLocaleDateString()}</span>
              <span className="flex-shrink-0">·</span>
              <span className="flex-shrink-0">{article.viewCount || 0} 阅读</span>
              <span className="flex-shrink-0">{article.likeCount || 0} 赞</span>
              <span className="flex-shrink-0">{article.commentCount || 0} 评</span>
            </div>
          </div>
      </div>
    );
  }

  return (
    <div className="article-card-shell group rounded-lg overflow-hidden bg-claude-card border border-claude-border hover:border-claude-accent h-full flex flex-col">
        {hasCover ? (
          <div className="aspect-[4/3] overflow-hidden bg-claude-hover flex-shrink-0">
            <img src={coverUrl} alt="" loading="lazy" decoding="async" onError={() => setImageFailed(true)} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
          </div>
        ) : null}
        <div className={'flex-1 flex flex-col min-w-0 ' + (hasCover ? 'p-3' : 'p-4')}>
          <div className="flex items-start gap-1 mb-1">
            <h3 className="text-sm font-semibold text-claude-text truncate flex-1 min-w-0">{article.title}</h3>
            {isTitleOnly && (
              <span className="px-1 py-0.5 rounded text-[8px] bg-orange-100 text-orange-600 flex-shrink-0 leading-none mt-0.5">仅标题</span>
            )}
            {displayTags.length > 0 && (
              <div className="flex gap-1 flex-shrink-0 flex-wrap mt-0.5">
                {displayTags.map((t: string) => (
                  <span key={t} className="px-1 py-0.5 rounded-full text-[8px] bg-claude-hover text-claude-muted leading-none">{t}</span>
                ))}
              </div>
            )}
          </div>
          {isTitleOnly ? (
            <div className="relative flex-1 mt-1 min-h-[2.5em]">
              <p className={'text-xs text-claude-muted ' + (hasCover ? 'line-clamp-2' : 'line-clamp-3') + ' blur-sm select-none'}>内容已隐藏 内容已隐藏</p>
              <div className="absolute inset-0 flex items-center justify-center">
                <span className="text-[10px] px-2 py-0.5 rounded bg-orange-100 text-orange-600">申请访问</span>
              </div>
            </div>
          ) : (
            <p className={'text-xs text-claude-muted mt-1 flex-1 ' + (hasCover ? 'line-clamp-2' : 'line-clamp-3')}>
              {cleanContent.substring(0, hasCover ? 80 : 200)}
            </p>
          )}
          <div className="flex items-center gap-1.5 text-[10px] text-claude-muted mt-2 pt-2 border-t border-claude-border flex-wrap min-w-0">
            <span className={authorClass}>{authorName}</span>
            <span className="flex-shrink-0">·</span>
            <span className="flex-shrink-0">{new Date(article.createdAt).toLocaleDateString()}</span>
            <span className="flex-shrink-0">·</span>
            <span className="flex-shrink-0">{article.viewCount || 0} 阅读</span>
            <span className="flex-shrink-0">{article.likeCount || 0} 赞</span>
            <span className="flex-shrink-0">{article.commentCount || 0} 评</span>
          </div>
        </div>
    </div>
  );
}
