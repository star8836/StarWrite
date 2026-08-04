import { mediaUrl } from '@/lib/api';

function mediaSpec(value: string) {
  const [source, ...options] = value.split('|');
  const posterOption = options.find(option => option.startsWith('poster:'));
  const cropOption = options.find(option => option.startsWith('crop:'));
  const cropValues = cropOption?.slice('crop:'.length).split(',').map(Number);
  const crop = cropValues && cropValues.length >= 3 && cropValues.every(Number.isFinite)
    ? {
        aspect: Math.max(.5, Math.min(2, cropValues[0])),
        x: Math.max(0, Math.min(100, cropValues[1])),
        y: Math.max(0, Math.min(100, cropValues[2])),
        zoom: Math.max(1, Math.min(3, cropValues[3] || 1)),
      }
    : undefined;
  return {
    url: mediaUrl(source.trim()),
    poster: posterOption ? mediaUrl(posterOption.slice('poster:'.length).trim()) : undefined,
    crop,
  };
}

export default function ArticleContent({ content }: { content: string }) {
  const pattern = /\[\[(image|video):([^\]]+)\]\]/g;
  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  let followsMedia = false;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(content || '')) !== null) {
    if (match.index > cursor) {
      let text = content.slice(cursor, match.index);
      // Media owns the spacing at its edges. Remove only boundary blank lines so
      // author-entered paragraph breaks inside the text remain untouched.
      if (followsMedia) text = text.replace(/^(?:[ \t]*\r?\n)+[ \t]*/, '');
      text = text.replace(/(?:\r?\n[ \t]*)+$/, '');
      if (text) nodes.push(<span key={`text-${cursor}`}>{text}</span>);
    }
    const type = match[1];
    const { url, poster, crop } = mediaSpec(match[2]);
    nodes.push(type === 'image'
      ? <img key={`media-${match.index}`} src={url} alt="文章插图" loading="lazy" />
      : crop
        ? <span key={`media-${match.index}`} className="article-video-crop" style={{ aspectRatio: String(crop.aspect) }}>
            <video src={url} poster={poster} controls playsInline preload="metadata" style={{ objectPosition: `${crop.x}% ${crop.y}%`, transform:`scale(${crop.zoom})`, transformOrigin:`${crop.x}% ${crop.y}%` }}>您的浏览器不支持视频播放。</video>
          </span>
        : <video key={`media-${match.index}`} src={url} poster={poster} controls playsInline preload="metadata">您的浏览器不支持视频播放。</video>);
    cursor = pattern.lastIndex;
    followsMedia = true;
  }
  if (cursor < (content || '').length) {
    let text = content.slice(cursor);
    if (followsMedia) text = text.replace(/^(?:[ \t]*\r?\n)+[ \t]*/, '');
    if (text) nodes.push(<span key={`text-${cursor}`}>{text}</span>);
  }
  return <div className="article-rich-content">{nodes}</div>;
}
