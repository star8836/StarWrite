'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bot, Check, ChevronLeft, ChevronRight, CircleHelp, FileStack, Focus,
  Group, Hash, Image as ImageIcon, LayoutGrid, MessageCircle, MousePointer2,
  PenLine, Search, Sparkles, Tags, Users, WandSparkles, X,
} from 'lucide-react';
import { useAuthStore } from '@/stores/auth';
import { START_LIVE_TUTORIAL_EVENT } from '@/components/LiveTutorial';

const TUTORIAL_VERSION = 'v3';
export const OPEN_TUTORIAL_EVENT = 'starwrite:open-tutorial';

type TutorialStep = {
  id: string;
  label: string;
  title: string;
  description: string;
  points: string[];
  icon: typeof Sparkles;
};

const steps: TutorialStep[] = [
  {
    id: 'welcome',
    label: '开始',
    title: '欢迎使用 StarWrite',
    description: '用几分钟了解从发现内容、开始创作到发布交流的主要流程。需要实际操作时，可随时进入实战教学。',
    points: ['快速概览只介绍功能，实战教学会引导你操作真实页面', '完成或跳过后，仍可从个人中心重新打开'],
    icon: Sparkles,
  },
  {
    id: 'discover',
    label: '发现',
    title: '浏览文章，找到感兴趣的作者',
    description: '首页提供推荐、随机和创作三个栏目，可搜索文章，并按时间、标签等条件筛选。',
    points: ['文章支持网格、列表和双列视图；卡片正文与图片区域可分别拖动切换', '“找用户”支持用户名或账号名；关注后可发消息并设置仅自己可见的备注'],
    icon: Search,
  },
  {
    id: 'editor',
    label: '创作',
    title: '在编辑器里完成一篇作品',
    description: '标题、正文、封面、媒体和标签都在同一页处理，也可开启专注写作并设置字数目标。',
    points: ['封面可裁切，正文图片或视频会插入到当前光标位置', '标题或正文尚未写完也会保存草稿；编辑已发布作品时，还可把历史版本另存为草稿合集'],
    icon: PenLine,
  },
  {
    id: 'ai',
    label: 'AI 辅助',
    title: '续写、风格改写与纠错',
    description: 'AI 续写会综合本篇正文与所有历史内容给出灰色建议，按 Tab 或“填充”后才会写入正文。',
    points: ['风格改写先生成预览，确认后才替换标题或正文', '参考文本分析后可命名保存为长期自定义风格', '纠错可检查正文或选区，每条建议都由你决定修正或忽略'],
    icon: WandSparkles,
  },
  {
    id: 'publish',
    label: '发布',
    title: '选择可见范围和发布位置',
    description: '公开、私密和仅标题控制阅读权限；点击发布后，再选择公共频道、已成立群组或两者。',
    points: ['群组内容只对群成员开放；公共频道中的展示仍受文章可见范围约束', '“发布为连续版本”只适用于编辑已发布作品，新版会加入同一版本链', '版本圆点表示文章历史版本；堆叠图片表示当前版本内的多张插图'],
    icon: FileStack,
  },
  {
    id: 'social',
    label: '交流',
    title: '聊天与私密群组',
    description: '关注用户后可发起聊天；未互相关注时发送条数会受限制。群邀请会作为聊天消息送达。',
    points: ['发起群组需至少邀请两位双向关注好友；两人都同意后，三人正式成群', '群主和管理员可改名、邀请及移出普通成员；仅群主可更换封面和设置管理员', '非群主成员可退出；成员少于三人时群组会自动解散'],
    icon: Group,
  },
  {
    id: 'profile',
    label: '个人中心',
    title: '集中管理内容与账号',
    description: '个人中心汇总作品、草稿、点赞评论、访问申请、系统通知和账号设置。',
    points: ['作品与草稿都支持网格、列表和双列视图', '粉丝与关注可从个人资料统计区进入', '以后可从“更多功能 → 新手教程”重新打开本引导'],
    icon: Users,
  },
];

