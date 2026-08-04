import Link from 'next/link';

export default function OfflinePage() {
  return (
    <section className="pwa-offline-page">
      <span aria-hidden="true">★</span>
      <h1>当前网络不可用</h1>
      <p>已访问过创作页的登录用户仍可继续写作，内容会保存在本机，联网后自动同步云端。</p>
      <div className="pwa-offline-actions">
        <Link href="/editor/new">离线继续创作</Link>
        <Link href="/">重新连接</Link>
      </div>
    </section>
  );
}
