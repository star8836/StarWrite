'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { api, mediaUrl } from '@/lib/api';
import { useAuthStore } from '@/stores/auth';
import { Image as ImageIcon, Video } from 'lucide-react';
import CustomSelect from '@/components/CustomSelect';
import ImageCropper from '@/components/ImageCropper';

interface StyleWork { name: string; desc: string; }
interface StyleAuthor { name: string; works: StyleWork[]; }
const STYLE_PRESETS: StyleAuthor[] = [
  { name: '鲁迅', works: [
    { name: '综合风格', desc: '冷峻犀利，批判现实主义。语言凝练精准，善用反讽与白描，句式短促有力，一针见血。' },
    { name: '《狂人日记》', desc: '第一人称疯癫叙事，语言跳跃而富有张力，恐惧与清醒交织。' },
    { name: '《阿Q正传》', desc: '冷幽默讽刺，用平淡叙述揭露国民性弱点。' },
    { name: '《朝花夕拾》', desc: '温情回忆散文，语言平实自然，情感克制而深沉。' },
  ]},
  { name: '张爱玲', works: [
    { name: '综合风格', desc: '冷艳细腻，都市感性。善用通感与色彩意象，比喻精妙。' },
    { name: '《倾城之恋》', desc: '华丽而苍凉，对话机锋四伏，场景描写如电影镜头。' },
    { name: '《红玫瑰与白玫瑰》', desc: '讽刺与同情的微妙平衡，情感描写有切肤的真实感。' },
  ]},
  { name: '王小波', works: [
    { name: '综合风格', desc: '荒诞幽默，黑色喜剧。语言痞气而富有诗意。' },
    { name: '《黄金时代》', desc: '第一人称叙事，坦率而荒诞，用轻佻语写沉重主题。' },
  ]},
  { name: '村上春树', works: [
    { name: '综合风格', desc: '都市孤独感，超现实主义。语言简洁干净有韵律。' },
    { name: '《挪威的森林》', desc: '抒情现实主义，感伤而克制，景物描写暗示心理。' },
  ]},
  { name: '海明威', works: [
    { name: '综合风格', desc: '简洁硬朗，冰山理论。短句为主，情感隐藏在叙述之下。' },
  ]},
  { name: '余华', works: [
    { name: '综合风格', desc: '冷峻叙事，残酷中见温情。语言简洁克制。' },
    { name: '《活着》', desc: '第一人称平实叙述，用最简单的语言写最深的苦难。' },
  ]},
  { name: '自定义', works: [] },
];