function TutorialVisual({ step }: { step: TutorialStep }) {
  if (step.id === 'welcome') return (
    <div className="tour-browser">
      <div className="tour-browser-bar"><i /><i /><i /><span>StarWrite</span></div>
      <div className="tour-nav-demo"><span>首页</span><span>找用户</span><b>StarWrite</b><span>群组</span><span>创作</span></div>
      <div className="tour-home-demo"><span className="selected">推荐</span><span>随机</span><LayoutGrid size={17} /></div>
      <div className="tour-card-row">
        <article><img src="/onboarding-writing-cover.png" alt="" /><div><b>写在星光下</b><small>夜晚与未完成的故事</small></div></article>
        <article><img src="/onboarding-writing-cover.png" alt="" /><div><b>第三次修改</b><small>一篇文章的成长轨迹</small></div></article>
        <article><img src="/onboarding-writing-cover.png" alt="" /><div><b>窗边的手稿</b><small>今天 16:20 · 12 阅读</small></div></article>
      </div>
    </div>
  );
  if (step.id === 'discover') return (
    <div className="tour-discover-demo">
      <div className="tour-discover-search"><Search size={17}/><span><small>文章搜索</small>标题、正文或作者</span></div>
      <section><span><Hash size={15}/>科幻</span><span><Hash size={15}/>随笔</span><span><Hash size={15}/>自定义标签</span></section>
      <article><i>林</i><div><small>查找用户</small><b>林间来信</b><span>@forest</span></div><em>已关注</em></article>
      <div className="tour-layout-hint"><LayoutGrid size={15}/><span>网格</span><span>列表</span><span>双列</span></div>
    </div>
  );
  if (step.id === 'editor') return (
    <div className="tour-editor-demo">
      <div className="tour-editor-tools"><Focus size={15} /><span>专注写作</span><span>自动保存</span><span>目标字数</span></div>
      <div className="tour-cover-demo"><ImageIcon size={22} /><span>上传并裁切封面</span></div>
      <strong>在这里输入文章标题…</strong>
      <p>开始记录你的灵感，插入图片、视频或添加标签。</p>
      <div className="tour-editor-footer"><span><ImageIcon size={14} /> 插入图片</span><span><Tags size={14} /> 标签</span><span>1,360 / 2,000 字</span></div>
    </div>
  );
  if (step.id === 'ai') return (
    <div className="tour-ai-suite">
      <article>
        <i><Bot size={18}/></i><div><strong>续写</strong><span>综合当前正文与所有历史内容</span></div><kbd>Tab</kbd>
      </article>
      <article>
        <i><WandSparkles size={18}/></i><div><strong>风格改写</strong><span>选择预设或已保存的自定义风格</span></div><em>先预览</em>
      </article>
      <article>
        <i><Check size={18}/></i><div><strong>纠错</strong><span>逐条查看原因并决定是否修正</span></div><em>可忽略</em>
      </article>
      <p><span>参考文本分析</span>命名后可保存为长期预设</p>
    </div>
  );
  if (step.id === 'publish') return (
    <div className="tour-publish-demo">
      <div className="tour-visibility"><span className="active">公开</span><span>私密</span><span>仅标题</span></div>
      <strong>选择发布位置</strong>
      <label className="selected"><i><LayoutGrid size={17}/></i><span><b>公共频道</b><em>进入公共内容流</em></span><Check size={17}/></label>
      <label><i><Group size={17}/></i><span><b>周末写作社</b><em>仅群成员可访问</em></span><span className="tour-checkbox"/></label>
      <div className="tour-history-note"><FileStack size={16}/><span><b>连续版本</b><small>编辑已发布作品时可选</small></span></div>
      <div className="tour-card-legend">
        <span><i className="tour-history-dots"><b/><b/><b/></i><em><strong>版本圆点</strong><small>文章历史版本</small></em></span>
        <span><ImageIcon size={19}/><em><strong>堆叠图片</strong><small>当前版本内的插图</small></em></span>
      </div>
    </div>
  );
  if (step.id === 'social') return (
    <div className="tour-social-demo">
      <header><i><MessageCircle size={19}/></i><div><strong>群邀请会进入聊天</strong><span>可直接同意或拒绝</span></div></header>
      <div className="tour-invite-message"><i>林</i><p>邀请你加入「周末写作社」<small>16:18</small></p></div>
      <div className="tour-invite-actions"><span><Check size={14}/>同意加入</span><span><X size={14}/>拒绝</span></div>
      <section><div><Group size={18}/><span><b>三人成群</b><small>需两位双向关注好友同意</small></span></div><p><span>群主 / 管理员</span>改名、邀请、移出普通成员</p><p><span>仅群主</span>更换封面、设置管理员</p></section>
    </div>
  );
  if (step.id === 'profile') return (
    <div className="tour-profile-demo">
      <header><i>星</i><div><strong>我的个人中心</strong><span>作品、互动与设置都在这里</span></div><span>更多功能</span></header>
      <section><span>我的作品<small>12</small></span><span>草稿箱<small>3</small></span><span>我的点赞</span><span>我的评论</span><span>访问申请</span><span>系统通知</span></section>
      <footer><CircleHelp size={15}/><span>新手教程</span><small>随时重新打开</small></footer>
    </div>
  );
  return null;
}

