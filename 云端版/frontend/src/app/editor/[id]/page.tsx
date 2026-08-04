'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { api, mediaUrl, stripSignedMediaUrls } from '@/lib/api';
import { formatDateTime, formatTime } from '@/lib/date';
import { useAuthStore } from '@/stores/auth';
import { Check, Eye, Globe2, Image as ImageIcon, SlidersHorizontal, Users, Video, X } from 'lucide-react';
import CustomSelect from '@/components/CustomSelect';
import ImageCropper from '@/components/ImageCropper';
import VideoFramePicker, { type VideoCrop } from '@/components/VideoFramePicker';
import ArticleContent from '@/components/ArticleContent';
import ConfirmDialog from '@/components/ConfirmDialog';
import ScheduledDateTimePicker from '@/components/ScheduledDateTimePicker';
import { START_LIVE_TUTORIAL_EVENT } from '@/components/LiveTutorial';
import { buildWritingContext, rewriteByScope, validateStyleReferenceFile } from '@/lib/editor-ai';
import {
  hasOfflineConflict, offlineDraftKey, readOfflineDraft, removeOfflineDraft,
  saveOfflineDraft, updateOfflineSyncStatus, type OfflineDraftData,
  type OfflineDraftRecord, type OfflineSyncStatus,
} from '@/lib/offline-drafts';

interface StyleWork { name: string; desc: string; templateId?: number; }
interface StyleAuthor { name: string; works: StyleWork[]; }
interface StyleTemplate {
  id: number;
  name: string;
  description?: string;
  referenceText?: string;
  styleVector?: string;
  type: 'celebrity' | 'custom';
}
interface RewritePreview {
  styleName: string;
  scope: 'title' | 'body' | 'both';
  originalTitle: string;
  originalContent: string;
  title?: string;
  content?: string;
  failures: string[];
}
interface LocalEditorDraft {
  title: string;
  content: string;
  coverImage: string;
  visibility: string;
  tags: string[];
  savedAt: number;
  publishScope?: string;
  groupIds?: number[];
}

function countArticleCharacters(value: string) {
  return Array.from(value
    .replace(/\[\[(?:image|video):[^\]]+\]\]/gi, '')
    .replace(/\s/g, '')).length;
}

