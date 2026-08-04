'use client';

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Columns2, Grid2X2, List, MoreHorizontal, Search, Shield, Tags, Upload, UserMinus, X } from 'lucide-react';
import { api, mediaUrl } from '@/lib/api';
import { useAuthStore } from '@/stores/auth';
import ArticleCard from '@/components/ArticleCard';
import TextInputDialog from '@/components/TextInputDialog';
import DragSegmented from '@/components/DragSegmented';
import CustomSelect from '@/components/CustomSelect';
import ConfirmDialog from '@/components/ConfirmDialog';
import ImageCropper from '@/components/ImageCropper';
import TimeRangePicker from '@/components/TimeRangePicker';

export default function GroupDetailPage() {
  const id = Number(useParams().id);
  const router = useRouter();
  const { user } = useAuthStore();
  const [group, setGroup] = useState<any>(null);
  const [articles, setArticles] = useState<any[]>([]);
  const [articlePage, setArticlePage] = useState(1);
  const [articleTotal, setArticleTotal] = useState(0);
  const [showManage, setShowManage] = useState(false);
  const [managePinned, setManagePinned] = useState(false);
  const manageRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [activeTab, setActiveTab] = useState<'recommend' | 'random'>('recommend');
  const [sort, setSort] = useState<'default' | 'time' | 'likes' | 'comments'>('default');
  const [scope, setScope] = useState<'all' | 'public' | 'mine'>('all');
  const [days, setDays] = useState('0');
  const [customRange, setCustomRange] = useState({from:'',to:''});
  const [customTimeOpen, setCustomTimeOpen] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [tagKeyword, setTagKeyword] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [showTags, setShowTags] = useState(false);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [tagCatalog, setTagCatalog] = useState<any[]>([]);
  const [addingTag, setAddingTag] = useState(false);
  const [customTagName, setCustomTagName] = useState('');
  const [creatingTag, setCreatingTag] = useState(false);
  const [layout, setLayout] = useState<'grid' | 'list' | 'double'>('grid');
  const [remarkDialog, setRemarkDialog] = useState(false);
  const [renameDialog, setRenameDialog] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [coverCropFile, setCoverCropFile] = useState<File | null>(null);
  const [confirmAction, setConfirmAction] = useState<{type:'leave'|'remove'|'destroy'; member?:any} | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [inviteDialog, setInviteDialog] = useState(false);
  const [inviteFriends, setInviteFriends] = useState<any[]>([]);
  const [inviteFriendPage, setInviteFriendPage] = useState(1);
  const [inviteFriendTotal, setInviteFriendTotal] = useState(0);
  const [inviteSelected, setInviteSelected] = useState<any[]>([]);
  const [inviteKeyword, setInviteKeyword] = useState('');
  const [inviteBusy, setInviteBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      const [detail, feed] = await Promise.all([api.getGroup(id), api.getGroupArticles(id)]);
      setGroup(detail); setArticles(feed.records || []); setArticlePage(1); setArticleTotal(Number(feed.total || 0));
    } catch (e: any) { setError(e.message || '群组加载失败'); }
  }, [id]);
  useEffect(() => { if (id) void load(); }, [id, load]);
  async function loadMoreArticles() {
    try {
      const next=articlePage+1;
      const feed=await api.getGroupArticles(id,next,20);
      setArticles(current => [...current,...(feed.records || []).filter(item => !current.some(existing => existing.id === item.id))]);
      setArticlePage(next); setArticleTotal(Number(feed.total || 0));
    } catch (e:any) { setActionError(e.message || '群文章加载失败'); }
  }
  useEffect(() => {
    api.getTags().then(setTagCatalog)
      .catch(() => setActionError('标签目录暂时无法加载，群组内容仍可正常浏览'));
  }, []);
  useEffect(() => {
    const outside=(event:PointerEvent) => {
      if (managePinned && !manageRef.current?.contains(event.target as Node)) {
        setManagePinned(false); setShowManage(false);
      }
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [managePinned]);
  const manager = useMemo(() => ['owner', 'admin'].includes(group?.myRole), [group]);
  const owner = group?.ownerId === user?.id;

  async function rename(value:string) {
    try { setActionError(''); await api.renameGroup(id, value); await load(); } catch (e: any) { setActionError(e.message || '修改群名称失败'); }
  }
  async function remark(value:string) {
    try { setActionError(''); await api.setGroupRemark(id, value); await load(); } catch (e: any) { setActionError(e.message || '设置群备注失败'); }
  }
  async function uploadCover(file:File) {
    setUploadingCover(true);
    try { const path=await api.uploadFile(file, user?.role === 'admin'); await api.updateGroupCover(id, path); await load(); setShowManage(false); }
    catch (e:any) { setActionError(e.message || '群封面上传失败'); }
    finally { setUploadingCover(false); setCoverCropFile(null); }
  }
  async function leave() {
    try { await api.leaveGroup(id); router.push('/groups'); } catch (e: any) { setActionError(e.message || '退出群组失败'); }
  }
  async function remove(member: any) {
    try { await api.kickGroupMember(id, member.id); await load(); } catch (e: any) { setActionError(e.message || '移出成员失败'); }
  }
  async function role(member: any) {
    try { await api.setGroupMemberRole(id, member.id, member.role !== 'admin'); await load(); } catch (e: any) { setActionError(e.message || '修改管理员权限失败'); }
  }
  async function destroy() {
    try { await api.deleteGroup(id); router.push('/groups'); } catch (e: any) { setActionError(e.message || '删除群组失败'); }
  }
  async function runConfirmedAction() {
    if (!confirmAction) return;
    setConfirmBusy(true);
    try {
      if (confirmAction.type === 'leave') await leave();
      if (confirmAction.type === 'remove') await remove(confirmAction.member);
      if (confirmAction.type === 'destroy') await destroy();
      setConfirmAction(null);
    } finally { setConfirmBusy(false); }
  }
  const availableTags = useMemo<string[]>(() => Array.from(new Set<string>([
    ...tagCatalog.map(tag => String(tag.name || tag)),
    ...articles.flatMap(article => (article.tags || []).map((tag:any) => String(tag.name || tag))),
  ])), [articles, tagCatalog]);
  const filteredTags = useMemo(() => {
    const query=tagKeyword.trim().toLocaleLowerCase();
    return query ? availableTags.filter(tag => tag.toLocaleLowerCase().includes(query)) : availableTags;
  }, [availableTags, tagKeyword]);
  const visibleArticles = useMemo(() => {
    let items=[...articles];
    if (scope === 'public') items=items.filter(article => article.publishScope === 'public');
    if (scope === 'mine') items=items.filter(article => Number(article.userId || article.authorId) === Number(user?.id));
    if (customRange.from) {
      const from=new Date(`${customRange.from}T00:00:00`).getTime();
      const to=customRange.to ? new Date(`${customRange.to}T23:59:59.999`).getTime() : Number.POSITIVE_INFINITY;
      items=items.filter(article => {
        const time=new Date(article.currentVersionPublishedAt || article.createdAt).getTime();
        return time >= from && time <= to;
      });
    } else if (days !== '0') {
      const after=Date.now() - Number(days) * 86400000;
      items=items.filter(article => new Date(article.currentVersionPublishedAt || article.createdAt).getTime() >= after);
    }
    if (keyword.trim()) {
      const query=keyword.trim().toLocaleLowerCase();
      items=items.filter(article => `${article.title || ''} ${article.content || article.excerpt || ''} ${article.authorName || article.nickname || ''}`.toLocaleLowerCase().includes(query));
    }
    if (selectedTags.length) items=items.filter(article => {
      const names=(article.tags || []).map((tag:any) => String(tag.name || tag));
      return selectedTags.every(tag => names.includes(tag));
    });
    if (activeTab === 'random') return items.sort((a,b) => ((Number(a.id) * 9301 + 49297) % 233280) - ((Number(b.id) * 9301 + 49297) % 233280));
    if (sort === 'likes') return items.sort((a,b) => Number(b.likeCount || 0) - Number(a.likeCount || 0));
    if (sort === 'comments') return items.sort((a,b) => Number(b.commentCount || 0) - Number(a.commentCount || 0));
    if (sort === 'default') return items.sort((a,b) => Number(b.likeCount || 0) * 3 + Number(b.viewCount || 0) - Number(a.likeCount || 0) * 3 - Number(a.viewCount || 0));
    return items.sort((a,b) => new Date(b.currentVersionPublishedAt || b.createdAt).getTime() - new Date(a.currentVersionPublishedAt || a.createdAt).getTime());
  }, [articles, activeTab, customRange, days, keyword, scope, selectedTags, sort, user?.id]);

  async function createFilterTag() {
    const value=customTagName.trim();
    if (!value) return;
    setCreatingTag(true);
    try {
      await api.createTag(value);
      setTagCatalog(await api.getTags());
      setSelectedTags(items => items.includes(value) ? items : [...items,value]);
      setCustomTagName(''); setAddingTag(false);
    } catch (e:any) { setActionError(e.message || '创建标签失败'); }
    finally { setCreatingTag(false); }
  }

  async function openInviteDialog() {
    setInviteDialog(true); setInviteSelected([]); setInviteKeyword(''); setActionError('');
  }
  const loadInviteFriends = useCallback(async (page = 1, append = false, search = inviteKeyword) => {
    try {
      const result=await api.getMutualFriends(page,20,search);
      const currentIds=new Set((group.members || []).map((member:any) => Number(member.id)));
      const available=(result.records || []).filter((friend:any) => !currentIds.has(Number(friend.id)));
      setInviteFriends(current => append ? [...current,...available.filter((item:any) => !current.some(existing => existing.id === item.id))] : available);
      setInviteFriendPage(page); setInviteFriendTotal(Number(result.total || 0));
    } catch (e:any) { setActionError(e.message || '好友列表加载失败'); }
  }, [group, inviteKeyword]);
  useEffect(() => {
    if (!inviteDialog) return;
    const timer=window.setTimeout(() => { void loadInviteFriends(1,false,inviteKeyword); },250);
    return () => window.clearTimeout(timer);
  }, [inviteDialog, inviteKeyword, loadInviteFriends]);

  async function sendInvitations(event:FormEvent) {
    event.preventDefault();
    if (!inviteSelected.length) return;
    setInviteBusy(true);
    try {
      await api.inviteGroupMembers(id, inviteSelected.map(friend => Number(friend.id)));
      setInviteDialog(false); setInviteSelected([]); await load();
    } catch (e:any) { setActionError(e.message || '发送群邀请失败'); }
    finally { setInviteBusy(false); }
  }

  if (error) return <div className="group-empty"><h2>{error}</h2><Link href="/groups">返回群组</Link></div>;
  if (!group) return <div className="group-loading">正在进入群组…</div>;
  return <div className="group-detail page-swap">
    <div className="group-detail-page-layout">
      <main className="group-detail-main">
        <header className="group-detail-hero">
          <Link href="/groups"><ArrowLeft size={19} /></Link>
          <span className="group-card-mark large">{group.coverImage ? <img src={mediaUrl(group.coverImage)} alt="群封面" /> : String(group.displayName || group.name)[0]}</span>
          <div><span className="eyebrow">{group.status === 'forming' ? 'FORMING' : 'PRIVATE GROUP'}</span><h1>{group.displayName || group.name}</h1>{group.remark && <small>原群名：{group.name}</small>}<p>{group.memberCount} 位成员 · {group.status === 'forming' ? `${group.acceptedCount}/2 位受邀用户已同意` : '仅成员可见'}</p></div>
          <div ref={manageRef} className="group-manage-popover" onMouseEnter={() => setShowManage(true)} onMouseLeave={() => { if (!managePinned) setShowManage(false); }}>
            <button className="group-more" onClick={event => { event.stopPropagation(); const next=!managePinned; setManagePinned(next); setShowManage(next); }} aria-expanded={showManage}><MoreHorizontal /></button>
            {showManage && <div className="group-menu">
              <div className="group-menu-members">
                <header><strong>群成员</strong><span>{group.memberCount}</span></header>
                <div>{group.members?.map((member:any) => <article key={member.id}>
                  <Link href={`/user/${member.id}`} onClick={() => { setShowManage(false); setManagePinned(false); }}>
                    <span>{member.avatar?<img src={mediaUrl(member.avatar)} alt=""/>:member.displayName[0]}</span>
                    <div><strong>{member.displayName}</strong><small>{member.role==='owner'?'群主':member.role==='admin'?'管理员':'成员'}</small></div>
                  </Link>
                  {manager && member.role!=='owner' && member.id!==user?.id && <div className="group-menu-member-actions">
                    {owner && <button type="button" title={member.role==='admin'?'取消管理员':'设为管理员'} onClick={() => role(member)}><Shield size={14}/></button>}
                    <button type="button" title="移出群组" onClick={() => setConfirmAction({type:'remove',member})}><UserMinus size={14}/></button>
                  </div>}
                </article>)}</div>
              </div>
              <div className="group-menu-actions">
                <button onClick={() => setRemarkDialog(true)}>设置群备注</button>
                {manager && <button onClick={() => setRenameDialog(true)}>修改群名称</button>}
                {manager && group.status === 'active' && <button onClick={openInviteDialog}>邀请新成员</button>}
                {owner && <label className="group-cover-menu"><Upload size={14} />{uploadingCover ? '上传中…' : '更换并裁切群封面'}<input type="file" accept="image/png,image/jpeg,image/gif,image/webp,image/bmp" onChange={event => { const file=event.target.files?.[0]; if (file) setCoverCropFile(file); event.currentTarget.value=''; }} /></label>}
                {!owner && <button className="danger" onClick={() => setConfirmAction({type:'leave'})}>退出群组</button>}
                {owner && <button className="danger" onClick={() => setConfirmAction({type:'destroy'})}>删除群组</button>}
              </div>
            </div>}
          </div>
        </header>

        {group.status === 'forming' ? <div className="group-forming-note"><b>群组正在组建中</b><p>两位受邀好友都同意后，将开放群内文章发布与浏览。</p></div> :
        <section className="group-feed-home discover-page">
          <div className="discover-toolbar group-discover-toolbar">
            <DragSegmented className="home-tabs group-home-tabs" options={[{value:'recommend',label:'推荐'},{value:'random',label:'随机'}]} value={activeTab} onChange={setActiveTab} ariaLabel="群文章栏目" />
            <DragSegmented className="view-tabs" options={[{value:'grid',label:<Grid2X2 size={17}/>,ariaLabel:'网格布局'},{value:'list',label:<List size={18}/>,ariaLabel:'列表布局'},{value:'double',label:<Columns2 size={18}/>,ariaLabel:'双列布局'}]} value={layout} onChange={setLayout} ariaLabel="文章布局" />
          </div>
          <section className="filter-panel group-filter-panel">
            <div className="filter-main-row recommend-filter-row">
              <DragSegmented className="compact-tabs scope-tabs" options={[{value:'all',label:'全部'},{value:'public',label:'仅公开'},{value:'mine',label:'我的'}]} value={scope} onChange={setScope} ariaLabel="可见范围" />
              {activeTab === 'recommend' && <CustomSelect value={sort} onChange={value => setSort(value as typeof sort)} ariaLabel="群文章排序" options={[{value:'default',label:'默认排序'},{value:'time',label:'最新发布'},{value:'likes',label:'最多点赞'},{value:'comments',label:'最多评论'}]} />}
              <CustomSelect value={customRange.from ? 'custom' : days} onChange={value => { if (value === 'custom') setCustomTimeOpen(true); else { setCustomRange({from:'',to:''}); setDays(value); } }} ariaLabel="群文章时间范围" options={[{value:'0',label:'所有时间'},{value:'1',label:'今天'},{value:'3',label:'近三天'},{value:'7',label:'近一周'},{value:'30',label:'近一月'},{value:'custom',label:'自定义时间'}]} />
              <button className={`filter-button ${showTags || selectedTags.length ? 'active' : ''}`} onClick={() => setShowTags(value => !value)}><Tags size={15}/> 标签{selectedTags.length ? ` ${selectedTags.length}` : ''}</button>
              <button className={`filter-button search-toggle ${showSearch || keyword ? 'active' : ''}`} onClick={() => setShowSearch(value => !value)}><Search size={15}/> 搜索</button>
              <span className="result-count">{visibleArticles.length} 篇</span>
            </div>
            {showTags && <div className="tag-filter animate-slide-down"><div className="tag-filter-title"><span>选择群内文章标签</span>{selectedTags.length > 0 && <button onClick={() => setSelectedTags([])}>清空</button>}</div><div className="tag-search-box"><Search size={15}/><input value={tagKeyword} onChange={event => setTagKeyword(event.target.value)} placeholder="搜索系统标签或用户自定义标签"/>{tagKeyword && <button onClick={() => setTagKeyword('')} aria-label="清空标签搜索"><X size={14}/></button>}</div><div className="tag-cloud">{filteredTags.length ? filteredTags.map(tag => <button key={tag} className={selectedTags.includes(tag)?'selected':''} onClick={() => setSelectedTags(items => items.includes(tag) ? items.filter(item => item !== tag) : [...items,tag])}>#{tag}</button>) : <span className="tag-no-result">{tagKeyword ? '没有找到这个标签' : '当前群内文章暂无标签'}</span>}{!tagKeyword.trim() && (addingTag ? <span className="add-tag-editor"><input value={customTagName} onChange={event => setCustomTagName(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') createFilterTag(); if (event.key === 'Escape') { setAddingTag(false); setCustomTagName(''); } }} placeholder="输入标签" maxLength={50} autoFocus/><button onClick={createFilterTag} disabled={!customTagName.trim() || creatingTag}>{creatingTag?'…':'确定'}</button><button onClick={() => { setAddingTag(false); setCustomTagName(''); }} aria-label="取消添加"><X size={12}/></button></span> : <button className="add-tag-button" onClick={() => setAddingTag(true)}>＋ 添加标签</button>)}</div></div>}
            {showSearch && <div className="search-filter animate-slide-down"><div className="search-input-wrap"><Search size={16}/><input value={keyword} onChange={event => setKeyword(event.target.value)} placeholder="搜索群内标题、正文或作者" autoFocus />{keyword && <button onClick={() => setKeyword('')} aria-label="清空搜索"><X size={15}/></button>}</div></div>}
          </section>
          {visibleArticles.length === 0 ? <div className="group-empty compact"><h2>还没有群文章</h2><p>成为第一个在这里发布作品的人。</p></div> :
            <div className={layout === 'grid' ? 'article-grid group-article-results' : layout === 'double' ? 'article-double group-article-results' : 'article-list group-article-results'}>{visibleArticles.map(article => <ArticleCard key={article.id} article={article} layout={layout} />)}</div>}
          {articles.length < articleTotal && <button type="button" className="feed-load-more" onClick={loadMoreArticles}>加载更多群文章（{articles.length}/{articleTotal}）</button>}
        </section>}
        {actionError && <p className="group-error group-action-error" role="alert">{actionError}<button type="button" onClick={() => setActionError('')} aria-label="关闭提示"><X size={14}/></button></p>}
      </main>
      <aside className="group-members"><h2>群成员 <b>{group.memberCount}</b></h2>{group.members?.map((member: any) => <article key={member.id}>
          <Link href={`/user/${member.id}`}><span>{member.avatar ? <img src={mediaUrl(member.avatar)} alt="" /> : member.displayName[0]}</span><div><strong>{member.displayName}</strong><small>{member.role === 'owner' ? '群主' : member.role === 'admin' ? '管理员' : '成员'}</small></div></Link>
          {manager && member.role !== 'owner' && member.id !== user?.id && <div>{owner && <button title={member.role === 'admin' ? '取消管理员' : '设为管理员'} onClick={() => role(member)}><Shield size={15} /></button>}<button title="移出群组" onClick={() => setConfirmAction({type:'remove',member})}><UserMinus size={15} /></button></div>}
        </article>)}</aside>
    </div>
    <TextInputDialog open={remarkDialog} title="设置群备注" description="群备注只对你可见，留空保存即可删除。" initialValue={group.remark || ''} placeholder="输入群备注" onCancel={() => setRemarkDialog(false)} onConfirm={remark} />
    <TextInputDialog open={renameDialog} title="修改群名称" description="新群名会对所有群成员显示。" initialValue={group.name || ''} placeholder="输入新的群名称" allowEmpty={false} onCancel={() => setRenameDialog(false)} onConfirm={rename} />
    <ConfirmDialog open={!!confirmAction} title={confirmAction?.type === 'destroy' ? '删除这个群组？' : confirmAction?.type === 'leave' ? '退出这个群组？' : `移出 ${confirmAction?.member?.displayName || '该成员'}？`} description={confirmAction?.type === 'destroy' ? '删除后群内容将不再对成员可见，此操作无法撤销。' : confirmAction?.type === 'leave' ? '退出后你将无法继续查看群内内容；群人数少于 3 人时会自动解散。' : '该成员会立即失去群内文章的访问权限；若群人数少于 3 人，群组将自动解散。'} confirmLabel={confirmAction?.type === 'destroy' ? '删除群组' : confirmAction?.type === 'leave' ? '确认退出' : '移出成员'} danger busy={confirmBusy} onCancel={() => setConfirmAction(null)} onConfirm={runConfirmedAction} />
    {coverCropFile && <ImageCropper file={coverCropFile} title="裁切群封面" initialAspect={1} aspects={[1]} onCancel={() => setCoverCropFile(null)} onConfirm={uploadCover} />}
    {customTimeOpen && <TimeRangePicker title="自定义时间" from={customRange.from} to={customRange.to} onClose={() => setCustomTimeOpen(false)} onApply={(from,to) => { setCustomRange({from,to}); setCustomTimeOpen(false); }} />}
    {inviteDialog && <div className="group-modal-backdrop" onMouseDown={() => setInviteDialog(false)}><form className="group-create-modal group-invite-modal" onSubmit={sendInvitations} onMouseDown={event => event.stopPropagation()}><header><div><span className="eyebrow">INVITE MEMBERS</span><h2>邀请新成员</h2></div><button type="button" onClick={() => setInviteDialog(false)} aria-label="关闭"><X size={20}/></button></header><label>选择双向关注好友<div className="group-search"><Search size={17}/><input value={inviteKeyword} onChange={event => setInviteKeyword(event.target.value)} placeholder="搜索好友，快速定位"/></div></label>{inviteSelected.length > 0 && <div className="group-selected">{inviteSelected.map(friend => <button type="button" key={friend.id} onClick={() => setInviteSelected(items => items.filter(item => item.id !== friend.id))}>{friend.nickname || friend.username}<X size={13}/></button>)}</div>}<div className="group-search-results group-friend-list">{inviteFriends.length ? inviteFriends.map(friend => { const chosen=inviteSelected.some(item => item.id === friend.id); return <button type="button" key={friend.id} className={chosen?'selected':''} onClick={() => setInviteSelected(items => chosen ? items.filter(item => item.id !== friend.id) : [...items,friend])}><span>{friend.avatar?<img src={mediaUrl(friend.avatar)} alt=""/>:(friend.nickname || friend.username)[0]}</span><div><strong>{friend.nickname || friend.username}</strong><small>@{friend.username} · 双向关注</small></div><b>{chosen?'已选中 ✓':'点击选择'}</b></button>; }) : <p>{inviteKeyword?'没有匹配的好友':'暂无可邀请的双向关注好友'}</p>}{inviteFriends.length < inviteFriendTotal && <button type="button" className="group-friend-load-more" onClick={() => loadInviteFriends(inviteFriendPage+1,true)}>加载更多双向好友</button>}</div><p className="group-rule">邀请将作为聊天消息送达，对方同意后会立即加入群组。</p><footer><button type="button" onClick={() => setInviteDialog(false)}>取消</button><button type="submit" disabled={inviteBusy || !inviteSelected.length}>{inviteBusy?'发送中…':`发送 ${inviteSelected.length} 份邀请`}</button></footer></form></div>}
  </div>;
}