export default function OnboardingTour() {
  const { user, isLoggedIn, initialized } = useAuthStore();
  const [open, setOpen] = useState(false);
  const [promptOpen, setPromptOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const step = steps[index];
  const storageKey = useMemo(() => user?.id ? `starwrite:onboarding:${TUTORIAL_VERSION}:${user.id}` : '', [user?.id]);
  const finish = useCallback((status: 'completed' | 'skipped') => {
    if (storageKey) localStorage.setItem(storageKey, status);
    setOpen(false);
  }, [storageKey]);

  useEffect(() => {
    const reopen = () => {
      const requestedStep = Number(new URLSearchParams(window.location.search).get('tutorialStep') || 1);
      setIndex(Math.min(steps.length - 1, Math.max(0, requestedStep - 1)));
      setOpen(true);
    };
    window.addEventListener(OPEN_TUTORIAL_EVENT, reopen);
    if (new URLSearchParams(window.location.search).get('tutorial') === '1') reopen();
    return () => window.removeEventListener(OPEN_TUTORIAL_EVENT, reopen);
  }, []);

  useEffect(() => {
    if (!initialized || !isLoggedIn || !storageKey || localStorage.getItem(storageKey) ||
        sessionStorage.getItem(storageKey + ':later')) return;
    const timer = window.setTimeout(() => setPromptOpen(true), 900);
    return () => window.clearTimeout(timer);
  }, [initialized, isLoggedIn, storageKey]);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') finish('skipped');
      if (event.key === 'ArrowRight') setIndex(value => Math.min(steps.length - 1, value + 1));
      if (event.key === 'ArrowLeft') setIndex(value => Math.max(0, value - 1));
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKey);
    };
  }, [finish, open]);

  useEffect(() => {
    const isPreview = new URLSearchParams(window.location.search).get('tutorial') === '1';
    if (!isLoggedIn && !isPreview) setOpen(false);
  }, [isLoggedIn]);

  if (promptOpen && !open) return <div className="onboarding-invite" role="dialog" aria-label="新手教程提示">
    <span><CircleHelp size={20}/></span>
    <div><strong>第一次使用 StarWrite？</strong><p>可以用几分钟了解浏览、创作和发布流程。</p>
      <div><button onClick={() => { sessionStorage.setItem(storageKey + ':later','1'); setPromptOpen(false); }}>稍后学习</button>
        <button onClick={() => { localStorage.setItem(storageKey,'skipped'); setPromptOpen(false); }}>不再提醒</button>
        <button className="primary" onClick={() => { setPromptOpen(false); setIndex(0); setOpen(true); }}>现在开始</button></div>
    </div>
  </div>;
  if (!open || !step) return null;
  const Icon = step.icon;

  return (
    <div className="onboarding-backdrop" role="presentation">
      <section className="onboarding-dialog" role="dialog" aria-modal="true" aria-labelledby="onboarding-title">
        <aside className="onboarding-rail">
          <div className="onboarding-brand"><Sparkles size={17}/><span>新手指南</span></div>
          <div className="onboarding-step-list">
            {steps.map((item, stepIndex) => {
              const StepIcon = item.icon;
              return <button key={item.id} className={stepIndex === index ? 'active' : stepIndex < index ? 'done' : ''} onClick={() => setIndex(stepIndex)}>
                <i>{stepIndex < index ? <Check size={13}/> : <StepIcon size={13}/>}</i><span>{item.label}</span>
              </button>;
            })}
          </div>
          <small>{index + 1} / {steps.length}</small>
        </aside>
        <main className="onboarding-main">
          <header className="onboarding-topbar">
            <div className="onboarding-mobile-progress"><span style={{ width: `${((index + 1) / steps.length) * 100}%` }}/></div>
            <button type="button" className="onboarding-live-link" onClick={() => { setOpen(false); window.dispatchEvent(new Event(START_LIVE_TUTORIAL_EVENT)); }}><MousePointer2 size={15}/>实战教学</button>
            <button type="button" className="onboarding-close" onClick={() => finish('skipped')} aria-label="关闭教程"><X size={19}/></button>
          </header>
          <div className="onboarding-content" key={step.id}>
            <div className="onboarding-copy">
              <span className="onboarding-eyebrow"><Icon size={14}/>{step.label}</span>
              <h2 id="onboarding-title">{step.title}</h2>
              <p>{step.description}</p>
              <ul>{step.points.map(point => <li key={point}><Check size={14}/><span>{point}</span></li>)}</ul>
            </div>
            <div className={`onboarding-visual step-${step.id}`}><TutorialVisual step={step}/></div>
          </div>
          <footer className="onboarding-footer">
            <div className="onboarding-dots">{steps.map((item, stepIndex) => <button key={item.id} className={stepIndex === index ? 'active' : ''} onClick={() => setIndex(stepIndex)} aria-label={`第 ${stepIndex + 1} 步`}/>)}</div>
            <div className="onboarding-actions">
              <button type="button" onClick={() => setIndex(value => Math.max(0, value - 1))} disabled={index === 0}><ChevronLeft size={17}/>上一步</button>
              {index < steps.length - 1
                ? <button type="button" className="primary" onClick={() => setIndex(value => value + 1)}>下一步<ChevronRight size={17}/></button>
                : <button type="button" className="primary" onClick={() => finish('completed')}><Check size={17}/>完成</button>}
            </div>
          </footer>
        </main>
      </section>
    </div>
  );
}
