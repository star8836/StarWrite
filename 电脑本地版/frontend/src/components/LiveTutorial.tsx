'use client';

import { useEffect, useLayoutEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Check, ChevronLeft, ChevronRight, MousePointer2, Route, X } from 'lucide-react';

export const START_LIVE_TUTORIAL_EVENT = 'starwrite:start-live-tutorial';

type LiveStep = {
  id: string;
  selector: string;
  clickSelector?: string;
  title: string;
  text: string;
  action: 'click' | 'next';
  route?: string;
};

const liveSteps: LiveStep[] = [
  { id: 'nav-home', selector: '[data-tutorial="nav-home"]', title: '从首页开始', text: '点击“首页”，进入内容发现页。', action: 'click' },
  { id: 'home-tabs', selector: '[data-tutorial="home-tabs"]', clickSelector: '[data-tutorial="home-tabs"] [data-segment="recommend"]', title: '切换内容栏目', text: '点击“推荐”。“随机”和“创作”也在同一栏。', action: 'click', route: '/' },
  { id: 'home-layout', selector: '[data-tutorial="home-layout"]', title: '选择文章视图', text: '点击按钮或左右滑动，在网格、列表和双栏之间切换。', action: 'click' },
  { id: 'article-card', selector: '[data-tutorial="article-card"]', title: '读懂文章卡片', text: '版本圆点对应文章的历史版本；堆叠图片对应当前版本中的多张插图。可分别在卡片正文和图片区域左右拖动切换。', action: 'next' },
  { id: 'home-tags', selector: '[data-tutorial="home-tags"]', title: '标签与自定义标签', text: '点击“标签”，可多选、搜索，也可添加自己的标签。', action: 'click' },
  { id: 'tag-panel', selector: '[data-tutorial="tag-panel"]', title: '按标签精准查找', text: '这里能搜索系统标签和自定义标签；长按自有标签还能管理它。', action: 'next' },
  { id: 'nav-users', selector: '[data-tutorial="nav-users"]', title: '查找好友', text: '点击“找用户”，进入用户搜索。', action: 'click' },
  { id: 'user-search', selector: '[data-tutorial="user-search"]', title: '搜索与关注', text: '点击搜索框，可按用户名或账号定位用户；进入主页后可关注、备注和发消息。', action: 'click', route: '/users' },
  { id: 'nav-chats', selector: '[data-tutorial="nav-chats"]', title: '进入聊天', text: '点击“我的聊天”。未读消息和群邀请也会在这里提醒。', action: 'click' },
  { id: 'new-chat', selector: '[data-tutorial="new-chat"]', title: '发起聊天', text: '点击“发起聊天”，再选择你已关注的用户。未互相关注时，发送条数会受到限制。', action: 'click', route: '/chats' },
  { id: 'nav-groups', selector: '[data-tutorial="nav-groups"]', title: '进入私密群组', text: '点击“群组”，查看已加入的圈子和待处理邀请。', action: 'click' },
  { id: 'create-group', selector: '[data-tutorial="create-group"]', title: '创建群组', text: '点击发起申请。创建人加两位同意的好友，共 3 人即可成群。', action: 'click', route: '/groups' },
  { id: 'group-form', selector: '[data-tutorial="group-form"]', title: '完成建群设置', text: '这里可命名、上传并裁切封面、搜索并多选双向关注好友。教程不会替你发送申请。', action: 'next' },
  { id: 'home-create', selector: '[data-tutorial="home-tabs"]', clickSelector: '[data-tutorial="home-tabs"] [data-segment="create"]', title: '进入创作栏目', text: '点击“创作”，打开新建文章入口。', action: 'click', route: '/' },
  { id: 'new-article', selector: '[data-tutorial="new-article"]', title: '打开真实编辑器', text: '点击“新建文章”。接下来的操作都在真实编辑器中完成。', action: 'click' },
  { id: 'word-count', selector: '[data-tutorial="word-count"]', title: '字数与目标字数', text: '点击“字数显示”，设置全文字数、目标字数或关闭显示。', action: 'click', route: '/editor/new' },
  { id: 'word-goal-dialog', selector: '[data-tutorial="word-goal-dialog"]', title: '设定写作目标', text: '可用快捷目标或输入自定义字数，进度会在编辑器中实时更新。', action: 'next' },
  { id: 'close-word-goal', selector: '[data-tutorial="word-goal-dialog"] button[aria-label="关闭"]', title: '继续创作教学', text: '点击关闭，回到编辑器工具栏。', action: 'click' },
  { id: 'editor-style', selector: '[data-tutorial="editor-style"]', title: '风格改写', text: '可选择内置风格或已保存的自定义风格。改写先生成预览，确认后才替换标题或正文；参考文本分析后可命名保存为长期预设。', action: 'next' },
  { id: 'editor-proofread', selector: '[data-tutorial="editor-proofread"]', title: '纠错与红色波浪线', text: '纠错会标出建议位置。为避免改动空白稿，本步只定位说明。', action: 'next' },
  { id: 'editor-body', selector: '[data-tutorial="editor-body"]', title: '在真实正文区写作', text: '点击正文编辑区。图片、视频会按光标位置插入。', action: 'click' },
  { id: 'ai-continue', selector: '[data-tutorial="editor-body"]', title: 'AI 续写', text: 'AI 会综合本篇当前正文和所有历史内容生成灰色建议；按 Tab 或“填充”接受，继续输入则忽略。', action: 'next' },
  { id: 'editor-tools', selector: '[data-tutorial="editor-tools"]', title: '保存与媒体工具', text: '这里可设置自动保存、手动保存草稿和字数目标，也可在正文光标位置插入图片或视频。', action: 'next' },
  { id: 'editor-publish', selector: '[data-tutorial="editor-publish"]', title: '发布位置与连续版本', text: '发布时可同时选择公共频道和已成立群组；只有编辑已发布作品时，才能把本次修改加入连续版本。教程不会提交文章。', action: 'next' },
  { id: 'nav-account', selector: '[data-tutorial="nav-account"]', title: '打开个人菜单', text: '点击头像，进入个人主页和更多设置。', action: 'click' },
  { id: 'profile-link', selector: '[data-tutorial="profile-link"]', title: '进入个人中心', text: '点击“个人主页”。', action: 'click' },
  { id: 'profile-tools', selector: '[data-tutorial="profile-tools"], [data-tutorial="profile-menu-trigger"]', title: '以后从这里重开教程', text: '电脑点击“更多功能”，手机点击个人中心菜单。', action: 'click', route: '/my' },
  { id: 'tutorial-entry', selector: '[data-tutorial="tutorial-entry"]', title: '完整功能入口', text: '新手教程会一直保留在这里。你也可以在此重新体验快速概览或实战教学。', action: 'next' },
];

