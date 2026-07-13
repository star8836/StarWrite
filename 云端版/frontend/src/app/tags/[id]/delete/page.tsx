'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, ArrowLeft, Trash2 } from 'lucide-react';
import { useParams, useRouter } from 'next/navigation';
import { api } from '@/lib/api';

export default function DeleteTagPage() {
  const params = useParams();
  const router = useRouter();
  const id = Number(params.id);
  const [tag, setTag] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api.getTag(id).then(setTag).catch(err => setError(err.message || '标签不存在')).finally(() => setLoading(false));
  }, [id]);

  async function remove() {
    if (!tag?.ownedByMe || deleting) return;
    setDeleting(true); setError('');
    try { await api.deleteTag(id); router.replace('/'); }
    catch (err: any) { setError(err.message || '删除失败'); setDeleting(false); }
  }

  if (loading) return <div className="loading-state"><span /></div>;
  return <div className="delete-tag-page page-swap">
    <button className="delete-tag-back" onClick={() => router.back()}><ArrowLeft size={17} /> 返回</button>
    <section className="delete-tag-card">
      <span className="delete-tag-icon"><Trash2 size={25} /></span>
      <p className="delete-tag-eyebrow">自定义标签管理</p>
      <h1>{tag ? `#${tag.name}` : '标签不存在'}</h1>
      {tag?.ownedByMe ? <><div className="delete-tag-warning"><AlertTriangle size={17} /><span>删除后，该标签会从所有关联文章中移除，此操作无法撤销。</span></div><button className="delete-tag-action" onClick={remove} disabled={deleting}>{deleting ? '正在删除…' : '确认删除标签'}</button></> : tag && <p className="delete-tag-hint">这是系统标签或其他用户的标签，您无权删除。</p>}
      {error && <p className="delete-tag-error">{error}</p>}
    </section>
  </div>;
}
