import { mediaUrl } from '@/lib/api';

export default function ArticleContent({ content }: { content: string }) {
  const pattern = /\[\[(image|video):([^\]]+)\]\]/g;
  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(content || '')) !== null) {
    if (match.index > cursor) nodes.push(<span key={`text-${cursor}`}>{content.slice(cursor, match.index)}</span>);
    const type = match[1];
    const url = mediaUrl(match[2].trim());
    nodes.push(type === 'image'
      ? <img key={`media-${match.index}`} src={url} alt="文章插图" loading="lazy" />
      : <video key={`media-${match.index}`} src={url} controls preload="metadata">您的浏览器不支持视频播放。</video>);
    cursor = pattern.lastIndex;
  }
  if (cursor < (content || '').length) nodes.push(<span key={`text-${cursor}`}>{content.slice(cursor)}</span>);
  return <div className="article-rich-content">{nodes}</div>;
}