export default function EditorPage() {
  const p = useParams(); const r = useRouter(); const isNew = p.id === 'new';
  const { isLoggedIn, initialized } = useAuthStore();

  const [title, setTitle] = useState(''); const [content, setContent] = useState('');
  const [coverRatio, setCoverRatio] = useState<'4/3' | '16/9'>('16/9');
  const [coverImage, setCoverImage] = useState('');
  const [visibility, setVisibility] = useState('public');
  const [tags, setTags] = useState<string[]>([]); const [allTags, setAllTags] = useState<any[]>([]);
  const [tagInput, setTagInput] = useState(''); const [showTagSuggestions, setShowTagSuggestions] = useState(false);

  const [aiSuffix, setAiSuffix] = useState('');
  const predictTimerRef = useRef<NodeJS.Timeout | null>(null);
  const [lastPredictText, setLastPredictText] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // 风格菜单
  const [styleMenuOpen, setStyleMenuOpen] = useState(false);
  const [hoveredAuthor, setHoveredAuthor] = useState<string | null>(null);
  const [hoveredWork, setHoveredWork] = useState<StyleWork | null>(null);
  const [hoveredScope, setHoveredScope] = useState<'title' | 'body' | 'both' | null>(null);
  const styleMenuRef = useRef<HTMLDivElement>(null);
  const closeStyleTimerRef = useRef<NodeJS.Timeout | null>(null);
  const [showCustomPanel, setShowCustomPanel] = useState(false);
  const [customText, setCustomText] = useState(''); const [customFile, setCustomFile] = useState<File | null>(null);
  const [customAnalysis, setCustomAnalysis] = useState(''); const [analyzingCustom, setAnalyzingCustom] = useState(false);

  const [contentHistory, setContentHistory] = useState<string[]>([]);
  const [titleHistory, setTitleHistory] = useState<string[]>([]);
  const [autoSaveInterval, setAutoSaveInterval] = useState<number>(0);
  const autoSaveTimerRef = useRef<NodeJS.Timeout | null>(null);
  const [showAutoSavePanel, setShowAutoSavePanel] = useState(false);
  const [draftId, setDraftId] = useState<number | null>(null);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [cropTarget, setCropTarget] = useState<'cover' | 'inline'>('cover');
  const [loading, setLoading] = useState(false); const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false); const [rewriting, setRewriting] = useState(false);

  // 纠错
  const [grammarErrors, setGrammarErrors] = useState<{ start: number; end: number; reason: string; suggestion: string }[]>([]);
  const [grammarMode, setGrammarMode] = useState<'off' | 'on'>('off');
  const [checkingGrammar, setCheckingGrammar] = useState(false);
  const [popupError, setPopupError] = useState<{ start: number; end: number; reason: string; suggestion: string } | null>(null);
  const [popupPos, setPopupPos] = useState({ x: 0, y: 0 });
  const [selectionRange, setSelectionRange] = useState<{ start: number; end: number } | null>(null);
  const [publishError, setPublishError] = useState('');
  const contentDivRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!initialized) return;
    if (!isLoggedIn) { r.push('/login'); return; }
    api.getTags().then(setAllTags).catch(() => {});
    if (!isNew && p.id) loadArticle(Number(p.id));
  }, [isLoggedIn, isNew, p.id, initialized]);

  useEffect(() => {
    if (autoSaveInterval <= 0) return;
    autoSaveTimerRef.current = setInterval(() => handleSaveDraft(true), autoSaveInterval);
    return () => { if (autoSaveTimerRef.current) clearInterval(autoSaveTimerRef.current); };
  }, [autoSaveInterval, title, content, tags, coverImage, visibility]);

  function closeStyleMenu() {
    clearTimeout(closeStyleTimerRef.current || undefined);
    closeStyleTimerRef.current = setTimeout(() => {
      setStyleMenuOpen(false); setHoveredAuthor(null); setHoveredWork(null);
      setHoveredScope(null); setShowCustomPanel(false);
    }, 200);
  }
  function openStyleMenu() {
    clearTimeout(closeStyleTimerRef.current || undefined);
    setStyleMenuOpen(true);
  }

  async function loadArticle(id: number) {
    setLoading(true);
    try {
      const a = await api.getArticle(id);
      setTitle(a.title); setContent(a.content); setCoverImage(a.coverImage || '');
      setVisibility(a.visibility); setDraftId(a.id);
      setContentHistory([a.content]); setTitleHistory([a.title]);
      const aTags = await api.getArticleTags(id); setTags(aTags.map((t: any) => t.name));
    } catch (e) {} finally { setLoading(false); }
  }

  const handleContentChange = useCallback((val: string) => {
    setContent(val); setGrammarErrors([]);
    if (predictTimerRef.current) clearTimeout(predictTimerRef.current);
    const lastLine = val.split('\n').filter(Boolean).slice(-1)[0] || '';
    if (lastLine.length < 6 || lastLine === lastPredictText) { setAiSuffix(''); return; }
    predictTimerRef.current = setTimeout(async () => {
      try {
        const result = await api.predictNext(lastLine);
        if (result && !result.includes('undefined') && !result.includes('null')) {
          setAiSuffix(result); setLastPredictText(lastLine);
        }
      } catch { setAiSuffix(''); }
    }, 400);
  }, [lastPredictText]);

  const acceptPrediction = () => {
    if (aiSuffix && textareaRef.current) {
      const nc = content + aiSuffix;
      setContent(nc); setAiSuffix('');
      setTimeout(() => { const t = textareaRef.current!; t.value = nc; t.focus(); t.selectionStart = t.selectionEnd = nc.length; }, 0);
    }
  };

  // ====== 风格改写 ======
  const applyStyle = async (work: StyleWork, scope: 'title' | 'body' | 'both', authorName: string) => {
    setStyleMenuOpen(false); setHoveredAuthor(null); setHoveredWork(null); setHoveredScope(null);
    setRewriting(true);
    try {
      if ((scope === 'body' || scope === 'both') && content) {
        setContentHistory(p => [...p, content]);
        const nc = await api.rewriteStyle(content, authorName + '·' + work.name, work.desc);
        setContent(nc);
      }
      if ((scope === 'title' || scope === 'both') && title) {
        setTitleHistory(p => [...p, title]);
        const nt = await api.rewriteStyle(title, authorName + '·' + work.name, work.desc);
        setTitle(nt);
      }
    } catch { alert('改写失败'); } finally { setRewriting(false); }
  };

  const handleCustomStyle = async () => {
    let text = customText;
    if (customFile) text = await customFile.text();
    if (!text) return alert('请粘贴文本或上传文件');
    setAnalyzingCustom(true);
    try { setCustomAnalysis(await api.analyzeStyle(text)); } catch { alert('分析失败'); } finally { setAnalyzingCustom(false); }
  };

  const applyCustom = async (scope: 'title' | 'body' | 'both') => {
    if (!customAnalysis) return;
    setStyleMenuOpen(false); setHoveredAuthor(null); setShowCustomPanel(false);
    setRewriting(true);
    try {
      if (content) { setContentHistory(p => [...p, content]); setContent(await api.rewriteStyle(content, '自定义', customAnalysis)); }
    } catch { alert('改写失败'); } finally { setRewriting(false); }
  };

  // ====== 纠错：红色波浪线 ======
  const handleGrammarCheck = async () => {
    if (!content) return alert('请先填写内容');
    if (grammarMode === 'on') { setGrammarMode('off'); setGrammarErrors([]); setPopupError(null); return; }
    setCheckingGrammar(true);
    try {
      const textToCheck = selectionRange ? content.substring(selectionRange.start, selectionRange.end) : content;
      const result = await api.correctGrammar(textToCheck);
      const rawErrors = (result as any)?.errors || [];
      // 将后端返回的错误转为带位置信息的错误
      const positionedErrors = rawErrors
        .map((e: { original: string; corrected: string; reason: string }) => {
          const offset = selectionRange?.start || 0;
          const idx = content.indexOf(e.original, selectionRange ? selectionRange.start : 0);
          if (idx < 0) return null;
          return { start: idx, end: idx + e.original.length, reason: e.reason, suggestion: e.corrected };
        })
        .filter(Boolean) as { start: number; end: number; reason: string; suggestion: string }[];
      setGrammarErrors(positionedErrors);
      setGrammarMode('on');
      if (positionedErrors.length === 0) {
        alert('未发现语法错误');
        setGrammarMode('off');
      }
    } catch (e: any) {
      alert('纠错失败：' + (e.message || '请重试'));
    } finally { setCheckingGrammar(false); }
  };

  const handleErrorEnter = (err: { start: number; end: number; reason: string; suggestion: string }, e: React.MouseEvent) => {
    setPopupError(err); setPopupPos({ x: e.clientX, y: e.clientY });
  };

  const applyErrorSuggestion = () => {
    if (!popupError) return;
    setContent(content.substring(0, popupError.start) + popupError.suggestion + content.substring(popupError.end));
    setGrammarErrors(p => p.filter(e => e.start !== popupError.start));
    setPopupError(null);
  };

  const ignoreError = () => {
    setGrammarErrors(p => p.filter(e => e.start !== popupError!.start));
    setPopupError(null);
  };

  const handleTextSelect = () => {
    const t = textareaRef.current; if (!t) return;
    const start = t.selectionStart, end = t.selectionEnd;
    if (start !== end) setSelectionRange({ start, end }); else setSelectionRange(null);
  };

  const addCustomTag = async (name: string) => {
    const t = name.trim(); if (!t || tags.includes(t)) return;
    try { await api.createTag(t); setTags(p => [...p, t]); setTagInput(''); setShowTagSuggestions(false); api.getTags().then(setAllTags); }
    catch { setTags(p => [...p, t]); setTagInput(''); }
  };
  const removeTag = (t: string) => setTags(p => p.filter(x => x !== t));
  const ft = allTags.filter((t: any) => !tags.includes(t.name)).filter((t: any) => tagInput === '' || t.name.includes(tagInput));

  async function handleSaveDraft(isAuto = false) {
    if (!title || !content) return;
    setSaving(true);
    try {
      const tagIds = await resolveTagIds(tags);
      const data = { title, content, coverImage, visibility, status: 'draft', tagIds };
      if (draftId) { await api.updateArticle(draftId, data); } else { const r2 = await api.createArticle(data); setDraftId(r2.id); }
      if (!isAuto) setSaved(true);
    } catch (e: any) { if (!isAuto) alert(e.message); } finally { setSaving(false); }
  }

  async function handlePublish(pubStatus: string) {
    if (!title || !content) return alert('请填写标题和正文');
    const hasVideo = /\[\[video:[^\]]+\]\]/i.test(content);
    const readableContent = content.replace(/\[\[(?:image|video):[^\]]+\]\]/gi, '').replace(/\s+/g, '');
    const descriptiveText = (title.trim() + readableContent).replace(/\s+/g, '');
    if (pubStatus === 'published' && hasVideo && Array.from(descriptiveText).length < 4) {
      return alert('视频文章需要填写有意义的标题或至少 4 个字的文字说明后再发布');
    }
    setSaving(true); setPublishError('');
    try {
      const tagIds = await resolveTagIds(tags);
      const data = { title, content, coverImage, visibility, status: pubStatus, tagIds };
      if (draftId) { await api.updateArticle(draftId, data); } else { const r2 = await api.createArticle(data); setDraftId(r2.id); }
      r.push('/');
    } catch (e: any) { setPublishError(e.message); alert('发布失败：' + e.message); } finally { setSaving(false); }
  }

  async function resolveTagIds(names: string[]): Promise<number[]> {
    if (!names.length) return []; const all = await api.getTags();
    const m = new Map(all.map((t: any) => [t.name, t.id]));
    return names.map(n => m.get(n)).filter(Boolean);
  }

  const handleCoverUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return;
    setCropTarget('cover'); setCropFile(file); e.target.value = '';
  };

  const insertMediaToken = (type: 'image' | 'video', url: string) => {
    const textarea = textareaRef.current;
    const start = textarea?.selectionStart ?? content.length;
    const end = textarea?.selectionEnd ?? content.length;
    const token = `\n[[${type}:${url}]]\n`;
    const next = content.slice(0, start) + token + content.slice(end);
    handleContentChange(next);
    requestAnimationFrame(() => {
      if (!textareaRef.current) return;
      const cursor = start + token.length;
      textareaRef.current.focus(); textareaRef.current.selectionStart = cursor; textareaRef.current.selectionEnd = cursor;
    });
  };

  const handleInlineImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return;
    setCropTarget('inline'); setCropFile(file); e.target.value = '';
  };

  const handleInlineVideo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return;
    if (file.size > 100 * 1024 * 1024) { alert('视频不能超过 100MB'); return; }
    setUploadingMedia(true);
    try { insertMediaToken('video', await api.uploadFile(file)); } catch (err: any) { alert(err.message); } finally { setUploadingMedia(false); e.target.value = ''; }
  };

  const handleCroppedImage = async (file: File, aspect: number) => {
    if (cropTarget === 'cover') setUploadingCover(true); else setUploadingMedia(true);
    try {
      const url = await api.uploadFile(file);
      if (cropTarget === 'cover') {
        setCoverImage(url);
        setCoverRatio(Math.abs(aspect - 4 / 3) < .01 ? '4/3' : '16/9');
      } else insertMediaToken('image', url);
      setCropFile(null);
    } catch (err: any) { alert(err.message); }
    finally { setUploadingCover(false); setUploadingMedia(false); }
  };

  const handleRollback = () => {
    if (contentHistory.length > 1) { setContent(contentHistory[contentHistory.length - 1]); setContentHistory(p => p.slice(0, -1)); }
    if (titleHistory.length > 1) { setTitle(titleHistory[titleHistory.length - 1]); setTitleHistory(p => p.slice(0, -1)); }
  };
  const canRollback = contentHistory.length > 1 || titleHistory.length > 1;

  const autoSaveOptions = [
    { label: '关闭', value: 0 }, { label: '5秒', value: 5000 }, { label: '10秒', value: 10000 },
    { label: '1分钟', value: 60000 }, { label: '5分钟', value: 300000 }, { label: '10分钟', value: 600000 },
  ];

  // ====== 渲染带波浪线的文本 ======
  function renderContentWithErrors() {
    if (grammarErrors.length === 0) return <span>{content}</span>;
    const parts: JSX.Element[] = []; let lastIdx = 0;
    const sorted = [...grammarErrors].sort((a, b) => a.start - b.start);
    sorted.forEach((err, i) => {
      if (err.start > lastIdx) parts.push(<span key={`t${lastIdx}`}>{content.slice(lastIdx, err.start)}</span>);
      parts.push(<span key={`e${i}`} className="grammar-error" onMouseEnter={(e) => handleErrorEnter(err, e)} onMouseLeave={() => setPopupError(null)}>{content.slice(err.start, err.end)}</span>);
      lastIdx = err.end;
    });
    if (lastIdx < content.length) parts.push(<span key="end">{content.slice(lastIdx)}</span>);
    return <>{parts}</>;
  }

  if (loading) return (
    <div className="flex items-center justify-center py-20"><div className="animate-spin w-6 h-6 border-2 border-claude-border border-t-claude-text rounded-full" /></div>
  );

  return (
    <div className="animate-fade-in max-w-4xl mx-auto min-h-[calc(100vh-8rem)] flex flex-col">
      {/* 工具栏 */}
      <div className="flex items-center gap-2 mb-4 flex-wrap flex-shrink-0">
        <CustomSelect value={visibility} onChange={setVisibility} ariaLabel="文章可见范围" className="editor-visibility-select"
          options={[{ value: 'public', label: '公开' }, { value: 'private', label: '私密' }, { value: 'title_only', label: '仅标题' }]} />
        <div className="h-5 w-px bg-claude-border" />

        {/* 风格 - 悬停3级菜单 */}
        <div ref={styleMenuRef} className="relative" onMouseEnter={openStyleMenu} onMouseLeave={closeStyleMenu}>
          <button className={`px-3 py-1.5 rounded-md border text-sm transition-all ${styleMenuOpen ? 'bg-claude-text text-white border-claude-text' : 'border-claude-border text-claude-muted hover:text-claude-text hover:border-claude-accent'}`}>风格</button>
          {styleMenuOpen && (
            <div className="absolute left-0 top-full mt-1 bg-white border border-claude-border rounded-lg shadow-xl z-50 flex animate-scale-in">
              {/* 1: 作者 */}
              <div className="py-1 min-w-[110px] border-r border-claude-border">
                {STYLE_PRESETS.map(a => (
                  <button key={a.name} onMouseEnter={() => { setHoveredAuthor(a.name); setHoveredWork(null); setHoveredScope(null); if (a.name === '自定义') setShowCustomPanel(true); else setShowCustomPanel(false); }}
                    onClick={() => { if (a.name === '自定义') setShowCustomPanel(true); }}
                    className={`block w-full text-left px-4 py-2 text-sm transition-colors ${hoveredAuthor === a.name ? 'bg-claude-hover text-claude-text' : 'text-claude-muted hover:bg-claude-hover hover:text-claude-text'}`}>{a.name}</button>
                ))}
              </div>
              {/* 2: 作品 */}
              {hoveredAuthor && STYLE_PRESETS.find(a => a.name === hoveredAuthor)!.works.length > 0 && (
                <div className="py-1 min-w-[160px] border-r border-claude-border">
                  {STYLE_PRESETS.find(a => a.name === hoveredAuthor)!.works.map(w => (
                    <button key={w.name} onMouseEnter={() => { setHoveredWork(w); setHoveredScope(null); }}
                      className={`block w-full text-left px-4 py-2 text-sm transition-colors ${hoveredWork === w ? 'bg-claude-hover text-claude-text' : 'text-claude-muted hover:bg-claude-hover hover:text-claude-text'}`} title={w.desc}>{w.name}</button>
                  ))}
                </div>
              )}
              {/* 3: 范围 */}
              {hoveredWork && (
                <div className="py-1 min-w-[130px]">
                  {(['title', 'body', 'both'] as const).map(sc => (
                    <button key={sc}
                      onMouseEnter={() => setHoveredScope(sc)}
                      onClick={() => applyStyle(hoveredWork, sc, hoveredAuthor!)}
                      className={`block w-full text-left px-4 py-2 text-sm transition-colors ${hoveredScope === sc ? 'bg-claude-hover text-claude-text' : 'text-claude-muted hover:bg-claude-hover hover:text-claude-text'}`}>
                      {sc === 'title' ? '改标题' : sc === 'body' ? '改正文' : '标题+正文'}
                    </button>
                  ))}
                </div>
              )}
              {/* 自定义面板 */}
              {showCustomPanel && (
                <div className="py-3 px-4 min-w-[300px]">
                  <textarea value={customText} onChange={e => setCustomText(e.target.value)} placeholder="粘贴参考文本..." rows={4}
                    className="w-full px-3 py-2 rounded-lg border border-claude-border bg-claude-hover text-sm resize-none focus:outline-none focus:border-claude-accent" />
                  <div className="flex items-center gap-2 my-2"><div className="flex-1 border-t border-claude-border" /><span className="text-xs text-claude-muted">或</span><div className="flex-1 border-t border-claude-border" /></div>
                  <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-claude-border text-sm text-claude-muted hover:border-claude-accent cursor-pointer">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" /></svg>
                    {customFile ? customFile.name : '上传文件'}<span className="text-xs text-claude-muted/60">(.txt,.md)</span>
                    <input type="file" accept=".txt,.md" onChange={e => setCustomFile(e.target.files?.[0] || null)} className="hidden" />
                  </label>
                  <div className="flex gap-2 mt-3">
                    <button onClick={handleCustomStyle} disabled={analyzingCustom}
                      className="flex-1 px-3 py-1.5 rounded-md bg-claude-text text-white text-sm hover:opacity-90 disabled:opacity-50">{analyzingCustom ? '分析中...' : '分析风格'}</button>
                  </div>
                  {customAnalysis && (
                    <div className="mt-2">
                      <p className="text-xs text-green-600 mb-1">✓ 已分析</p>
                      <div className="flex gap-1 mt-2">
                        {(['title', 'body', 'both'] as const).map(sc => (
                          <button key={sc} onClick={() => applyCustom(sc)} className="px-2 py-1 text-xs rounded bg-claude-text text-white hover:opacity-90">改{sc === 'title' ? '标题' : sc === 'body' ? '正文' : '全部'}</button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* 纠错 */}
        <button onClick={handleGrammarCheck} disabled={checkingGrammar}
          className={`px-3 py-1.5 rounded-md border text-sm transition-all ${grammarMode === 'on' ? 'bg-claude-text text-white border-claude-text' : 'border-claude-border text-claude-muted hover:text-claude-text hover:border-claude-accent'} disabled:opacity-50`}>
          {checkingGrammar ? '检查中...' : grammarMode === 'on' ? '退出纠错' : '纠错'}
        </button>

        {canRollback && <button onClick={handleRollback} className="px-3 py-1.5 rounded-md border border-orange-200 text-sm text-orange-600 hover:bg-orange-50">回滚</button>}
        {rewriting && <span className="text-xs text-claude-muted animate-pulse-soft">改写中...</span>}
        {selectionRange && grammarMode === 'off' && <span className="text-xs text-blue-600">已选中段落</span>}
        <div className="flex-1" />

        <div className="relative">
          <button onClick={() => setShowAutoSavePanel(!showAutoSavePanel)}
            className={`px-3 py-1.5 rounded-md border text-sm ${autoSaveInterval > 0 ? 'bg-green-50 text-green-600 border-green-200' : 'border-claude-border text-claude-muted hover:text-claude-text'}`}>自动保存</button>
          {showAutoSavePanel && (
            <div className="absolute right-0 top-full mt-1 bg-white border border-claude-border rounded-lg shadow-lg p-2 z-10 min-w-[140px]">
              {autoSaveOptions.map(o => (
                <button key={o.value} onClick={() => { setAutoSaveInterval(o.value); setShowAutoSavePanel(false); }}
                  className={`block w-full text-left px-3 py-1.5 text-sm rounded-md ${autoSaveInterval === o.value ? 'bg-claude-text text-white' : 'hover:bg-claude-hover text-claude-text'}`}>{o.label}</button>
              ))}
            </div>
          )}
        </div>

        <button onClick={() => handleSaveDraft(false)} disabled={saving} className="px-4 py-1.5 rounded-md border border-claude-border text-sm text-claude-muted hover:text-claude-text disabled:opacity-50">
          {saving ? '保存中...' : saved ? '已保存' : '保存草稿'}</button>
        <button onClick={() => handlePublish('published')} disabled={saving} className="px-4 py-1.5 rounded-md bg-claude-text text-white text-sm hover:opacity-90 disabled:opacity-50">
          {saving ? '发布中...' : '发布'}</button>
      </div>

      {/* 纠错模式提示 */}
      {grammarMode === 'on' && (
        <div className="mb-2 px-3 py-1.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700 flex items-center gap-2 flex-shrink-0">
          纠错中 · 红色波浪线处有建议修改，<span className="underline cursor-pointer" onClick={() => { setGrammarMode('off'); setGrammarErrors([]); setPopupError(null); }}>点击此处退出</span>
        </div>
      )}

      {/* 封面 */}
      <div className="flex-shrink-0 mb-4">
        {coverImage ? (
          <div className={`relative rounded-lg overflow-hidden group mb-2 ${coverRatio === '16/9' ? 'aspect-video' : 'aspect-[4/3]'}`}>
            <img src={mediaUrl(coverImage)} alt="" className="w-full h-full object-cover" />
            <button onClick={() => setCoverImage('')} className="absolute top-2 right-2 px-2 py-1 bg-black/50 text-white text-xs rounded opacity-0 group-hover:opacity-100">删除</button>
          </div>
        ) : null}
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-claude-border bg-claude-card text-sm text-claude-muted hover:border-claude-accent cursor-pointer">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" /></svg>
            {uploadingCover ? '上传中...' : coverImage ? '更换封面图' : '上传封面图'}
            <span className="text-xs text-claude-muted/60">（PNG, JPG, GIF, WebP, BMP）</span>
            <input type="file" accept="image/png,image/jpeg,image/gif,image/webp,image/bmp" onChange={handleCoverUpload} className="hidden" />
          </label>
          {coverImage && (
            <div className="flex items-center gap-1 p-1 rounded-md bg-claude-hover">
              {(['4/3', '16/9'] as const).map(r => (
                <button key={r} onClick={() => setCoverRatio(r)}
                  className={`px-2 py-1 text-xs rounded transition-all ${coverRatio === r ? 'bg-claude-card shadow-sm text-claude-text' : 'text-claude-muted hover:text-claude-text'}`}>{r}</button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 标题 */}
      <input type="text" value={title} onChange={e => setTitle(e.target.value)} placeholder="输入文章标题..."
        className="w-full text-2xl font-semibold mb-4 px-3 py-3 bg-claude-card rounded-lg border border-claude-border focus:outline-none focus:border-claude-accent placeholder:text-claude-muted/40 flex-shrink-0" />

      {/* 编辑器 */}
      <div className="relative flex-1 flex flex-col">
        <div className="editor-media-toolbar" aria-label="插入媒体">
          <label><ImageIcon size={15} /> 插入图片<input type="file" accept="image/png,image/jpeg,image/gif,image/webp,image/bmp" onChange={handleInlineImage} /></label>
          <label><Video size={15} /> 插入视频<input type="file" accept="video/mp4,video/webm,video/quicktime" onChange={handleInlineVideo} /></label>
          {uploadingMedia && <span className="text-xs text-claude-muted animate-pulse-soft">媒体上传中…</span>}
        </div>
        <div className="relative flex-1 min-h-[300px] rounded-lg border border-claude-border bg-claude-card" ref={contentDivRef}>
          <textarea ref={textareaRef} value={content} onChange={e => handleContentChange(e.target.value)}
            onKeyDown={e => { if (e.key === 'Tab') { e.preventDefault(); acceptPrediction(); } }}
            onSelect={handleTextSelect} onMouseUp={handleTextSelect}
            placeholder="开始写作...（AI 实时预测，Tab键填充）"
            className="w-full h-full min-h-[600px] p-4 bg-transparent focus:outline-none resize-none font-serif leading-relaxed relative z-10"
            style={{
              fontFamily: 'Georgia, Times New Roman, serif', fontSize: '16px', lineHeight: '1.625',
              color: (aiSuffix || (grammarMode === 'on' && grammarErrors.length > 0)) ? 'transparent' : '#1a1a1a',
              caretColor: '#1a1a1a',
            }}
          />
          {/* 文字显示层 + AI 预测 */}
          {(aiSuffix || (grammarMode === 'on' && grammarErrors.length > 0)) && (
          <div className="absolute inset-0 p-4 font-serif leading-relaxed whitespace-pre-wrap break-words overflow-hidden pointer-events-none z-20 text-[#1a1a1a] select-none"
            style={{ fontFamily: 'Georgia, Times New Roman, serif', fontSize: '16px', lineHeight: '1.625' }}>
            {grammarMode === 'on' && grammarErrors.length > 0 ? (
              renderContentWithErrors()
            ) : (
              <>{content}{aiSuffix && <span className="text-gray-300 italic">{aiSuffix}</span>}</>
            )}
          </div>
          )}
        </div>
        {aiSuffix && (
          <div className="flex-shrink-0 flex items-center justify-between px-4 py-1 text-xs text-claude-muted">
            <span className="italic text-gray-400">AI 预测续写 · Tab 填充</span>
            <button onClick={acceptPrediction} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-claude-text/10 text-claude-text hover:bg-claude-text/20 text-xs">填充</button>
          </div>
        )}
      </div>

      {/* 错误弹出菜单 */}
      {popupError && (
        <div className="fixed z-50 bg-white border border-claude-border rounded-lg shadow-xl p-2 min-w-[240px] animate-scale-in"
          style={{ left: popupPos.x - 80, top: popupPos.y + 10 }}
          onMouseEnter={() => {}} onMouseLeave={() => setPopupError(null)}>
          <p className="text-xs text-claude-muted px-3 py-1.5">错误原因：{popupError.reason}</p>
          <p className="text-xs text-blue-600 px-3 py-0.5">建议修改：「{popupError.suggestion}」</p>
          <hr className="border-claude-border my-1" />
          <button onClick={applyErrorSuggestion} className="block w-full text-left px-3 py-1.5 text-sm hover:bg-green-50 hover:text-green-700 rounded-md transition-colors">✓ 自动修改</button>
          <button onClick={ignoreError} className="block w-full text-left px-3 py-1.5 text-sm hover:bg-claude-hover rounded-md transition-colors">忽略此错误</button>
        </div>
      )}

      {/* 标签 */}
      <div className="mt-3 mb-1 flex-shrink-0">
        <div className="flex flex-wrap gap-2 mb-2">
          {tags.map(t => <span key={t} className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs bg-claude-text text-white">{t}<button onClick={() => removeTag(t)} className="hover:opacity-70">&times;</button></span>)}
        </div>
        <div className="relative">
          <input type="text" value={tagInput} onChange={e => { setTagInput(e.target.value); setShowTagSuggestions(true); }}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCustomTag(tagInput); } }}
            onFocus={() => setShowTagSuggestions(true)} onBlur={() => setTimeout(() => setShowTagSuggestions(false), 200)}
            placeholder="输入标签名，回车添加..." className="w-full px-3 py-2 rounded-lg border border-claude-border bg-claude-card text-sm focus:outline-none focus:border-claude-accent" />
          {showTagSuggestions && ft.length > 0 && (
            <div className="absolute top-full left-0 mt-1 bg-white border border-claude-border rounded-lg shadow-lg p-1 z-10 max-h-40 overflow-y-auto w-full">
              {ft.slice(0, 8).map((t: any) => <button key={t.id} onMouseDown={() => addCustomTag(t.name)} className="block w-full text-left px-3 py-1.5 text-sm rounded-md hover:bg-claude-hover">{t.name}</button>)}
            </div>
          )}
        </div>
      </div>
      {cropFile && <ImageCropper file={cropFile} title={cropTarget === 'cover' ? '裁切文章封面' : '裁切正文图片'} initialAspect={cropTarget === 'cover' ? (coverRatio === '4/3' ? 4 / 3 : 16 / 9) : 4 / 3} aspects={[4 / 3, 16 / 9, 1]} onCancel={() => setCropFile(null)} onConfirm={handleCroppedImage} />}
    </div>
  );
}