type Box = { top: number; left: number; width: number; height: number };

export default function LiveTutorial() {
  const router = useRouter();
  const pathname = usePathname();
  const [active, setActive] = useState(false);
  const [index, setIndex] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const [boxStepId, setBoxStepId] = useState<string | null>(null);
  const step = liveSteps[index];

  useEffect(() => {
    const start = () => { setIndex(0); setActive(true); };
    window.addEventListener(START_LIVE_TUTORIAL_EVENT, start);
    if (new URLSearchParams(window.location.search).get('liveTutorial') === '1') start();
    return () => window.removeEventListener(START_LIVE_TUTORIAL_EVENT, start);
  }, []);

  useEffect(() => {
    if (!active || !step?.route || pathname === step.route) return;
    router.push(step.route);
  }, [active, pathname, router, step]);

  useEffect(() => {
    if (!active) return;
    document.documentElement.classList.add('live-tutorial-active');
    return () => document.documentElement.classList.remove('live-tutorial-active');
  }, [active]);

  useLayoutEffect(() => {
    if (!active || !step) return;
    setBoxStepId(null);
    setBox(null);
    if (step.route && pathname !== step.route) return;
    let target: HTMLElement | null = null;
    let actionTarget: HTMLElement | null = null;
    let timer = 0;
    let scrollTimer = 0;
    let stabilityTimer = 0;
    let scrollEndTimer = 0;
    let stabilityFrame = 0;
    let observer: MutationObserver | null = null;
    let targetResizeObserver: ResizeObserver | null = null;
    let scrolled = false;
    let advancing = false;
    let prerequisiteOpened = false;
    const findTarget = () => Array.from(document.querySelectorAll<HTMLElement>(step.selector)).find(element => {
      const rect = element.getBoundingClientRect();
      return rect.width > 1 && rect.height > 1;
    }) || null;

    const hideTarget = () => {
      setBoxStepId(null);
      setBox(null);
    };
    const readBox = () => {
      if (!target?.isConnected) return null;
      const rect = target.getBoundingClientRect();
      if (rect.width <= 1 || rect.height <= 1) return null;
      const gap = 7;
      const left = Math.max(5, rect.left - gap);
      const top = Math.max(5, rect.top - gap);
      return { top, left, width: Math.max(10, Math.min(window.innerWidth - left - 5, rect.width + gap * 2)), height: Math.max(10, Math.min(window.innerHeight - top - 5, rect.height + gap * 2)) };
    };
    const commitBox = (nextBox: Box) => {
      setBoxStepId(step.id);
      setBox(current => current && Math.abs(current.top - nextBox.top) < 1 && Math.abs(current.left - nextBox.left) < 1 && Math.abs(current.width - nextBox.width) < 1 && Math.abs(current.height - nextBox.height) < 1 ? current : nextBox);
    };
    const measureUntilStable = () => {
      const nextBox = readBox();
      if (!nextBox) { hideTarget(); return; }
      commitBox(nextBox);
      stabilityFrame = window.requestAnimationFrame(measureUntilStable);
    };
    const scheduleStableMeasurement = (delay = 0) => {
      window.clearTimeout(stabilityTimer);
      window.cancelAnimationFrame(stabilityFrame);
      const start = () => { stabilityFrame = window.requestAnimationFrame(measureUntilStable); };
      if (delay > 0) stabilityTimer = window.setTimeout(start, delay);
      else start();
    };
    const handleScroll = () => {
      window.clearTimeout(scrollEndTimer);
      scrollEndTimer = window.setTimeout(() => scheduleStableMeasurement(), 40);
    };
    const handleResize = () => scheduleStableMeasurement();
    const advance = () => {
      if (advancing) return;
      advancing = true;
      window.setTimeout(() => setIndex(value => Math.min(liveSteps.length - 1, value + 1)), 0);
    };
    const advanceFromDocument = (event: MouseEvent | KeyboardEvent) => {
      if (step.action !== 'click') return;
      if (event instanceof KeyboardEvent && event.key !== 'Enter' && event.key !== ' ') return;
      const origin = event.target instanceof Element ? event.target : null;
      let actionable = origin?.closest(step.clickSelector || step.selector) as HTMLElement | null;
      // DragSegmented captures the pointer on its root, so the eventual click
      // target can be the tab list instead of the pressed tab button. Recover
      // the intended child from the pointer coordinates in that case.
      if (!actionable && step.clickSelector && actionTarget && origin?.closest(step.selector) && event instanceof MouseEvent) {
        const actionRect = actionTarget.getBoundingClientRect();
        if (event.clientX >= actionRect.left && event.clientX <= actionRect.right && event.clientY >= actionRect.top && event.clientY <= actionRect.bottom) {
          actionable = actionTarget;
        }
      }
      if (!actionable) return;
      const rect = actionable.getBoundingClientRect();
      if (rect.width > 1 && rect.height > 1) advance();
    };
    const bind = () => {
      const currentRect = target?.getBoundingClientRect();
      const currentUsable = Boolean(target?.isConnected && currentRect && currentRect.width > 1 && currentRect.height > 1);
      const nextTarget = currentUsable ? target : findTarget();
      if (target && target !== nextTarget) {
        targetResizeObserver?.disconnect();
      }
      const targetChanged = target !== nextTarget;
      target = nextTarget;
      const nextActionTarget = step.clickSelector
        ? Array.from(document.querySelectorAll<HTMLElement>(step.clickSelector)).find(element => {
            const rect = element.getBoundingClientRect();
            return rect.width > 1 && rect.height > 1;
          }) || null
        : target;
      if (actionTarget && actionTarget !== nextActionTarget) {
        // The document-level delegated listener survives responsive re-renders.
      }
      actionTarget = nextActionTarget;
      if (targetChanged && target) {
        scheduleStableMeasurement();
        targetResizeObserver = new ResizeObserver(() => scheduleStableMeasurement());
        targetResizeObserver.observe(target);
      }
      if (target && !scrolled) {
        const rect = target.getBoundingClientRect();
        if (rect.top < 64 || rect.bottom > window.innerHeight - 90) {
          scrolled = true;
          window.clearTimeout(scrollTimer);
          target.scrollIntoView({ behavior: 'auto', block: 'center', inline: 'nearest' });
          scrollTimer = window.setTimeout(() => scheduleStableMeasurement(), 0);
        }
      }
      if (!target && !prerequisiteOpened && window.innerWidth <= 640 && ['word-count','editor-style','editor-proofread'].includes(step.id)) {
        const trigger = document.querySelector<HTMLElement>('.editor-tools-menu-trigger');
        const panel = document.querySelector<HTMLElement>('.editor-tools-menu-content');
        if (trigger && (!panel || getComputedStyle(panel).display === 'none')) {
          prerequisiteOpened = true;
          trigger.click();
          window.setTimeout(bind, 0);
        }
      }
    };
    bind();
    document.addEventListener('click', advanceFromDocument, true);
    document.addEventListener('keydown', advanceFromDocument, true);
    observer = new MutationObserver(bind);
    observer.observe(document.body, { childList: true, subtree: true });
    timer = window.setInterval(() => { if (!target?.isConnected) bind(); }, 350);
    window.addEventListener('resize', handleResize);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      document.removeEventListener('click', advanceFromDocument, true);
      document.removeEventListener('keydown', advanceFromDocument, true);
      observer?.disconnect();
      targetResizeObserver?.disconnect();
      window.clearInterval(timer);
      window.clearTimeout(scrollTimer);
      window.clearTimeout(stabilityTimer);
      window.clearTimeout(scrollEndTimer);
      window.cancelAnimationFrame(stabilityFrame);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [active, pathname, step]);

  if (!active || !step) return null;
  const visibleBox = boxStepId === step.id ? box : null;

  const finish = (status: 'completed' | 'skipped') => {
    localStorage.setItem('starwrite:live-tutorial:v1', status);
    setActive(false);
  };
  const next = () => index === liveSteps.length - 1 ? finish('completed') : setIndex(value => value + 1);
  const previous = () => setIndex(value => Math.max(0, value - 1));
  const cardStyle = visibleBox
    ? window.innerWidth > 640
      ? { top: visibleBox.top + visibleBox.height + 230 < window.innerHeight ? visibleBox.top + visibleBox.height + 14 : Math.max(14, visibleBox.top - 214), left: Math.min(window.innerWidth - 350, Math.max(14, visibleBox.left)) }
      : (() => {
          const estimatedHeight = 122;
          const below = visibleBox.top + visibleBox.height + 12;
          const above = visibleBox.top - estimatedHeight - 12;
          const top = below + estimatedHeight < window.innerHeight - 10
            ? below
            : above > 58 ? above : 62;
          return { top, right: 10, left: 10 };
        })()
    : window.innerWidth > 640
      ? { top: 88, left: '50%', transform: 'translateX(-50%)' }
      : { top: 72, right: 10, left: 10 };

  return (
    <div className="live-tutorial-layer" aria-live="polite">
      {visibleBox ? <>
        <div className="live-shade top" style={{ height: visibleBox.top }}/>
        <div className="live-shade left" style={{ top: visibleBox.top, width: visibleBox.left, height: visibleBox.height }}/>
        <div className="live-shade right" style={{ top: visibleBox.top, left: visibleBox.left + visibleBox.width, height: visibleBox.height }}/>
        <div className="live-shade bottom" style={{ top: visibleBox.top + visibleBox.height }}/>
        <div className="live-target-ring" style={visibleBox}><MousePointer2 size={18}/></div>
        {step.action === 'next' && <div className="live-target-guard" style={visibleBox} aria-hidden="true"/>}
      </> : <div className="live-shade full"/>}
      <button className={`live-skip ${step.id === 'nav-account' ? 'avoid-account' : ''}`} type="button" onClick={() => finish('skipped')}>跳过教程 <X size={15}/></button>
      <section className={`live-coach ${visibleBox ? 'is-ready' : 'is-positioning'}`} style={cardStyle}>
        <header><span><Route size={14}/> 实战教学</span><b>{index + 1} / {liveSteps.length}</b></header>
        <h2>{step.title}</h2>
        <p>{visibleBox || step.action === 'next' ? step.text : '正在打开对应页面…'}</p>
        <footer>
          <button type="button" onClick={previous} disabled={index === 0}><ChevronLeft size={16}/>上一步</button>
          {step.action === 'next' && <button type="button" className="primary" onClick={next}>{index === liveSteps.length - 1 ? <><Check size={16}/>完成</> : <>下一步<ChevronRight size={16}/></>}</button>}
          {step.action === 'click' && <span><MousePointer2 size={15}/>请点击光圈中的真实控件</span>}
        </footer>
      </section>
    </div>
  );
}