function defaultScheduledTime() {
  const date = new Date(Date.now() + 30 * 60_000);
  date.setSeconds(0, 0);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function minimumScheduledTime() {
  const date = new Date(Math.ceil((Date.now() + 60_000) / 60_000) * 60_000);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function editorSnapshot(data: Pick<LocalEditorDraft, 'title' | 'content' | 'coverImage' | 'visibility' | 'tags'>) {
  return JSON.stringify({
    title: data.title,
    content: data.content,
    coverImage: data.coverImage,
    visibility: data.visibility,
    tags: data.tags,
  });
}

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
  const searchParams = useSearchParams();
  // 从哪个版本进入编辑器就加载哪个版本；0 代表当前版本，正数代表历史快照。
  const { user, isLoggedIn, initialized } = useAuthStore();
  const sourceVersionId = Number(searchParams.get('versionId') || 0);
  const chainArticleId = isNew ? null : Number(p.id);
  const accountId = String(user?.id ?? 'anonymous');
  const localDraftKey = `starwrite:editor-draft:${offlineDraftKey(accountId, String(p.id), sourceVersionId)}`;

  const [title, setTitle] = useState(''); const [content, setContent] = useState('');
  const [coverRatio, setCoverRatio] = useState<'4/3' | '16/9'>('16/9');
  const [coverImage, setCoverImage] = useState('');
  const [visibility, setVisibility] = useState('public');
  const initialGroupId = Number(searchParams.get('groupId') || 0);
  const [publishScope, setPublishScope] = useState(initialGroupId ? 'group' : 'public');
  const [publishGroups, setPublishGroups] = useState<any[]>([]);
  const [continuationArticles, setContinuationArticles] = useState<any[]>([]);
  const [continuationTargetId, setContinuationTargetId] = useState<number | null>(null);
  const [selectedGroupIds, setSelectedGroupIds] = useState<number[]>(initialGroupId ? [initialGroupId] : []);
  const [publishPublic, setPublishPublic] = useState(!initialGroupId);
  const [showPublishTargets, setShowPublishTargets] = useState(false);
  const [showPublishConfirmation, setShowPublishConfirmation] = useState(false);
  const [skipFuturePublishConfirmation, setSkipFuturePublishConfirmation] = useState(false);
  const [publishTiming, setPublishTiming] = useState<'now' | 'scheduled'>('now');
  // Stable server/client initial value; browser time is loaded after hydration.
  const [scheduledAt, setScheduledAt] = useState('');
  const [showScheduledPicker, setShowScheduledPicker] = useState(false);
  const [tags, setTags] = useState<string[]>([]); const [allTags, setAllTags] = useState<any[]>([]);
  const [tagInput, setTagInput] = useState(''); const [showTagSuggestions, setShowTagSuggestions] = useState(false);

  const [aiSuffix, setAiSuffix] = useState('');
  const predictTimerRef = useRef<NodeJS.Timeout | null>(null);
  const predictSequenceRef = useRef(0);
  const [lastPredictText, setLastPredictText] = useState('');
  const [articleHistoryContents, setArticleHistoryContents] = useState<string[]>([]);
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
  const [customName, setCustomName] = useState('');
  const [customReference, setCustomReference] = useState('');
  const [savedCustomTemplateId, setSavedCustomTemplateId] = useState<number | null>(null);
  const [styleTemplates, setStyleTemplates] = useState<StyleTemplate[]>([]);
  const [savingStyleTemplate, setSavingStyleTemplate] = useState(false);
  const [rewritePreview, setRewritePreview] = useState<RewritePreview | null>(null);
  const [renamingStyleTemplate, setRenamingStyleTemplate] = useState<StyleTemplate | null>(null);
  const [styleTemplateNameDraft, setStyleTemplateNameDraft] = useState('');
  const [pendingDeleteStyleTemplate, setPendingDeleteStyleTemplate] = useState<StyleTemplate | null>(null);

  const [contentHistory, setContentHistory] = useState<string[]>([]);
  const [titleHistory, setTitleHistory] = useState<string[]>([]);
  const [autoSaveInterval, setAutoSaveInterval] = useState<number>(30000);
  const autoSaveTimerRef = useRef<NodeJS.Timeout | null>(null);
  const [showAutoSavePanel, setShowAutoSavePanel] = useState(false);
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);
  const [draftReady, setDraftReady] = useState(false);
  const [recoveryDraft, setRecoveryDraft] = useState<LocalEditorDraft | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const lastPersistedSnapshotRef = useRef('');
  const recoveryCheckedRef = useRef('');
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const [autoSaveError, setAutoSaveError] = useState('');
  const [draftId, setDraftId] = useState<number | null>(null);
  const discardingDraftRef = useRef(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [cropTarget, setCropTarget] = useState<'cover' | 'inline'>('cover');
  const [videoFrameSource, setVideoFrameSource] = useState<{ url: string; fileName: string } | null>(null);
  const [loading, setLoading] = useState(false); const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false); const [rewriting, setRewriting] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [syncStatus, setSyncStatus] = useState<OfflineSyncStatus>('local_only');
  const [syncConflict, setSyncConflict] = useState<{
    cloud: any;
    local: OfflineDraftData;
    record: OfflineDraftRecord;
  } | null>(null);
  const baseUpdatedAtRef = useRef<string | null>(null);

  // 纠错
  const [grammarErrors, setGrammarErrors] = useState<{ start: number; end: number; reason: string; suggestion: string }[]>([]);
  const [grammarMode, setGrammarMode] = useState<'off' | 'on'>('off');
  const [checkingGrammar, setCheckingGrammar] = useState(false);
  const [popupError, setPopupError] = useState<{ start: number; end: number; reason: string; suggestion: string } | null>(null);
  const [popupPos, setPopupPos] = useState({ x: 0, y: 0 });
  const [selectionRange, setSelectionRange] = useState<{ start: number; end: number } | null>(null);
  const [wordGoal, setWordGoal] = useState(1000);
  const [wordGoalInput, setWordGoalInput] = useState('1000');
  const [wordCountMode, setWordCountMode] = useState<'total' | 'goal' | 'off'>('total');
  const [showWordGoalDialog, setShowWordGoalDialog] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);
  const [publishNotice, setPublishNotice] = useState('');
  const [editorNotice, setEditorNotice] = useState<{ title: string; message: string } | null>(null);
  const [pendingNavigation, setPendingNavigation] = useState<string | null>(null);
  const [navigationBusy, setNavigationBusy] = useState(false);
  const [historyMode, setHistoryMode] = useState(false);
  const [sourceIsPublished, setSourceIsPublished] = useState(false);
  const [draftVersions, setDraftVersions] = useState<any[]>([]);
  const [showDraftVersionDialog, setShowDraftVersionDialog] = useState(false);
  // 草稿可只保存正在编辑的版本，也可复制用户勾选的多个版本并赋予合集总名称。
  const [draftSaveMode, setDraftSaveMode] = useState<'current' | 'versions'>('current');
  const [draftCollectionName, setDraftCollectionName] = useState('');
  const [selectedDraftVersionIds, setSelectedDraftVersionIds] = useState<number[]>([]);
  const contentDivRef = useRef<HTMLDivElement>(null);
  const grammarOverlayRef = useRef<HTMLDivElement>(null);
  const popupCloseTimerRef = useRef<NodeJS.Timeout | null>(null);

  const makeOfflineRecord = useCallback((status: OfflineSyncStatus, error?: string): OfflineDraftRecord => ({
    key: localDraftKey,
    accountId,
    articleId: draftId ?? chainArticleId,
    sourceVersionId,
    baseUpdatedAt: baseUpdatedAtRef.current,
    data: { title, content, coverImage, visibility, publishScope, groupIds: selectedGroupIds, tags },
    savedAt: Date.now(),
    status,
    error,
  }), [accountId, chainArticleId, content, coverImage, draftId, localDraftKey, publishScope, selectedGroupIds, sourceVersionId, tags, title, visibility]);

  useEffect(() => {
    setScheduledAt(defaultScheduledTime());
    const savedGoal = Number(localStorage.getItem('starwrite:word-goal'));
    if (Number.isFinite(savedGoal) && savedGoal > 0) {
      setWordGoal(savedGoal);
      setWordGoalInput(String(savedGoal));
    }
    const savedCountMode = localStorage.getItem('starwrite:word-count-mode');
    setWordCountMode(savedCountMode === 'goal' || savedCountMode === 'off' ? savedCountMode : 'total');
    const savedAutoSaveInterval = Number(localStorage.getItem('starwrite:auto-save-interval'));
    if (Number.isFinite(savedAutoSaveInterval) && savedAutoSaveInterval >= 0) setAutoSaveInterval(savedAutoSaveInterval);
    return () => document.body.classList.remove('focus-writing');
  }, []);

  useEffect(() => {
    if (!initialized || !isLoggedIn || !isNew || recoveryCheckedRef.current === localDraftKey) return;
    recoveryCheckedRef.current = localDraftKey;
    const blankSnapshot = editorSnapshot({ title: '', content: '', coverImage: '', visibility: 'public', tags: [] });
    lastPersistedSnapshotRef.current = blankSnapshot;
    try {
      const local = JSON.parse(localStorage.getItem(localDraftKey) || 'null') as LocalEditorDraft | null;
      if (local && (local.title?.trim() || local.content?.trim())) setRecoveryDraft(local);
    } catch { /* ignore a malformed local recovery draft */ }
    void readOfflineDraft(localDraftKey).then(record => {
      if (!record || (!record.data.title.trim() && !record.data.content.trim())) return;
      setRecoveryDraft({ ...record.data, savedAt: record.savedAt });
      setSyncStatus(record.status);
    }).catch(() => { /* IndexedDB can be unavailable in private browsing */ });
    setDraftReady(true);
  }, [initialized, isLoggedIn, isNew, localDraftKey]);

  const restoreRecoveryDraft = useCallback(() => {
    if (!recoveryDraft) return;
    setTitle(recoveryDraft.title || '');
    setContent(recoveryDraft.content || '');
    setCoverImage(recoveryDraft.coverImage || '');
    setVisibility(recoveryDraft.visibility || 'public');
    setTags(Array.isArray(recoveryDraft.tags) ? recoveryDraft.tags : []);
    setPublishScope(recoveryDraft.publishScope || 'public');
    setSelectedGroupIds(Array.isArray(recoveryDraft.groupIds) ? recoveryDraft.groupIds : []);
    setRecoveryDraft(null);
    setSaved(false);
  }, [recoveryDraft]);

  const discardRecoveryDraft = useCallback(async () => {
    try { localStorage.removeItem(localDraftKey); } catch { /* browser storage may be unavailable */ }
    await removeOfflineDraft(localDraftKey).catch(() => {});
    setRecoveryDraft(null);
  }, [localDraftKey]);

  useEffect(() => {
    if (!recoveryDraft) return;
    const restoreForTutorial = () => restoreRecoveryDraft();
    if (document.documentElement.classList.contains('live-tutorial-active')) restoreForTutorial();
    window.addEventListener(START_LIVE_TUTORIAL_EVENT, restoreForTutorial);
    return () => window.removeEventListener(START_LIVE_TUTORIAL_EVENT, restoreForTutorial);
  }, [recoveryDraft, restoreRecoveryDraft]);

  useEffect(() => {
    document.body.classList.toggle('focus-writing', focusMode);
  }, [focusMode]);

  useEffect(() => {
    if (!showWordGoalDialog) return;
    const closeWithKeyboard = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowWordGoalDialog(false);
    };
    document.addEventListener('keydown', closeWithKeyboard);
    return () => document.removeEventListener('keydown', closeWithKeyboard);
  }, [showWordGoalDialog]);

  useEffect(() => {
    if (!draftReady || recoveryDraft) return;
    const snapshot = editorSnapshot({ title, content, coverImage, visibility, tags });
    setHasUnsavedChanges(snapshot !== lastPersistedSnapshotRef.current);
    if (!title.trim() && !content.trim() && !coverImage && tags.length === 0) return;
    const local: LocalEditorDraft = { title, content, coverImage, visibility, tags, savedAt: Date.now() };
    try { localStorage.setItem(localDraftKey, JSON.stringify(local)); } catch { /* browser storage may be unavailable */ }
    const nextStatus: OfflineSyncStatus = isOffline ? 'pending' : 'local_only';
    setSyncStatus(nextStatus);
    const indexedDbTimer = window.setTimeout(() => {
      if (discardingDraftRef.current) return;
      void saveOfflineDraft(makeOfflineRecord(nextStatus), isOffline).catch(() => {
        setAutoSaveError('本机草稿存储失败，请检查浏览器存储权限');
      });
    }, 220);
    return () => window.clearTimeout(indexedDbTimer);
  }, [content, coverImage, draftReady, isOffline, localDraftKey, makeOfflineRecord, recoveryDraft, tags, title, visibility]);

  useEffect(() => {
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      if (!hasUnsavedChanges) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warnBeforeLeaving);
    return () => window.removeEventListener('beforeunload', warnBeforeLeaving);
  }, [hasUnsavedChanges]);

  useEffect(() => {
    const interceptInternalNavigation = (event: MouseEvent) => {
      if (!hasUnsavedChanges || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as HTMLElement | null)?.closest('a[href]') as HTMLAnchorElement | null;
      if (!anchor || anchor.target === '_blank' || anchor.hasAttribute('download')) return;
      const destination = new URL(anchor.href, window.location.href);
      if (destination.origin !== window.location.origin || destination.href === window.location.href) return;
      if (destination.hash && destination.pathname === window.location.pathname && destination.search === window.location.search) return;
      event.preventDefault();
      event.stopPropagation();
      setPendingNavigation(destination.pathname + destination.search + destination.hash);
    };
    document.addEventListener('click', interceptInternalNavigation, true);
    return () => document.removeEventListener('click', interceptInternalNavigation, true);
  }, [hasUnsavedChanges]);

  function closeStyleMenu() {
    clearTimeout(closeStyleTimerRef.current || undefined);
    closeStyleTimerRef.current = setTimeout(() => {
      setStyleMenuOpen(false); setHoveredAuthor(null); setHoveredWork(null);
      setHoveredScope(null); setShowCustomPanel(false);
    }, 200);
  }
  function keepStyleMenuOpen() {
    clearTimeout(closeStyleTimerRef.current || undefined);
    if (window.matchMedia('(hover:hover) and (pointer:fine)').matches) setStyleMenuOpen(true);
  }
  const loadArticle = useCallback(async (id: number) => {
    setLoading(true);
    try {
      const current = await api.getArticle(id);
      current.content = stripSignedMediaUrls(current.content);
      current.coverImage = stripSignedMediaUrls(current.coverImage);
      current.historyContent = stripSignedMediaUrls(current.historyContent);
      current.historyCoverImage = stripSignedMediaUrls(current.historyCoverImage);
      baseUpdatedAtRef.current = current.updatedAt || null;
      const versionItems = (await api.getArticleVersions(id)).map((item:any) => ({
        ...item,
        content: stripSignedMediaUrls(item.content),
        coverImage: stripSignedMediaUrls(item.coverImage),
        historyContent: stripSignedMediaUrls(item.historyContent),
        historyCoverImage: stripSignedMediaUrls(item.historyCoverImage),
      }));
      setDraftVersions(versionItems.filter((item:any) => Number(item.versionId) >= 0));
      setSelectedDraftVersionIds([sourceVersionId >= 0 ? sourceVersionId : 0]);
      setDraftCollectionName((current.historyTitle || current.title || '') + ' · 草稿');
      setSourceIsPublished(current.status === 'published');
      let a = current;
      if (sourceVersionId !== 0) {
        a = versionItems.find((item:any) => Number(item.versionId) === sourceVersionId) || current;
      }
      setTitle(a.title); setContent(a.content); setCoverImage(a.coverImage || '');
      setVisibility(a.visibility || current.visibility);
      setDraftId(current.status === 'draft' && sourceVersionId === 0 ? current.id : null);
      setPublishScope(current.publishScope || 'public');
      setPublishPublic((current.publishScope || 'public') === 'public');
      setSelectedGroupIds((current.groupIds || []).map(Number));
      setContentHistory([a.content]); setTitleHistory([a.title]);
      setArticleHistoryContents(versionItems.map((item:any) => String(item.content || '')).filter(Boolean));
      const aTags = await api.getArticleTags(id);
      const tagNames = aTags.map((t: any) => t.name);
      setTags(tagNames);
      const serverSnapshot = editorSnapshot({
        title: a.title,
        content: a.content,
        coverImage: a.coverImage || '',
        visibility: a.visibility || current.visibility,
        tags: tagNames,
      });
      lastPersistedSnapshotRef.current = serverSnapshot;
      if (recoveryCheckedRef.current !== localDraftKey) {
        recoveryCheckedRef.current = localDraftKey;
        try {
          const local = JSON.parse(localStorage.getItem(localDraftKey) || 'null') as LocalEditorDraft | null;
          if (local && editorSnapshot(local) !== serverSnapshot && (local.title?.trim() || local.content?.trim())) {
            setRecoveryDraft(local);
          }
        } catch { /* ignore a malformed local recovery draft */ }
        try {
          const indexedDraft = await readOfflineDraft(localDraftKey);
          if (indexedDraft && editorSnapshot(indexedDraft.data) !== serverSnapshot
              && (indexedDraft.data.title.trim() || indexedDraft.data.content.trim())) {
            setRecoveryDraft({ ...indexedDraft.data, savedAt: indexedDraft.savedAt });
            setSyncStatus(indexedDraft.status);
          }
        } catch { /* IndexedDB can be unavailable */ }
      }
      setDraftReady(true);
    } catch (e: any) {
      let restoredOfflineDraft = false;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        try {
          const indexedDraft = await readOfflineDraft(localDraftKey).catch(() => null);
          const local = indexedDraft
            ? ({ ...indexedDraft.data, savedAt: indexedDraft.savedAt } as LocalEditorDraft)
            : JSON.parse(localStorage.getItem(localDraftKey) || 'null') as LocalEditorDraft | null;
          if (local && (local.title?.trim() || local.content?.trim())) {
            setTitle(local.title || ''); setContent(local.content || ''); setCoverImage(local.coverImage || '');
            setVisibility(local.visibility || 'public'); setTags(Array.isArray(local.tags) ? local.tags : []);
            setPublishScope(local.publishScope || 'public');
            setSelectedGroupIds(Array.isArray(local.groupIds) ? local.groupIds : []);
            lastPersistedSnapshotRef.current = '';
            setRecoveryDraft(null); setDraftReady(true); setHasUnsavedChanges(true);
            setPublishNotice('当前处于离线模式，已恢复本机稿；联网后将自动同步云端。');
            restoredOfflineDraft = true;
          }
        } catch { /* malformed or unavailable local draft */ }
      }
      if (!restoredOfflineDraft) setPublishNotice('文章加载失败：' + (e?.message || '请检查网络后重试'));
    } finally { setLoading(false); }
  }, [localDraftKey, sourceVersionId]);

  useEffect(() => {
    if (!initialized) return;
    if (!isLoggedIn) { r.push('/login'); return; }
    if (navigator.onLine) {
      api.getTags().then(setAllTags).catch(() => {});
      api.getGroups().then(items => setPublishGroups(items.filter((item:any) => item.status === 'active'))).catch(() => {});
      api.getStyleTemplates().then(setStyleTemplates).catch(() => {});
    }
    if (!isNew && p.id) void loadArticle(Number(p.id));
  }, [initialized, isLoggedIn, isNew, loadArticle, p.id, r]);

  useEffect(() => {
    if (!initialized || !isLoggedIn || !user?.id || !navigator.onLine) return;
    api.getUserArticles(user.id, 1, 100, 'published').then(result => {
      const items = (result.records || []).filter((item: any) => Number(item.id) !== chainArticleId);
      setContinuationArticles(items);
      setContinuationTargetId(current => current || (items[0]?.id ? Number(items[0].id) : null));
    }).catch(() => setPublishNotice('连续版本候选暂时无法加载，当前文章仍可继续编辑和保存。'));
  }, [chainArticleId, initialized, isLoggedIn, user?.id]);

  const keepWritingTailVisible = useCallback((raiseEditor = false) => {
    window.requestAnimationFrame(() => {
      const textarea = textareaRef.current;
      if (!textarea) return;

      if (textarea.selectionEnd === textarea.value.length) {
        textarea.scrollTop = Math.max(0, textarea.scrollHeight - textarea.clientHeight);
        if (grammarOverlayRef.current) {
          grammarOverlayRef.current.scrollTop = textarea.scrollTop;
          grammarOverlayRef.current.scrollLeft = textarea.scrollLeft;
        }
      }

      if (!raiseEditor || document.activeElement !== textarea || !window.matchMedia('(max-width: 640px)').matches) return;
      const visualHeight = window.visualViewport?.height || window.innerHeight;
      const editorTop = contentDivRef.current?.getBoundingClientRect().top;
      if (editorTop === undefined || (editorTop >= 8 && editorTop <= visualHeight * 0.24)) return;
      window.scrollBy({ top: editorTop - 12, behavior: 'smooth' });
    });
  }, []);

  useEffect(() => {
    if (!aiSuffix) return;
    keepWritingTailVisible(true);
  }, [aiSuffix, keepWritingTailVisible]);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const handleViewportResize = () => keepWritingTailVisible(true);
    viewport.addEventListener('resize', handleViewportResize);
    return () => viewport.removeEventListener('resize', handleViewportResize);
  }, [keepWritingTailVisible]);

  const handleContentChange = useCallback((val: string) => {
    setContent(val); setGrammarErrors([]); setSaved(false);
    keepWritingTailVisible(false);
    if (predictTimerRef.current) clearTimeout(predictTimerRef.current);
    const sequence = ++predictSequenceRef.current;
    const meaningfulText = val.replace(/\[\[(?:image|video):[^\]]+\]\]/gi, '').trim();
    if (meaningfulText.length < 6 || val === lastPredictText) { setAiSuffix(''); return; }
    predictTimerRef.current = setTimeout(async () => {
      try {
        const fullContext = buildWritingContext(title, articleHistoryContents, val);
        const result = await api.predictNext(fullContext);
        if (sequence === predictSequenceRef.current && result && !result.includes('undefined') && !result.includes('null')) {
          setAiSuffix(result); setLastPredictText(val);
        }
      } catch {
        if (sequence === predictSequenceRef.current) setAiSuffix('');
      }
    }, 650);
  }, [articleHistoryContents, keepWritingTailVisible, lastPredictText, title]);

  const acceptPrediction = () => {
    if (aiSuffix && textareaRef.current) {
      const nc = content + aiSuffix;
      setContentHistory(previous => [...previous, content]);
      setContent(nc); setAiSuffix('');
      setTimeout(() => {
        const t = textareaRef.current!;
        t.value = nc; t.focus(); t.selectionStart = t.selectionEnd = nc.length;
        keepWritingTailVisible(true);
      }, 0);
    }
  };

  // ====== 风格改写 ======
  const showEditorNotice = useCallback((titleText: string, message: string) => setEditorNotice({ title: titleText, message }), []);

  const previewStyle = async (work: StyleWork, scope: 'title' | 'body' | 'both', authorName: string) => {
    const rewriteTitle = (scope === 'title' || scope === 'both') && Boolean(title.trim());
    const rewriteBody = (scope === 'body' || scope === 'both') && Boolean(content.trim());
    if (!rewriteTitle && !rewriteBody) return showEditorNotice('无法开始改写', '所选改写范围没有可改写内容。请先填写标题或正文。');
    setStyleMenuOpen(false); setHoveredAuthor(null); setHoveredWork(null); setHoveredScope(null);
    setRewriting(true);
    try {
      const result = await rewriteByScope({
        scope, title, content,
        rewrite: value => api.rewriteStyle(value, authorName + '·' + work.name, work.desc),
      });
      if (result.title === undefined && result.content === undefined) {
        return showEditorNotice('AI 改写失败', `${result.failures.join('、') || '内容'}改写失败，请稍后重试。原文没有被修改。`);
      }
      setRewritePreview({
        styleName: authorName === '我的预设' ? work.name : `${authorName} · ${work.name}`,
        scope,
        originalTitle: title,
        originalContent: content,
        title: result.title,
        content: result.content,
        failures: result.failures,
      });
    } catch (error: any) {
      showEditorNotice('AI 改写失败', `${error?.message || '改写失败，请稍后重试'}。原文没有被修改。`);
    } finally { setRewriting(false); }
  };

  const handleCustomStyle = async () => {
    let text = customText;
    if (customFile) {
      const validationError = validateStyleReferenceFile(customFile);
      if (validationError) return showEditorNotice('无法读取风格文件', validationError);
      try { text = await customFile.text(); } catch { return showEditorNotice('无法读取风格文件', '文件读取失败，请确认文件编码为 UTF-8。'); }
    }
    if (!text.trim()) return showEditorNotice('缺少参考文本', '请粘贴文本或上传非空文件。');
    if (text.length > 100000) return showEditorNotice('参考文本过长', '文风参考文本不能超过 100000 个字符。');
    setAnalyzingCustom(true);
    try {
      const analysis = await api.analyzeStyle(text);
      setCustomAnalysis(analysis);
      setCustomReference(text);
      setSavedCustomTemplateId(null);
      if (!customName.trim() && customFile?.name) setCustomName(customFile.name.replace(/\.(txt|md)$/i, ''));
    } catch (error: any) {
      showEditorNotice('文风分析失败', error?.message || '文风分析失败，请稍后重试。');
    } finally { setAnalyzingCustom(false); }
  };

  const saveCustomStyle = async () => {
    if (!customAnalysis) return showEditorNotice('尚未分析风格', '请先分析参考文本。');
    if (!customName.trim()) return showEditorNotice('预设名称为空', '请给这个长期预设起一个名称。');
    setSavingStyleTemplate(true);
    try {
      const created = await api.createStyleTemplate({
        name: customName.trim(),
        description: customAnalysis,
        referenceText: customReference,
        styleVector: null,
        type: 'custom',
      }) as StyleTemplate;
      setStyleTemplates(previous => [...previous, created]);
      setSavedCustomTemplateId(created.id);
    } catch (error: any) {
      showEditorNotice('预设保存失败', error?.message || '预设保存失败，请稍后重试。');
    } finally {
      setSavingStyleTemplate(false);
    }
  };

  const applyCustom = async (scope: 'title' | 'body' | 'both') => {
    if (!customAnalysis || rewriting) return;
    if (!savedCustomTemplateId) return showEditorNotice('请先保存预设', '自定义风格需要先命名并保存为长期预设，之后才能用于改写。');
    setShowCustomPanel(false);
    await previewStyle({ name: customName.trim(), desc: customAnalysis, templateId: savedCustomTemplateId }, scope, '我的预设');
  };

  const renameStyleTemplate = (templateId: number) => {
    const template = styleTemplates.find(item => item.id === templateId);
    if (!template) return;
    setStyleTemplateNameDraft(template.name);
    setRenamingStyleTemplate(template);
  };

  const confirmRenameStyleTemplate = async () => {
    const template = renamingStyleTemplate;
    if (!template) return;
    const name = styleTemplateNameDraft.trim();
    if (!name) return showEditorNotice('预设名称为空', '请输入新的预设名称。');
    if (name === template.name) { setRenamingStyleTemplate(null); return; }
    try {
      const updated = await api.updateStyleTemplate(template.id, { ...template, name }) as StyleTemplate;
      setStyleTemplates(items => items.map(item => item.id === template.id ? updated : item));
      setRenamingStyleTemplate(null);
    } catch (error: any) {
      showEditorNotice('重命名失败', error?.message || '预设重命名失败，请稍后重试。');
    }
  };

  const deleteStyleTemplate = (templateId: number) => {
    const template = styleTemplates.find(item => item.id === templateId);
    if (template) setPendingDeleteStyleTemplate(template);
  };

  const confirmDeleteStyleTemplate = async () => {
    const template = pendingDeleteStyleTemplate;
    if (!template) return;
    try {
      await api.deleteStyleTemplate(template.id);
      setStyleTemplates(items => items.filter(item => item.id !== template.id));
      setHoveredWork(null); setHoveredScope(null);
      setPendingDeleteStyleTemplate(null);
    } catch (error: any) {
      showEditorNotice('删除失败', error?.message || '长期预设删除失败，请稍后重试。');
    }
  };

  const confirmRewrite = () => {
    if (!rewritePreview) return;
    if (rewritePreview.title !== undefined) {
      setTitleHistory(previous => [...previous, rewritePreview.originalTitle]);
      setTitle(rewritePreview.title);
    }
    if (rewritePreview.content !== undefined) {
      setContentHistory(previous => [...previous, rewritePreview.originalContent]);
      setContent(rewritePreview.content);
    }
    setRewritePreview(null);
    setSaved(false);
  };

  // ====== 纠错：红色波浪线 ======
  const handleGrammarCheck = async () => {
    if (!content) return showEditorNotice('无法开始纠错', '请先填写正文内容。');
    if (grammarMode === 'on') { setGrammarMode('off'); setGrammarErrors([]); setPopupError(null); return; }
    setCheckingGrammar(true);
    try {
      const textToCheck = selectionRange ? content.substring(selectionRange.start, selectionRange.end) : content;
      const result = await api.correctGrammar(textToCheck);
      const rawErrors = result?.errors || [];
      // 将后端返回的错误转为带位置信息的错误
      const searchPositions = new Map<string, number>();
      const positionedErrors = rawErrors
        .map((e: { original: string; corrected: string; reason: string }) => {
          const rangeStart = selectionRange?.start || 0;
          const rangeEnd = selectionRange?.end ?? content.length;
          const from = Math.max(rangeStart, searchPositions.get(e.original) ?? rangeStart);
          const idx = content.indexOf(e.original, from);
          if (idx < 0 || idx + e.original.length > rangeEnd) return null;
          searchPositions.set(e.original, idx + e.original.length);
          return { start: idx, end: idx + e.original.length, reason: e.reason, suggestion: e.corrected };
        })
        .filter(Boolean) as { start: number; end: number; reason: string; suggestion: string }[];
      setGrammarErrors(positionedErrors);
      setGrammarMode('on');
      if (positionedErrors.length === 0) {
        showEditorNotice('检查完成', '未发现明显的语法错误。');
        setGrammarMode('off');
      }
    } catch (e: any) {
      showEditorNotice('纠错失败', e.message || '请稍后重试。');
    } finally { setCheckingGrammar(false); }
  };

  const handleErrorEnter = (err: { start: number; end: number; reason: string; suggestion: string }, point: { clientX: number; clientY: number }) => {
    if (popupCloseTimerRef.current) clearTimeout(popupCloseTimerRef.current);
    setPopupError(err);
    setPopupPos({
      x: Math.min(Math.max(12, point.clientX - 80), window.innerWidth - 292),
      y: Math.min(point.clientY + 12, window.innerHeight - 190),
    });
  };

  const schedulePopupClose = () => {
    if (popupCloseTimerRef.current) clearTimeout(popupCloseTimerRef.current);
    popupCloseTimerRef.current = setTimeout(() => setPopupError(null), 260);
  };

  const applyErrorSuggestion = () => {
    if (!popupError) return;
    const next = content.substring(0, popupError.start) + popupError.suggestion + content.substring(popupError.end);
    const delta = popupError.suggestion.length - (popupError.end - popupError.start);
    setContentHistory(p => [...p, content]);
    setContent(next);
    setGrammarErrors(errors => errors.flatMap(error => {
      if (error.start === popupError.start && error.end === popupError.end) return [];
      if (error.start >= popupError.end) return [{ ...error, start: error.start + delta, end: error.end + delta }];
      return [error];
    }));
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

  const resolveTagIds = useCallback(async (names: string[]): Promise<number[]> => {
    if (!names.length) return [];
    const all = await api.getTags();
    const tagMap = new Map(all.map((tag: any) => [tag.name, tag.id]));
    return names.map(name => tagMap.get(name)).filter(Boolean);
  }, []);

  const handleSaveDraft = useCallback(async (isAuto = false): Promise<boolean> => {
    if (discardingDraftRef.current || saving) return false;
    if (!title.trim() && !content.trim() && !coverImage && tags.length === 0) {
      if (!isAuto) showEditorNotice('当前没有可保存内容', '输入标题、正文，或添加封面和标签后即可保存草稿。');
      return false;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setIsOffline(true); setAutoSaveError(''); setSaved(true); setSyncStatus('pending');
      try {
        await saveOfflineDraft(makeOfflineRecord('pending'), true);
      } catch {
        setSyncStatus('failed');
        setAutoSaveError('本机离线队列保存失败');
        return false;
      }
      if (!isAuto) showEditorNotice('已保存在本机', '当前处于离线模式，恢复联网后会自动同步到云端草稿。');
      return true;
    }
    if (!isAuto && !isNew && sourceIsPublished && chainArticleId) {
      setShowDraftVersionDialog(true);
      return false;
    }
    setSaving(true);
    setSyncStatus('syncing');
    try {
      const tagIds = await resolveTagIds(tags);
      const data = { title, content, coverImage, visibility, publishScope, groupIds: selectedGroupIds, status: 'draft', tagIds };
      if (chainArticleId && baseUpdatedAtRef.current) {
        const cloud = await api.getArticle(chainArticleId);
        if (hasOfflineConflict(baseUpdatedAtRef.current, cloud.updatedAt, makeOfflineRecord('pending').data, cloud)) {
          const record = makeOfflineRecord('conflict');
          await saveOfflineDraft(record, true);
          setSyncStatus('conflict');
          setSyncConflict({ cloud, local: record.data, record });
          return false;
        }
      }
      let savedArticle:any;
      if (draftId) savedArticle = await api.updateArticle(draftId, data);
      else { savedArticle = await api.createArticle(data); setDraftId(savedArticle.id); }
      baseUpdatedAtRef.current = savedArticle?.updatedAt || baseUpdatedAtRef.current;
      lastPersistedSnapshotRef.current = editorSnapshot({ title, content, coverImage, visibility, tags });
      setHasUnsavedChanges(false);
      setLastSavedAt(Date.now());
      setAutoSaveError('');
      setSaved(true);
      setSyncStatus('synced');
      try { localStorage.removeItem(localDraftKey); } catch { /* browser storage may be unavailable */ }
      await removeOfflineDraft(localDraftKey).catch(() => {});
      return true;
    } catch (e: any) {
      setAutoSaveError(e?.message || '自动保存失败');
      setSyncStatus('failed');
      await saveOfflineDraft(makeOfflineRecord('failed', e?.message || '云端同步失败'), true).catch(() => {});
      if (!isAuto) showEditorNotice('草稿保存失败', e.message || '云端保存失败，本机恢复稿仍已保留。');
      return false;
    } finally { setSaving(false); }
  }, [chainArticleId, content, coverImage, draftId, isNew, localDraftKey, makeOfflineRecord, publishScope, resolveTagIds, saving, selectedGroupIds, showEditorNotice, sourceIsPublished, tags, title, visibility]);

  useEffect(() => {
    if (autoSaveInterval <= 0 || !draftReady || saving || isOffline) return;
    autoSaveTimerRef.current = setInterval(() => { void handleSaveDraft(true); }, autoSaveInterval);
    return () => { if (autoSaveTimerRef.current) clearInterval(autoSaveTimerRef.current); };
  }, [autoSaveInterval, draftReady, handleSaveDraft, isOffline, saving]);

  useEffect(() => {
    const updateOfflineState = () => setIsOffline(!navigator.onLine);
    const syncRecoveredDraft = () => {
      setIsOffline(false);
      if (draftReady && hasUnsavedChanges) {
        void handleSaveDraft(true).then(synced => {
          if (synced) setPublishNotice('网络已恢复，本机稿已同步到云端。');
        });
      }
    };
    updateOfflineState();
    window.addEventListener('offline', updateOfflineState);
    window.addEventListener('online', syncRecoveredDraft);
    return () => {
      window.removeEventListener('offline', updateOfflineState);
      window.removeEventListener('online', syncRecoveredDraft);
    };
  }, [draftReady, handleSaveDraft, hasUnsavedChanges]);

  const chooseConflictVersion = async (choice: 'local'|'cloud'|'both') => {
    if (!syncConflict || saving) return;
    setSaving(true);
    setSyncStatus('syncing');
    try {
      if (choice === 'cloud') {
        const cloud = syncConflict.cloud;
        setTitle(cloud.title || ''); setContent(cloud.content || ''); setCoverImage(cloud.coverImage || '');
        setVisibility(cloud.visibility || 'public'); setPublishScope(cloud.publishScope || 'public');
        setSelectedGroupIds((cloud.groupIds || []).map(Number)); setTags(cloud.tags || []);
        baseUpdatedAtRef.current = cloud.updatedAt || null;
        lastPersistedSnapshotRef.current = editorSnapshot({
          title: cloud.title || '', content: cloud.content || '', coverImage: cloud.coverImage || '',
          visibility: cloud.visibility || 'public', tags: cloud.tags || [],
        });
      } else {
        const tagIds = await resolveTagIds(syncConflict.local.tags);
        const data = { ...syncConflict.local, status: choice === 'local' ? syncConflict.cloud.status : 'draft', tagIds };
        const savedArticle = choice === 'local'
          ? await api.updateArticle(Number(syncConflict.cloud.id), data)
          : await api.createArticle({ ...data, status: 'draft' });
        setDraftId(Number(savedArticle.id));
        baseUpdatedAtRef.current = savedArticle.updatedAt || null;
        setLastSavedAt(Date.now());
      }
      await removeOfflineDraft(syncConflict.record.key);
      setSyncConflict(null);
      setHasUnsavedChanges(false);
      setAutoSaveError('');
      setSaved(true);
      setSyncStatus('synced');
    } catch (error:any) {
      setSyncStatus('failed');
      setAutoSaveError(error.message || '冲突处理失败');
      await updateOfflineSyncStatus(syncConflict.record.key, 'failed', error.message).catch(() => {});
    } finally {
      setSaving(false);
    }
  };

  async function submitDraftChoice() {
    if (!chainArticleId) return;
    if (draftSaveMode === 'versions' && selectedDraftVersionIds.length === 0) return showEditorNotice('尚未选择版本', '请至少选择一个要保存的版本。');
    if (draftSaveMode === 'versions' && !draftCollectionName.trim()) return showEditorNotice('缺少合集名称', '请填写草稿合集总名称。');
    setSaving(true);
    try {
      const tagIds = await resolveTagIds(tags);
      const result:any = draftSaveMode === 'current'
        ? await api.createArticle({ title, content, coverImage, visibility, publishScope, groupIds:selectedGroupIds, status:'draft', tagIds })
        : await api.createDraftCollection(chainArticleId, {
            collectionName:draftCollectionName.trim(), versionIds:selectedDraftVersionIds,
            editedVersionId:sourceVersionId, title, content, coverImage, visibility, tagIds,
          });
      setDraftId(result.id); setShowDraftVersionDialog(false); setSaved(true);
      lastPersistedSnapshotRef.current = editorSnapshot({ title, content, coverImage, visibility, tags });
      setHasUnsavedChanges(false); setLastSavedAt(Date.now()); setAutoSaveError('');
      try { localStorage.removeItem(localDraftKey); } catch { /* browser storage may be unavailable */ }
      await removeOfflineDraft(localDraftKey).catch(() => {});
      if (pendingNavigation) {
        const destination = pendingNavigation;
        setPendingNavigation(null);
        r.push(destination);
      }
    } catch (e:any) { showEditorNotice('草稿保存失败', e.message || '请稍后重试。'); } finally { setSaving(false); }
  }

  function handlePublish() {
    if (!title || !content) { setPublishNotice('请先填写文章标题和正文，再选择发布位置。'); return; }
    if (historyMode && !sourceIsPublished && !continuationTargetId && continuationArticles[0]?.id) {
      setContinuationTargetId(Number(continuationArticles[0].id));
    }
    setShowPublishTargets(true);
  }

  function requestPublishConfirmation() {
    if (!publishPublic && selectedGroupIds.length === 0) {
      setPublishNotice('请至少选择公共频道或一个群组。');
      return;
    }
    if (historyMode && !sourceIsPublished && !continuationTargetId) {
      setPublishNotice('请选择要接续的已有作品。');
      return;
    }
    if (publishTiming === 'scheduled') {
      const time = new Date(scheduledAt).getTime();
      if (!scheduledAt || !Number.isFinite(time) || time < Date.now() + 60_000) {
        setPublishNotice('定时发布时间至少应晚于当前时间 1 分钟。');
        return;
      }
    }
    let skipReminder = false;
    try { skipReminder = localStorage.getItem('starwrite:skip-publish-mode-confirmation') === '1'; } catch { /* ignore storage failures */ }
    if (skipReminder) {
      publishNow();
      return;
    }
    setSkipFuturePublishConfirmation(false);
    setShowPublishTargets(false);
    setShowPublishConfirmation(true);
  }

  function confirmPublishMode() {
    if (skipFuturePublishConfirmation) {
      try { localStorage.setItem('starwrite:skip-publish-mode-confirmation', '1'); } catch { /* ignore storage failures */ }
    }
    publishNow();
  }

  async function publishNow() {
    if (!publishPublic && selectedGroupIds.length === 0) { setPublishNotice('请至少选择公共频道或一个群组。'); return; }
    setShowPublishConfirmation(false);
    setSaving(true);
    try {
      const tagIds = await resolveTagIds(tags);
      const nextScope=publishPublic ? 'public' : 'group';
      setPublishScope(nextScope);
      const isScheduled = publishTiming === 'scheduled';
      const continuationId = sourceIsPublished && chainArticleId ? chainArticleId : continuationTargetId;
      const data = {
        title, content, coverImage, visibility, publishScope:nextScope, groupIds:selectedGroupIds,
        status: isScheduled ? 'scheduled' : 'published',
        scheduledAt: isScheduled ? `${scheduledAt}:00` : null,
        tagIds, historyMode: historyMode && Boolean(continuationId),
      };
      if (historyMode && continuationId) {
        await api.updateArticle(continuationId, data);
        if (draftId && draftId !== continuationId) {
          try { await api.deleteArticle(draftId); } catch { /* published version is already safe; stale draft can remain */ }
        }
      } else if (draftId) {
        await api.updateArticle(draftId, { ...data, historyMode:false });
      } else {
        const r2 = await api.createArticle({ ...data, historyMode:false }); setDraftId(r2.id);
      }
      setShowPublishTargets(false);
      try { localStorage.removeItem(localDraftKey); } catch { /* ignore storage failures */ }
      setHasUnsavedChanges(false);
      r.push(isScheduled ? '/my' : '/');
    } catch (e: any) { setPublishNotice('发布失败：' + e.message); } finally { setSaving(false); }
  }

  async function saveBeforeNavigation() {
    if (!pendingNavigation) return;
    setNavigationBusy(true);
    const destination = pendingNavigation;
    const savedToCloud = await handleSaveDraft(false);
    setNavigationBusy(false);
    if (!savedToCloud) return;
    setPendingNavigation(null);
    setHasUnsavedChanges(false);
    r.push(destination);
  }

  async function discardChangesBeforeNavigation() {
    if (!pendingNavigation) return;
    discardingDraftRef.current = true;
    setNavigationBusy(true);
    const destination = pendingNavigation;
    setHasUnsavedChanges(false);
    try { localStorage.removeItem(localDraftKey); } catch { /* browser storage may be unavailable */ }
    await removeOfflineDraft(localDraftKey).catch(() => {});
    setPendingNavigation(null);
    setNavigationBusy(false);
    r.push(destination);
  }

  async function handleSavePublished() {
    if (isNew || !chainArticleId) return;
    if (!title || !content) return showEditorNotice('无法保存修改', '请填写标题和正文。');
    setSaving(true); setSaved(false);
    try {
      const tagIds = await resolveTagIds(tags);
      await api.updateArticleVersion(chainArticleId, sourceVersionId, {
        title, content, coverImage, visibility, status: 'published', tagIds,
      });
      setSaved(true);
      lastPersistedSnapshotRef.current = editorSnapshot({ title, content, coverImage, visibility, tags });
      setHasUnsavedChanges(false); setLastSavedAt(Date.now()); setAutoSaveError('');
    } catch (e: any) {
      showEditorNotice('保存失败', e.message || '请稍后重试。');
    } finally {
      setSaving(false);
    }
  }

  const handleCoverUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return;
    setCropTarget('cover'); setCropFile(file); e.target.value = '';
  };

  const insertMediaToken = (type: 'image' | 'video', url: string, poster?: string, crop?: VideoCrop) => {
    const textarea = textareaRef.current;
    const start = textarea?.selectionStart ?? content.length;
    const end = textarea?.selectionEnd ?? content.length;
    const cropOption = type === 'video' && crop ? `|crop:${crop.aspect.toFixed(4)},${crop.x.toFixed(1)},${crop.y.toFixed(1)},${crop.zoom.toFixed(2)}` : '';
    const token = `\n[[${type}:${url}${type === 'video' && poster ? `|poster:${poster}` : ''}${cropOption}]]\n`;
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
    e.target.value = '';
    setUploadingMedia(true);
    try {
      const administrator = user?.role === 'admin';
      const url = await api.uploadFile(file, administrator);
      setVideoFrameSource({ url, fileName: file.name });
    } catch (err: any) {
      showEditorNotice('视频上传失败', err?.message || '无法处理该视频，请稍后重试。');
    } finally {
      setUploadingMedia(false);
    }
  };

  const uploadVideoWithPoster = async (poster: File, _time: number, crop: VideoCrop) => {
    if (!videoFrameSource) return;
    setUploadingMedia(true);
    try {
      const administrator = user?.role === 'admin';
      const posterUrl = await api.uploadFile(poster, administrator);
      insertMediaToken('video', videoFrameSource.url, posterUrl, crop);
      setVideoFrameSource(null);
    } catch (err: any) {
      throw new Error(err?.message || '视频上传失败');
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleCroppedImage = async (file: File, aspect: number) => {
    if (cropTarget === 'cover') setUploadingCover(true); else setUploadingMedia(true);
    try {
      const administrator = user?.role === 'admin';
      const url = await api.uploadFile(file, administrator);
      if (cropTarget === 'cover') {
        setCoverImage(url);
        setCoverRatio(Math.abs(aspect - 4 / 3) < .01 ? '4/3' : '16/9');
      } else insertMediaToken('image', url);
      setCropFile(null);
    } catch (err: any) { showEditorNotice('上传失败', err.message || '媒体上传失败，请稍后重试。'); }
    finally { setUploadingCover(false); setUploadingMedia(false); }
  };

  const handleRollback = () => {
    if (contentHistory.length > 1) { setContent(contentHistory[contentHistory.length - 1]); setContentHistory(p => p.slice(0, -1)); }
    if (titleHistory.length > 1) { setTitle(titleHistory[titleHistory.length - 1]); setTitleHistory(p => p.slice(0, -1)); }
  };
  const canRollback = contentHistory.length > 1 || titleHistory.length > 1;

  const autoSaveOptions = [
    { label: '关闭', value: 0 }, { label: '5秒', value: 5000 }, { label: '10秒', value: 10000 }, { label: '30秒', value: 30000 },
    { label: '1分钟', value: 60000 }, { label: '5分钟', value: 300000 }, { label: '10分钟', value: 600000 },
  ];

  // ====== 渲染带波浪线的文本 ======
  function renderContentWithErrors() {
    if (grammarErrors.length === 0) return <span>{content}</span>;
    const parts: JSX.Element[] = []; let lastIdx = 0;
    const sorted = [...grammarErrors].sort((a, b) => a.start - b.start);
    sorted.forEach((err, i) => {
      if (err.start > lastIdx) parts.push(<span key={`t${lastIdx}`}>{content.slice(lastIdx, err.start)}</span>);
      parts.push(<span key={`e${i}`} className="grammar-error" tabIndex={0}
        onMouseEnter={(e) => handleErrorEnter(err, e)} onMouseLeave={schedulePopupClose}
        onClick={(e) => handleErrorEnter(err, e)} onFocus={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          handleErrorEnter(err, { clientX: rect.left + rect.width / 2, clientY: rect.bottom });
        }}>{content.slice(err.start, err.end)}</span>);
      lastIdx = err.end;
    });
    if (lastIdx < content.length) parts.push(<span key="end">{content.slice(lastIdx)}</span>);
    return <>{parts}</>;
  }

  if (loading) return (
    <div className="flex items-center justify-center py-20"><div className="animate-spin w-6 h-6 border-2 border-claude-border border-t-claude-text rounded-full" /></div>
  );

  const totalCharacterCount = countArticleCharacters(content);
  const selectedCharacterCount = selectionRange
    ? countArticleCharacters(content.slice(selectionRange.start, selectionRange.end))
    : 0;
  const wordGoalPercent = Math.min(100, Math.round(totalCharacterCount / wordGoal * 100));
  const editorOverlayVisible = Boolean(aiSuffix || (grammarMode === 'on' && grammarErrors.length > 0));
  const styleAuthors: StyleAuthor[] = [
    ...STYLE_PRESETS.filter(author => author.name !== '自定义'),
    ...(styleTemplates.length ? [{
      name: '我的预设',
      works: styleTemplates.map(template => ({
        name: template.name,
        desc: template.description || '',
        templateId: template.id,
      })),
    }] : []),
    { name: '自定义', works: [] },
  ];

  const applyWordGoal = (rawValue: string | number) => {
    const nextGoal = Math.max(1, Math.min(1000000, Number(rawValue) || wordGoal));
    setWordGoal(nextGoal);
    setWordGoalInput(String(nextGoal));
    localStorage.setItem('starwrite:word-goal', String(nextGoal));
    localStorage.setItem('starwrite:word-count-mode', 'goal');
    setWordCountMode('goal');
    setShowWordGoalDialog(false);
  };

  const disableWordGoal = () => {
    localStorage.setItem('starwrite:word-count-mode', 'off');
    setWordCountMode('off');
    setShowWordGoalDialog(false);
  };

  const showTotalWordCount = () => {
    localStorage.setItem('starwrite:word-count-mode', 'total');
    setWordCountMode('total');
    setShowWordGoalDialog(false);
  };

  return (
    <div className="animate-fade-in max-w-4xl mx-auto min-h-[calc(100vh-8rem)] flex flex-col">
      {/* 工具栏 */}
      <div className="editor-topbar flex items-center gap-2 mb-4 flex-wrap flex-shrink-0">
        <CustomSelect value={visibility} onChange={setVisibility} ariaLabel="文章可见范围" className="editor-visibility-select"
          options={[{ value: 'public', label: '公开' }, { value: 'private', label: '私密' }, { value: 'title_only', label: '仅标题' }]} />
        <div className={`editor-tools-menu ${mobileToolsOpen ? 'open' : ''}`}>
          <button type="button" className="editor-tools-menu-trigger" aria-expanded={mobileToolsOpen} onClick={() => setMobileToolsOpen(value => !value)}>
            <SlidersHorizontal size={15}/><span>更多工具</span>
          </button>
          <div className="editor-tools-menu-content">
        <button onClick={() => setFocusMode(value => !value)}
          className={`editor-focus-action px-3 py-1.5 rounded-md border text-sm ${focusMode ? 'bg-claude-text text-white border-claude-text' : 'border-claude-border text-claude-muted'}`}>
          {focusMode ? '退出专注' : '专注写作'}
        </button>
        <div className="h-5 w-px bg-claude-border" />

        {/* 风格 - 悬停3级菜单 */}
        <div ref={styleMenuRef} data-tutorial="editor-style" className="editor-style-action relative" onMouseEnter={keepStyleMenuOpen} onMouseLeave={closeStyleMenu}>
          <button type="button" onClick={() => setStyleMenuOpen(open => !open)}
            aria-haspopup="menu" aria-expanded={styleMenuOpen}
            className={`px-3 py-1.5 rounded-md border text-sm transition-all ${styleMenuOpen ? 'bg-claude-text text-white border-claude-text' : 'border-claude-border text-claude-muted hover:text-claude-text hover:border-claude-accent'}`}>风格</button>
          {styleMenuOpen && (
            <div className="editor-style-menu absolute left-0 top-full mt-1 bg-white border border-claude-border rounded-lg shadow-xl z-50 flex animate-scale-in" role="menu">
              {/* 1: 作者 */}
              <div className="editor-style-column editor-style-author-column">
                {styleAuthors.map(a => (
                  <button type="button" key={a.name} onMouseEnter={() => { setHoveredAuthor(a.name); setHoveredWork(null); setHoveredScope(null); if (a.name === '自定义') setShowCustomPanel(true); else setShowCustomPanel(false); }}
                    onClick={() => { setHoveredAuthor(a.name); setHoveredWork(null); setHoveredScope(null); setShowCustomPanel(a.name === '自定义'); }}
                    className={`editor-style-author-button ${hoveredAuthor === a.name ? 'selected' : ''}`}>{a.name}</button>
                ))}
              </div>
              {/* 2: 作品 */}
              {hoveredAuthor && styleAuthors.find(a => a.name === hoveredAuthor)!.works.length > 0 && (
                <div className="editor-style-column editor-style-work-column">
                  {styleAuthors.find(a => a.name === hoveredAuthor)!.works.map(w => (
                    <div key={w.templateId || w.name} className={`editor-style-work-row ${hoveredWork === w ? 'selected' : ''}`}>
                      <button type="button" onMouseEnter={() => { setHoveredWork(w); setHoveredScope(null); }}
                        onClick={() => { setHoveredWork(w); setHoveredScope(null); }}
                        className="editor-style-work-main" title={w.desc}>{w.name}</button>
                      {w.templateId && <span className="editor-style-work-tools">
                        <button type="button" onClick={event => { event.stopPropagation(); renameStyleTemplate(w.templateId!); }} aria-label={`重命名${w.name}`}>改名</button>
                        <button type="button" onClick={event => { event.stopPropagation(); deleteStyleTemplate(w.templateId!); }} aria-label={`删除${w.name}`}>删除</button>
                      </span>}
                    </div>
                  ))}
                </div>
              )}
              {/* 3: 范围 */}
              {hoveredWork && (
                <div className="editor-style-column editor-style-scope-column">
                  {(['title', 'body', 'both'] as const).map(sc => (
                    <button type="button" key={sc}
                      onMouseEnter={() => setHoveredScope(sc)}
                      onClick={() => previewStyle(hoveredWork, sc, hoveredAuthor!)}
                      className={`editor-style-scope-button ${hoveredScope === sc ? 'selected' : ''}`}>
                      <span>{sc === 'title' ? '改标题' : sc === 'body' ? '改正文' : '改全部'}</span>
                      <small>{sc === 'title' ? '仅生成新标题' : sc === 'body' ? '保留现有标题' : '标题与正文一起生成'}</small>
                    </button>
                  ))}
                </div>
              )}
              {/* 自定义面板 */}
              {showCustomPanel && (
                <div className="editor-style-custom-panel">
                  <textarea value={customText} onChange={e => setCustomText(e.target.value)} placeholder="粘贴参考文本..." rows={4}
                    className="w-full px-3 py-2 rounded-lg border border-claude-border bg-claude-hover text-sm resize-none focus:outline-none focus:border-claude-accent" />
                  <div className="flex items-center gap-2 my-2"><div className="flex-1 border-t border-claude-border" /><span className="text-xs text-claude-muted">或</span><div className="flex-1 border-t border-claude-border" /></div>
                  <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-claude-border text-sm text-claude-muted hover:border-claude-accent cursor-pointer">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" /></svg>
                    {customFile ? customFile.name : '上传文件'}<span className="text-xs text-claude-muted/60">(.txt,.md)</span>
                    <input type="file" accept=".txt,.md,text/plain,text/markdown" onChange={e => {
                      const file = e.target.files?.[0] || null;
                      if (file) {
                        const error = validateStyleReferenceFile(file);
                        if (error) { showEditorNotice('无法读取风格文件', error); e.target.value = ''; return; }
                      }
                      setCustomFile(file);
                    }} className="hidden" />
                  </label>
                  <div className="flex gap-2 mt-3">
                    <button onClick={handleCustomStyle} disabled={analyzingCustom}
                      className="flex-1 px-3 py-1.5 rounded-md bg-claude-text text-white text-sm hover:opacity-90 disabled:opacity-50">{analyzingCustom ? '分析中...' : '分析风格'}</button>
                  </div>
                  {customAnalysis && (
                    <div className="mt-3 rounded-xl border border-claude-border bg-claude-hover/40 p-3">
                      <p className="text-xs text-green-700 mb-2">✓ 分析完成，请命名保存为长期预设</p>
                      <input type="text" maxLength={100} value={customName}
                        onChange={event => { setCustomName(event.target.value); setSavedCustomTemplateId(null); }}
                        placeholder="例如：我的克制叙事"
                        className="w-full rounded-lg border border-claude-border bg-white px-3 py-2 text-sm outline-none focus:border-claude-accent" />
                      <button type="button" onClick={saveCustomStyle} disabled={savingStyleTemplate || Boolean(savedCustomTemplateId)}
                        className="mt-2 w-full rounded-lg bg-claude-text px-3 py-2 text-sm text-white disabled:opacity-50">
                        {savedCustomTemplateId ? '已保存为长期预设' : savingStyleTemplate ? '保存中…' : '保存为长期预设'}
                      </button>
                      <div className="flex gap-1 mt-2">
                        {(['title', 'body', 'both'] as const).map(sc => (
                          <button type="button" key={sc} onClick={() => applyCustom(sc)} disabled={rewriting || !savedCustomTemplateId}
                            className="flex-1 px-2 py-1.5 text-xs rounded border border-claude-border bg-white text-claude-text hover:border-claude-accent disabled:opacity-40">
                            {sc === 'title' ? '改标题' : sc === 'body' ? '改正文' : '改全部'}
                          </button>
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
        <button data-tutorial="editor-proofread" onClick={handleGrammarCheck} disabled={checkingGrammar}
          className={`editor-proofread-action px-3 py-1.5 rounded-md border text-sm transition-all ${grammarMode === 'on' ? 'bg-claude-text text-white border-claude-text' : 'border-claude-border text-claude-muted hover:text-claude-text hover:border-claude-accent'} disabled:opacity-50`}>
          {checkingGrammar ? '检查中...' : grammarMode === 'on' ? '退出纠错' : '纠错'}
        </button>
          <div className="editor-mobile-utility-actions">
            <div className="editor-mobile-autosave">
              <button type="button" className={autoSaveInterval > 0 ? 'active' : ''} onClick={() => setShowAutoSavePanel(value => !value)}>自动保存</button>
              {showAutoSavePanel && <div className="editor-mobile-autosave-menu">{autoSaveOptions.map(option => <button type="button" key={option.value} className={autoSaveInterval === option.value ? 'selected' : ''} onClick={() => { setAutoSaveInterval(option.value); localStorage.setItem('starwrite:auto-save-interval', String(option.value)); setShowAutoSavePanel(false); }}>{option.label}</button>)}</div>}
            </div>
            <button type="button" onClick={() => handleSaveDraft(false)} disabled={saving}>{saving ? '保存中…' : saved ? '已保存' : '保存草稿'}</button>
            <button type="button" data-tutorial="word-count" onClick={() => { setWordGoalInput(String(wordGoal)); setShowWordGoalDialog(true); setMobileToolsOpen(false); }}>字数显示</button>
          </div>
          </div>
        </div>

        {canRollback && <button onClick={handleRollback} className="px-3 py-1.5 rounded-md border border-orange-200 text-sm text-orange-600 hover:bg-orange-50">回滚</button>}
        {rewriting && <span className="text-xs text-claude-muted animate-pulse-soft">改写中...</span>}
        {selectionRange && grammarMode === 'off' && <span className="text-xs text-blue-600">已选中 {selectedCharacterCount} 字</span>}
        <div className="editor-topbar-spacer flex-1" />

        {!isNew && sourceIsPublished && <button onClick={handleSavePublished} disabled={saving}
          className="editor-save-action px-4 py-1.5 rounded-md border border-claude-text bg-white text-claude-text text-sm font-medium hover:bg-claude-hover disabled:opacity-50">
          {saving ? '保存中...' : saved ? '已保存' : '保存修改'}
        </button>}
        {(isOffline || autoSaveError || lastSavedAt || hasUnsavedChanges || syncStatus) && <span className={`editor-save-status editor-topbar-save-status ${syncStatus === 'failed' || syncStatus === 'conflict' ? 'error' : ''} ${isOffline ? 'offline' : ''}`}>
          {syncStatus === 'conflict' ? '发现云端冲突 · 等待选择'
            : syncStatus === 'syncing' ? '同步中…'
            : syncStatus === 'failed' ? '同步失败 · 本机稿已保留'
            : syncStatus === 'pending' ? '等待同步'
            : syncStatus === 'synced' ? `同步成功${lastSavedAt ? ` · ${formatTime(lastSavedAt)}` : ''}`
            : isOffline ? '仅保存在本机' : hasUnsavedChanges ? '仅保存在本机' : '本机草稿已就绪'}
        </span>}
        <button data-tutorial="editor-publish" onClick={handlePublish} disabled={saving} className="editor-publish-action px-4 py-1.5 rounded-md bg-claude-text text-white text-sm hover:opacity-90 disabled:opacity-50">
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
        <div className="editor-cover-tools" data-tutorial="editor-tools">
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
          <div className="editor-utility-actions">
            <div className="editor-autosave-control">
              <button type="button" className={`editor-count-settings-trigger ${autoSaveInterval > 0 ? 'active' : ''}`} onClick={() => setShowAutoSavePanel(!showAutoSavePanel)}>自动保存</button>
              {showAutoSavePanel && <div className="editor-autosave-menu">{autoSaveOptions.map(option => <button type="button" key={option.value} className={autoSaveInterval === option.value ? 'selected' : ''} onClick={() => { setAutoSaveInterval(option.value); localStorage.setItem('starwrite:auto-save-interval', String(option.value)); setShowAutoSavePanel(false); }}>{option.label}</button>)}</div>}
            </div>
            <button type="button" className="editor-count-settings-trigger" onClick={() => handleSaveDraft(false)} disabled={saving}>{saving ? '保存中…' : saved ? '已保存' : '保存草稿'}</button>
          </div>
          <div className="editor-count-settings">
            <button type="button" className="editor-count-settings-trigger" data-tutorial="word-count"
              onClick={() => { setWordGoalInput(String(wordGoal)); setShowWordGoalDialog(true); }}
              aria-haspopup="dialog" aria-expanded={showWordGoalDialog}>
              字数显示
            </button>
            {showWordGoalDialog && (
              <div className="editor-goal-backdrop" onPointerDown={() => setShowWordGoalDialog(false)}>
                <section className="editor-goal-dialog" data-tutorial="word-goal-dialog" role="dialog" aria-modal="true" aria-labelledby="word-goal-title"
                  onPointerDown={event => event.stopPropagation()}>
                  <header>
                    <strong id="word-goal-title">字数显示设置</strong>
                    <button type="button" onClick={() => setShowWordGoalDialog(false)} aria-label="关闭">×</button>
                  </header>
                  <p>选择在编辑器右侧显示全文字数、目标进度，或关闭显示。</p>
                  <div className="editor-count-mode-options">
                    <button type="button" className={wordCountMode === 'total' ? 'selected' : ''} onClick={showTotalWordCount}>全文字数</button>
                    <button type="button" className={wordCountMode === 'goal' ? 'selected' : ''}
                      onClick={() => { localStorage.setItem('starwrite:word-count-mode', 'goal'); setWordCountMode('goal'); }}>目标字数</button>
                    <button type="button" className={wordCountMode === 'off' ? 'selected' : ''} onClick={disableWordGoal}>关闭显示</button>
                  </div>
                  {wordCountMode === 'goal' && (
                    <div className="editor-goal-config">
                      <span>快速选择目标</span>
                      <div className="editor-goal-presets">
                        {[500, 1000, 2000, 5000].map(value => (
                          <button type="button" key={value} className={wordGoal === value ? 'selected' : ''}
                            onClick={() => applyWordGoal(value)}>{value} 字</button>
                        ))}
                      </div>
                      <form onSubmit={event => { event.preventDefault(); applyWordGoal(wordGoalInput); }}>
                        <label htmlFor="editor-custom-goal">自定义字数</label>
                        <div>
                          <input id="editor-custom-goal" type="number" inputMode="numeric" min="1" max="1000000"
                            value={wordGoalInput}
                            onFocus={event => event.currentTarget.select()}
                            onChange={event => setWordGoalInput(event.target.value.replace(/\D/g, '').slice(0, 7))} />
                          <button type="submit">确定</button>
                        </div>
                      </form>
                    </div>
                  )}
                </section>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 标题 */}
      <input type="text" value={title} onChange={e => { setTitle(e.target.value); setSaved(false); }} placeholder="输入文章标题..."
        className="w-full text-2xl font-semibold mb-4 px-3 py-3 bg-claude-card rounded-lg border border-claude-border focus:outline-none focus:border-claude-accent placeholder:text-claude-muted/40 flex-shrink-0" />

      {/* 编辑器 */}
      <div className="relative flex-1 flex flex-col">
        <div className="editor-media-toolbar" aria-label="插入媒体">
          <label><ImageIcon size={15} /> 插入图片<input type="file" accept="image/png,image/jpeg,image/gif,image/webp,image/bmp" onChange={handleInlineImage} /></label>
        <label><Video size={15} /> 插入视频<input type="file" accept=".mp4,.m4v,.mov,.webm,.mkv,.avi,.mpeg,.mpg,.ogv,.flv,.wmv,.asf,.3gp,.3g2,.ts,.m2ts,.mts,video/*" onChange={handleInlineVideo} /></label>
        <button type="button" className={previewMode ? 'active' : ''} onClick={() => setPreviewMode(value => !value)}><Eye size={15} /> 预览</button>
          {uploadingMedia && <span className="text-xs text-claude-muted animate-pulse-soft">媒体上传中…</span>}
          {wordCountMode === 'total' && (
            <output className="editor-character-count" aria-live="polite">
              {selectionRange ? `选中 ${selectedCharacterCount} 字 / ` : ''}全文 {totalCharacterCount} 字
            </output>
          )}
          {wordCountMode === 'goal' && (
            <span className="editor-target-display">
              <span>目标 {wordGoal} 字</span>
              <output className="editor-goal-percent" aria-live="polite">{wordGoalPercent}%</output>
              <span className="editor-goal-progress" title={`${totalCharacterCount}/${wordGoal}`}>
                <i style={{ width: `${wordGoalPercent}%` }} />
              </span>
            </span>
          )}
        </div>
        <div className="editor-writing-shell relative flex-1 min-h-[300px] rounded-lg border border-claude-border bg-claude-card" ref={contentDivRef}>
          {previewMode ? (
            <div className="editor-preview-pane">
              <ArticleContent content={content} />
            </div>
          ) : (
            <>
          <textarea ref={textareaRef} data-tutorial="editor-body" value={content} onChange={e => handleContentChange(e.target.value)}
            onKeyDown={e => { if (e.key === 'Tab') { e.preventDefault(); acceptPrediction(); } }}
            onFocus={() => window.setTimeout(() => keepWritingTailVisible(true), 120)}
            onSelect={handleTextSelect} onMouseUp={handleTextSelect}
            onScroll={event => {
              if (!grammarOverlayRef.current) return;
              grammarOverlayRef.current.scrollTop = event.currentTarget.scrollTop;
              grammarOverlayRef.current.scrollLeft = event.currentTarget.scrollLeft;
            }}
            placeholder="开始写作...（AI 实时预测，Tab键填充）"
            className={`editor-writing-textarea w-full h-full min-h-[600px] p-4 bg-transparent focus:outline-none resize-none font-serif leading-relaxed relative z-10 ${editorOverlayVisible ? 'editor-textarea-underlay' : ''}`}
            style={{
              fontFamily: 'Georgia, Times New Roman, serif', fontSize: '16px', lineHeight: '1.625',
              caretColor: 'var(--text)',
            }}
          />
          {/* 文字显示层 + AI 预测 */}
          {editorOverlayVisible && (
          <div ref={grammarOverlayRef} aria-hidden="true" className="editor-writing-overlay absolute inset-0 p-4 font-serif leading-relaxed whitespace-pre-wrap break-words overflow-hidden pointer-events-none z-20 select-none"
            style={{ fontFamily: 'Georgia, Times New Roman, serif', fontSize: '16px', lineHeight: '1.625', color: 'var(--text)' }}>
            {grammarMode === 'on' && grammarErrors.length > 0 ? (
              renderContentWithErrors()
            ) : (
              <>{content}{aiSuffix && <span className="text-gray-300 italic">{aiSuffix}</span>}</>
            )}
          </div>
          )}
            </>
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
        <div className="grammar-suggestion-card" style={{ left: popupPos.x, top: popupPos.y }}
          onMouseEnter={() => { if (popupCloseTimerRef.current) clearTimeout(popupCloseTimerRef.current); }} onMouseLeave={schedulePopupClose}>
          <div className="grammar-suggestion-heading"><strong>可能存在错误</strong><span>{content.slice(popupError.start, popupError.end)}</span></div>
          <p><b>原因</b>{popupError.reason}</p>
          <p><b>建议</b>{popupError.suggestion}</p>
          <div className="grammar-suggestion-actions">
            <button onClick={ignoreError}>忽略此错误</button>
            <button className="primary" onClick={applyErrorSuggestion}>AI 一键修正此错误</button>
          </div>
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
      {showDraftVersionDialog && (
        <div className="fixed inset-0 z-[120] grid place-items-center bg-black/40 p-4" onClick={() => setShowDraftVersionDialog(false)}>
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl" onClick={event => event.stopPropagation()}>
            <h2 className="text-xl font-semibold">保存为草稿</h2>
            <p className="mt-1 text-sm text-claude-muted">可只保存当前编辑内容，也可选择要保留的历史版本组成草稿合集。</p>
            <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-claude-bg p-1">
              <button className={`rounded-lg px-3 py-2 text-sm ${draftSaveMode === 'current' ? 'bg-white shadow-sm font-medium' : ''}`} onClick={() => setDraftSaveMode('current')}>仅保存当前文章</button>
              <button className={`rounded-lg px-3 py-2 text-sm ${draftSaveMode === 'versions' ? 'bg-white shadow-sm font-medium' : ''}`} onClick={() => setDraftSaveMode('versions')}>选择历史版本</button>
            </div>
            {draftSaveMode === 'versions' && <div className="mt-4">
              <label className="block text-sm font-medium">草稿合集总名称</label>
              <input value={draftCollectionName} onChange={event => setDraftCollectionName(event.target.value)} className="mt-2 w-full rounded-xl border border-claude-border px-3 py-2 outline-none focus:border-claude-accent" placeholder="例如：旅行随笔修订稿" />
              <div className="mt-3 max-h-64 space-y-2 overflow-y-auto">
                {draftVersions.map((version:any) => { const id=Number(version.versionId); const checked=selectedDraftVersionIds.includes(id); return <label key={id} className={`flex cursor-pointer items-center gap-3 rounded-xl p-3 ${checked ? 'bg-[#f1ece5]' : 'bg-claude-bg'}`}>
                  <input type="checkbox" checked={checked} onChange={() => setSelectedDraftVersionIds(current => checked ? current.filter(item => item !== id) : [...current,id])} />
                  <span className="min-w-0 flex-1"><b className="block truncate">{version.versionName || version.title}</b><small className="text-claude-muted">{String(version.createdAt || '').replace('T',' ').slice(0,16)}</small></span>
                </label>; })}
              </div>
            </div>}
            <div className="mt-5 flex justify-end gap-2"><button className="rounded-xl px-4 py-2 text-claude-muted" onClick={() => setShowDraftVersionDialog(false)}>取消</button><button className="rounded-xl bg-claude-text px-5 py-2 text-white disabled:opacity-50" disabled={saving} onClick={submitDraftChoice}>{saving ? '保存中…' : '确认保存'}</button></div>
          </div>
        </div>
      )}
      {syncConflict && (
        <div className="editor-conflict-backdrop">
          <section className="editor-conflict-dialog" role="alertdialog" aria-modal="true" aria-labelledby="editor-conflict-title">
            <header><span>SYNC CONFLICT</span><h2 id="editor-conflict-title">本机与云端都发生了修改</h2><p>系统没有覆盖任何一份内容。请比较后决定如何保留。</p></header>
            <div className="editor-conflict-compare">
              <article><b>本机版本</b><strong>{syncConflict.local.title || '未命名文章'}</strong><p>{syncConflict.local.content.slice(0, 260) || '正文为空'}</p></article>
              <article><b>云端版本</b><strong>{syncConflict.cloud.title || '未命名文章'}</strong><p>{String(syncConflict.cloud.content || '').slice(0, 260) || '正文为空'}</p></article>
            </div>
            {autoSaveError && <p className="editor-conflict-error">{autoSaveError}</p>}
            <footer>
              <button disabled={saving} onClick={() => chooseConflictVersion('cloud')}>使用云端版本</button>
              <button disabled={saving} onClick={() => chooseConflictVersion('both')}>保留两份</button>
              <button className="primary" disabled={saving} onClick={() => chooseConflictVersion('local')}>使用本机版本</button>
            </footer>
          </section>
        </div>
      )}
      {recoveryDraft && (
        <div className="editor-recovery-backdrop">
          <section className="editor-recovery-dialog" role="dialog" aria-modal="true" aria-labelledby="editor-recovery-title">
            <span>发现本机恢复稿</span>
            <h2 id="editor-recovery-title">上次离开前的内容还在</h2>
            <p>保存于 {formatDateTime(recoveryDraft.savedAt)}。恢复后可继续编辑；放弃后将使用服务器版本。</p>
            <div className="editor-recovery-excerpt">{recoveryDraft.title || '未命名文章'}<small>{recoveryDraft.content?.slice(0, 120) || '正文尚未填写'}</small></div>
            <footer>
              <button type="button" onClick={discardRecoveryDraft}>放弃本机稿</button>
              <button type="button" className="primary" onClick={restoreRecoveryDraft}>恢复并继续编辑</button>
            </footer>
          </section>
        </div>
      )}
      {showPublishTargets && <div className="publish-target-backdrop" onMouseDown={() => setShowPublishTargets(false)}>
        <section className="publish-target-dialog" role="dialog" aria-modal="true" onMouseDown={event => event.stopPropagation()}>
          <header><div><span>READY TO PUBLISH</span><h2>选择发布位置</h2><p>可同时发布到公共频道和多个群组。</p></div><button onClick={() => setShowPublishTargets(false)} aria-label="关闭"><X size={19}/></button></header>
          <div className="publish-version-choice">
            <div><b>本次发布方式</b><small>选择是否接在当前作品的版本记录中</small></div>
            <div className="publish-version-options" role="radiogroup" aria-label="版本发布方式">
              <button type="button" role="radio" aria-checked={!historyMode} className={!historyMode ? 'selected' : ''} onClick={() => setHistoryMode(false)}>
                <span><b>独立发布</b><small>创建一篇新的独立文章</small></span><em>{!historyMode && <Check size={16}/>}</em>
              </button>
              <button type="button" role="radio" aria-checked={historyMode} disabled={!sourceIsPublished && continuationArticles.length === 0}
                className={historyMode ? 'selected' : ''} onClick={() => {
                  setHistoryMode(true);
                  if (!continuationTargetId && continuationArticles[0]?.id) setContinuationTargetId(Number(continuationArticles[0].id));
                }}>
                <span><b>连续版本</b><small>{sourceIsPublished || continuationArticles.length > 0 ? '保留旧版，追加为作品新版本' : '暂无可以接续的已发布作品'}</small></span><em>{historyMode && <Check size={16}/>}</em>
              </button>
            </div>
            {historyMode && !sourceIsPublished && continuationArticles.length > 0 && <label className="publish-version-target">
              <span>接续到</span>
              <CustomSelect value={String(continuationTargetId || continuationArticles[0].id)}
                onChange={value => setContinuationTargetId(Number(value))}
                ariaLabel="选择要接续的已有作品"
                options={continuationArticles.map(article => ({ value:String(article.id), label:article.title || `未命名作品 #${article.id}` }))} />
            </label>}
          </div>
          <div className="publish-target-list">
            <button className={publishPublic ? 'selected' : ''} onClick={() => setPublishPublic(value => !value)}><i><Globe2 size={20}/></i><span><b>公共频道</b><small>所有用户均可在公共内容中看到</small></span><em>{publishPublic && <Check size={17}/>}</em></button>
            {publishGroups.map(group => { const selected=selectedGroupIds.includes(Number(group.id)); return <button key={group.id} className={selected ? 'selected' : ''} onClick={() => setSelectedGroupIds(ids => selected ? ids.filter(item => item !== Number(group.id)) : [...ids,Number(group.id)])}><i>{group.coverImage ? <img className="publish-group-avatar" src={mediaUrl(group.coverImage)} alt="" /> : <Users size={20}/>}</i><span><b>{group.displayName || group.name}</b><small>{group.memberCount} 位成员 · 仅群成员可见</small></span><em>{selected && <Check size={17}/>}</em></button>; })}
            {publishGroups.length === 0 && <p className="publish-target-empty">你还没有已成立的群组</p>}
          </div>
          <div className="publish-schedule-choice">
            <div className="publish-schedule-tabs" role="group" aria-label="发布时间">
              <button type="button" className={publishTiming === 'now' ? 'selected' : ''} onClick={() => setPublishTiming('now')}>立即发布</button>
              <button type="button" className={publishTiming === 'scheduled' ? 'selected' : ''} onClick={() => setPublishTiming('scheduled')}>定时发布</button>
            </div>
            {publishTiming === 'scheduled' && <div className="publish-schedule-value">
              <span>计划发布时间</span>
              <button type="button" onClick={() => setShowScheduledPicker(true)}>
                <span><b>{formatDateTime(scheduledAt)}</b><small>点击重新选择日期与时间</small></span>
                <em>修改</em>
              </button>
            </div>}
          </div>
          <footer><span>已选择 {(publishPublic ? 1 : 0) + selectedGroupIds.length} 个位置</span><div><button onClick={() => setShowPublishTargets(false)}>取消</button><button disabled={saving || (!publishPublic && selectedGroupIds.length===0)} onClick={requestPublishConfirmation}>确认发布</button></div></footer>
        </section>
      </div>}
      {showScheduledPicker && <ScheduledDateTimePicker value={scheduledAt} min={minimumScheduledTime()}
        onClose={() => setShowScheduledPicker(false)}
        onApply={value => { setScheduledAt(value); setShowScheduledPicker(false); }} />}
      {showPublishConfirmation && <div className="publish-mode-confirm-backdrop" onMouseDown={() => { setShowPublishConfirmation(false); setShowPublishTargets(true); }}>
        <section className="publish-mode-confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="publish-mode-confirm-title" onMouseDown={event => event.stopPropagation()}>
          <header>
            <span>FINAL CHECK</span>
            <h2 id="publish-mode-confirm-title">确认本次发布方式</h2>
            <p>{historyMode ? '当前将发布为连续版本' : '当前将作为独立文章发布'}</p>
          </header>
          <div className={`publish-mode-summary ${historyMode ? 'history' : 'standalone'}`}>
            <b>{historyMode ? '连续版本' : '独立发布'}</b>
            <small>{historyMode ? `保留旧版本，并把本次内容追加到《${sourceIsPublished ? title : (continuationArticles.find(article => Number(article.id) === continuationTargetId)?.title || '所选作品')}》的新版本。` : '不会追加到旧版本链，将作为独立文章发布。'} {publishTiming === 'scheduled' ? `将在 ${formatDateTime(scheduledAt)} 自动发布。` : '审核通过后立即发布。'}</small>
          </div>
          <label className={`publish-reminder-choice ${skipFuturePublishConfirmation ? 'selected' : ''}`}>
            <input type="checkbox" checked={skipFuturePublishConfirmation} onChange={event => setSkipFuturePublishConfirmation(event.target.checked)} />
            <span><b>以后不再提醒</b><small>之后将按发布位置弹窗中的选择直接发布</small></span>
            <em>{skipFuturePublishConfirmation && <Check size={16}/>}</em>
          </label>
          <footer><button type="button" onClick={() => { setShowPublishConfirmation(false); setShowPublishTargets(true); }}>返回修改</button><button type="button" className="primary" disabled={saving} onClick={confirmPublishMode}>{saving ? '发布中…' : '确认发布'}</button></footer>
        </section>
      </div>}
      {cropFile && <ImageCropper file={cropFile} title={cropTarget === 'cover' ? '裁切文章封面' : '裁切正文图片'} initialAspect={cropTarget === 'cover' ? (coverRatio === '4/3' ? 4 / 3 : 16 / 9) : 4 / 3} aspects={[4 / 3, 16 / 9, 1]} onCancel={() => setCropFile(null)} onConfirm={handleCroppedImage} />}
      {videoFrameSource && <VideoFramePicker sourceUrl={mediaUrl(videoFrameSource.url)} fileName={videoFrameSource.fileName} onCancel={() => setVideoFrameSource(null)} onConfirm={uploadVideoWithPoster} />}
      {rewritePreview && (
        <div className="rewrite-preview-backdrop" onMouseDown={() => setRewritePreview(null)}>
          <section className="rewrite-preview-dialog" role="dialog" aria-modal="true" aria-labelledby="rewrite-preview-title"
            onMouseDown={event => event.stopPropagation()}>
            <header>
              <div><span>AI 改写预览</span><h2 id="rewrite-preview-title">{rewritePreview.styleName}</h2></div>
              <button type="button" onClick={() => setRewritePreview(null)} aria-label="关闭预览"><X size={19}/></button>
            </header>
            <p className="rewrite-preview-tip">原文尚未被修改。确认预览内容后再应用，也可以取消并保留原文。</p>
            {rewritePreview.failures.length > 0 && <p className="rewrite-preview-warning">{rewritePreview.failures.join('、')}生成失败，其余内容仍可确认应用。</p>}
            <div className="rewrite-preview-content">
              {rewritePreview.title !== undefined && <article>
                <b>标题预览</b>
                <div className="rewrite-preview-compare"><section><small>原文</small><p>{rewritePreview.originalTitle}</p></section><section className="new"><small>改写后</small><p>{rewritePreview.title}</p></section></div>
              </article>}
              {rewritePreview.content !== undefined && <article>
                <b>正文预览</b>
                <div className="rewrite-preview-compare"><section><small>原文</small><p>{rewritePreview.originalContent}</p></section><section className="new"><small>改写后</small><p>{rewritePreview.content}</p></section></div>
              </article>}
            </div>
            <footer>
              <button type="button" onClick={() => setRewritePreview(null)}>回滚，保留原文</button>
              <button type="button" className="primary" onClick={confirmRewrite}>确定应用</button>
            </footer>
          </section>
        </div>
      )}
      {renamingStyleTemplate && <div className="system-dialog-backdrop" onMouseDown={() => setRenamingStyleTemplate(null)}>
        <section className="system-dialog style-rename-dialog" role="dialog" aria-modal="true" aria-labelledby="style-rename-title" onMouseDown={event => event.stopPropagation()}>
          <header><div><span>LONG-TERM PRESET</span><h2 id="style-rename-title">重命名长期预设</h2></div><button type="button" className="system-dialog-close" onClick={() => setRenamingStyleTemplate(null)} aria-label="关闭"><X size={19}/></button></header>
          <p>修改后会长期保存在“我的预设”中。</p>
          <input value={styleTemplateNameDraft} maxLength={100} autoFocus onChange={event => setStyleTemplateNameDraft(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') confirmRenameStyleTemplate(); }} />
          <footer><button type="button" onClick={() => setRenamingStyleTemplate(null)}>取消</button><button type="button" className="primary" onClick={confirmRenameStyleTemplate}>保存名称</button></footer>
        </section>
      </div>}
      <ConfirmDialog open={!!pendingDeleteStyleTemplate} title="删除长期预设？" description={`删除“${pendingDeleteStyleTemplate?.name || ''}”后无法恢复，但不会影响已经写好的文章。`} confirmLabel="确认删除" danger onCancel={() => setPendingDeleteStyleTemplate(null)} onConfirm={confirmDeleteStyleTemplate} />
      <ConfirmDialog open={!!publishNotice} title="暂时无法发布" description={publishNotice} confirmLabel="知道了" showCancel={false} onCancel={() => setPublishNotice('')} onConfirm={() => setPublishNotice('')} />
      <ConfirmDialog open={!!editorNotice} title={editorNotice?.title || '操作未完成'} description={editorNotice?.message || ''} confirmLabel="知道了" showCancel={false} onCancel={() => setEditorNotice(null)} onConfirm={() => setEditorNotice(null)} />
      {pendingNavigation && <div className="system-dialog-backdrop" onMouseDown={() => setPendingNavigation(null)}>
        <section className="system-dialog editor-leave-dialog" role="alertdialog" aria-modal="true" aria-labelledby="editor-leave-title" onMouseDown={event => event.stopPropagation()}>
          <header><div><span>UNSAVED CHANGES</span><h2 id="editor-leave-title">离开创作页面？</h2></div><button type="button" onClick={() => setPendingNavigation(null)} aria-label="关闭"><X size={19}/></button></header>
          <p>保存草稿会在联网时同步到云端，离线时先安全保存在本机并在恢复联网后同步。丢弃只会清除本次未保存的修改，不会删除此前保存的云端草稿或已发布作品。</p>
          <footer><button type="button" onClick={() => setPendingNavigation(null)} disabled={navigationBusy || saving}>继续编辑</button><button type="button" className="danger" onClick={discardChangesBeforeNavigation} disabled={navigationBusy || saving}>{navigationBusy ? '处理中…' : '丢弃修改并离开'}</button><button type="button" className="primary" onClick={saveBeforeNavigation} disabled={navigationBusy || saving}>{navigationBusy ? '保存中…' : '保存草稿并离开'}</button></footer>
        </section>
      </div>}
    </div>
  );
}
