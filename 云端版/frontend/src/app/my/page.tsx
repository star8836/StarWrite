'use client';

import { useEffect, useMemo, useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { api, mediaUrl } from '@/lib/api';
import { formatDate, formatDateTime } from '@/lib/date';
import { useAuthStore } from '@/stores/auth';
import DragSegmented from '@/components/DragSegmented';
import CustomSelect from '@/components/CustomSelect';
import ImageCropper from '@/components/ImageCropper';
import ConfirmDialog from '@/components/ConfirmDialog';
import TextInputDialog from '@/components/TextInputDialog';
import useContentTransition from '@/hooks/useContentTransition';
import ArticleCard from '@/components/ArticleCard';
import { OPEN_TUTORIAL_EVENT } from '@/components/OnboardingTour';
import { useUIStore } from '@/stores/ui';
import { Bookmark, CircleHelp, Clock3, Columns2, Flag, Grid2X2, List, Mail, Menu, MoreHorizontal, RotateCcw, Settings, ShieldCheck, Trash2, X } from 'lucide-react';

type TabType = 'articles' | 'drafts' | 'bookmarks' | 'history' | 'trash' | 'likes' | 'comments' | 'settings' | 'notifications' | 'reports' | 'admin' | 'access-reqs';

const isSystemNotification = (type: string) =>
  type === 'system' || type === 'follow' || type === 'follow_new_article' || type === 'follow_new_version' || type.startsWith('group_');

export default function MyProfilePage() {
  const router = useRouter();
  const { className: contentTransitionClass, transition: transitionContent } = useContentTransition();
  const { user: currentUser, isLoggedIn, initialized, logout } = useAuthStore();
  const { layout, setLayout } = useUIStore();
  const [tab, setTab] = useState<TabType>('articles');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  const [showFollowManager, setShowFollowManager] = useState(false);
  const [managedFollowUserId, setManagedFollowUserId] = useState<number | null>(null);
  const [adminFollowView, setAdminFollowView] = useState<'followers' | 'following'>('following');
  const [loading, setLoading] = useState(true);

  const [stats, setStats] = useState<any>(null);
  const [articles, setArticles] = useState<any[]>([]);
  const [articlePage, setArticlePage] = useState(1);
  const [articleTotal, setArticleTotal] = useState(0);
  const [drafts, setDrafts] = useState<any[]>([]);
  const [draftPage, setDraftPage] = useState(1);
  const [draftTotal, setDraftTotal] = useState(0);
  const [likedArticles, setLikedArticles] = useState<any[]>([]);
  const [likedPage, setLikedPage] = useState(1);
  const [likedTotal, setLikedTotal] = useState(0);
  const [bookmarks, setBookmarks] = useState<any[]>([]);
  const [bookmarkPage, setBookmarkPage] = useState(1);
  const [bookmarkTotal, setBookmarkTotal] = useState(0);
  const [bookmarkFolders, setBookmarkFolders] = useState<any[]>([]);
  const [selectedBookmarkFolderId, setSelectedBookmarkFolderId] = useState<number | null>(null);
  const [bookmarkFolderDialog, setBookmarkFolderDialog] = useState<{ mode:'create'|'rename'; folder?:any } | null>(null);
  const [bookmarkFolderToDelete, setBookmarkFolderToDelete] = useState<any | null>(null);
  const [myReports, setMyReports] = useState<any[]>([]);
  const [historyItems, setHistoryItems] = useState<any[]>([]);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historyPage, setHistoryPage] = useState(1);
  const [trashItems, setTrashItems] = useState<any[]>([]);
  const [trashTotal, setTrashTotal] = useState(0);
  const [trashPage, setTrashPage] = useState(1);
  const [confirmClearHistory, setConfirmClearHistory] = useState(false);
  const [trashDeleteTarget, setTrashDeleteTarget] = useState<any | null>(null);
  const [myComments, setMyComments] = useState<any[]>([]);
  const [receivedComments, setReceivedComments] = useState<any[]>([]);
  const [myCommentPage, setMyCommentPage] = useState(1);
  const [myCommentTotal, setMyCommentTotal] = useState(0);
  const [receivedCommentPage, setReceivedCommentPage] = useState(1);
  const [receivedCommentTotal, setReceivedCommentTotal] = useState(0);
  const [commentDeleteTarget, setCommentDeleteTarget] = useState<any | null>(null);
  const [commentTab, setCommentTab] = useState<'sent' | 'received'>('sent');
  const [likeTab, setLikeTab] = useState<'sent' | 'received'>('sent');
  const [notifications, setNotifications] = useState<any[]>([]);
  const [notificationPage, setNotificationPage] = useState(1);
  const [notificationTotal, setNotificationTotal] = useState(0);
  const [notificationFilter, setNotificationFilter] = useState<'all'|'unread'>('all');
  const [notificationType, setNotificationType] = useState<'all'|'system'|'comment'|'like'|'follow'|'group'|'access'>('all');
  const [notificationKeyword, setNotificationKeyword] = useState('');
  const [showNotificationPreferences, setShowNotificationPreferences] = useState(false);
  const [notificationPreferences, setNotificationPreferences] = useState<Record<string, boolean>>({});
  const [notificationConfirm, setNotificationConfirm] = useState<'selected'|'read'|'all'|null>(null);
  const [notificationSelectionMode, setNotificationSelectionMode] = useState(false);
  const [selectedNotificationIds, setSelectedNotificationIds] = useState<Set<number>>(new Set());
  const [notificationPageIds, setNotificationPageIds] = useState<number[]>([]);
  const [notificationError, setNotificationError] = useState('');
  const [notificationBusy, setNotificationBusy] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadLikes, setUnreadLikes] = useState(0);
  const [unreadComments, setUnreadComments] = useState(0);
  const [unreadAccessReqs, setUnreadAccessReqs] = useState(0);
  const [justArrivedIds, setJustArrivedIds] = useState<Set<number>>(new Set());

  const [myProfile, setMyProfile] = useState<any>(null);
  const [myFollowers, setMyFollowers] = useState<any[]>([]);
  const [myFollowing, setMyFollowing] = useState<any[]>([]);
  const [followerPage, setFollowerPage] = useState(1);
  const [followerTotal, setFollowerTotal] = useState(0);
  const [followingPage, setFollowingPage] = useState(1);
  const [followingTotal, setFollowingTotal] = useState(0);

  const [nickname, setNickname] = useState('');
  const [avatar, setAvatar] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarCropFile, setAvatarCropFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);
  const [showDeleteAccountModal, setShowDeleteAccountModal] = useState(false);
  const [deleteAccountPassword, setDeleteAccountPassword] = useState('');
  const [deleteAccountConfirm, setDeleteAccountConfirm] = useState('');
  const [deleteAccountError, setDeleteAccountError] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);

  const [accountEmail, setAccountEmail] = useState('');
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [newEmailAddress, setNewEmailAddress] = useState('');
  const [emailVerificationCode, setEmailVerificationCode] = useState('');
  const [emailPassword, setEmailPassword] = useState('');
  const [emailDevelopmentCode, setEmailDevelopmentCode] = useState('');
  const [emailCodeCooldown, setEmailCodeCooldown] = useState(0);
  const [emailSettingsError, setEmailSettingsError] = useState('');
  const [emailSettingsBusy, setEmailSettingsBusy] = useState(false);
  const [showBadge, setShowBadge] = useState(true);

  const [myAccessRequests, setMyAccessRequests] = useState<any[]>([]);
  const [pendingRequests, setPendingRequests] = useState<any[]>([]);
  const [myAccessPage, setMyAccessPage] = useState(1);
  const [myAccessTotal, setMyAccessTotal] = useState(0);
  const [pendingAccessPage, setPendingAccessPage] = useState(1);
  const [pendingAccessTotal, setPendingAccessTotal] = useState(0);
  const [detailRequest, setDetailRequest] = useState<any>(null);
  const [showFollowerPanel, setShowFollowerPanel] = useState<'followers' | 'following' | null>(null);

  const [userRole, setUserRole] = useState('');
  const [adminStats, setAdminStats] = useState<any>(null);
  const [adminUsers, setAdminUsers] = useState<any[]>([]);
  const [adminUserKeyword, setAdminUserKeyword] = useState('');
  const [adminUserFilter, setAdminUserFilter] = useState<'all' | 'active' | 'banned' | 'muted' | 'admin'>('all');
  const [adminUserPage, setAdminUserPage] = useState(1);
  const [adminUserTotal, setAdminUserTotal] = useState(0);
  const [adminUserPages, setAdminUserPages] = useState(1);
  const [adminFollows, setAdminFollows] = useState<any[]>([]);
  const [adminFollowPage, setAdminFollowPage] = useState(1);
  const [adminFollowTotal, setAdminFollowTotal] = useState(0);
  const [adminReports, setAdminReports] = useState<any[]>([]);
  const [accessBans, setAccessBans] = useState<any[]>([]);
  const [adminReportStatus, setAdminReportStatus] = useState<'pending' | 'resolved' | 'rejected' | 'all'>('pending');
  const [adminRestriction, setAdminRestriction] = useState<{ user: any; kind: 'ban' | 'mute' | 'ban_ip' | 'ban_device' } | null>(null);
  const [restrictionDuration, setRestrictionDuration] = useState<number | 'custom'>(60);
  const [restrictionUntil, setRestrictionUntil] = useState('');
  const [broadcastContent, setBroadcastContent] = useState('');
  const [broadcastRecipientCount, setBroadcastRecipientCount] = useState(0);
  const [broadcastJobs, setBroadcastJobs] = useState<any[]>([]);
  const [broadcastBusy, setBroadcastBusy] = useState(false);
  const [showBroadcastConfirmation, setShowBroadcastConfirmation] = useState(false);
  const [broadcastCancelTarget, setBroadcastCancelTarget] = useState<any | null>(null);
  const [auditEvents, setAuditEvents] = useState<any[]>([]);
  const [adminNotice, setAdminNotice] = useState<{ title:string; message:string } | null>(null);
  const [pageNotice, setPageNotice] = useState('');
  const [pendingAdminAction, setPendingAdminAction] = useState<{ kind:'unban'|'delete_articles'|'delete_user'|'delete_follow'; target:any } | null>(null);
  const [reportResolutionTarget, setReportResolutionTarget] = useState<{ report:any; status:'resolved'|'rejected' } | null>(null);
  // 定时器和页签副作用始终调用本次渲染的最新版操作，避免闭包持有旧筛选条件。
  const pageActionsRef = useRef<Record<string, (...args: any[]) => any>>({});

  useEffect(() => {
    if (!initialized) return;
    if (!isLoggedIn) { router.push('/login'); return; }
    setNickname(currentUser?.nickname || currentUser?.username || '');
    setAvatar(currentUser?.avatar || '');
    pageActionsRef.current.loadData();
    pageActionsRef.current.loadUserInfo();
    pageActionsRef.current.loadMyProfile();
    pageActionsRef.current.loadNotifications();
    pageActionsRef.current.loadPendingRequests();
  }, [currentUser?.avatar, currentUser?.nickname, currentUser?.username, initialized, isLoggedIn, router]);

  useEffect(() => {
    if (!isLoggedIn) return;
    const timer = window.setInterval(async () => {
      try {
        const count = await api.getNotificationUnreadCount();
        if (count > 0 && document.visibilityState === 'visible') pageActionsRef.current.loadNotifications(1, false);
      } catch {}
    }, 30000);
    return () => window.clearInterval(timer);
  }, [isLoggedIn]);

  useEffect(() => {
    const actions = pageActionsRef.current;
    if (tab === 'articles') actions.loadArticles();
    else if (tab === 'drafts') actions.loadDrafts();
    else if (tab === 'bookmarks') { actions.loadBookmarkFolders(); actions.loadBookmarks(1, false); }
    else if (tab === 'history') actions.loadHistory(1, false);
    else if (tab === 'trash') actions.loadTrash(1, false);
    else if (tab === 'likes') { actions.loadLiked(); actions.markAllTypeAsRead('like'); }
    else if (tab === 'comments') { actions.loadComments(); actions.markAllTypeAsRead('comment'); }
    else if (tab === 'notifications') actions.markAllSystemNotificationsAsRead();
    else if (tab === 'reports') actions.loadMyReports();
    else if (tab === 'admin') actions.loadAdminData();
    else if (tab === 'access-reqs') { actions.loadMyAccessRequests(); actions.loadPendingRequests(); actions.markAllTypeAsRead('access_req'); actions.markAllTypeAsRead('access_resp'); }
  }, [tab]);

  useEffect(() => {
    if (tab === 'notifications') pageActionsRef.current.loadNotifications(1, false);
  }, [notificationFilter, notificationType, tab]);

  useEffect(() => {
    if (tab !== 'notifications') return;
    const timer = window.setTimeout(() => { void pageActionsRef.current.loadNotifications(1, false); }, 280);
    return () => window.clearTimeout(timer);
  }, [notificationKeyword, tab]);

  useEffect(() => {
    if (tab === 'bookmarks') void pageActionsRef.current.loadBookmarks(1, false, selectedBookmarkFolderId);
  }, [selectedBookmarkFolderId, tab]);

  useEffect(() => {
    if (tab === 'admin' && userRole === 'admin') pageActionsRef.current.loadAdminReports();
  }, [adminReportStatus, tab, userRole]);

  useEffect(() => {
    if (tab !== 'admin' || userRole !== 'admin') return;
    const timer = window.setTimeout(() => { void pageActionsRef.current.loadAdminUsers(); }, 250);
    return () => window.clearTimeout(timer);
  }, [adminUserFilter, adminUserKeyword, adminUserPage, tab, userRole]);

  useEffect(() => {
    if (!managedFollowUserId || tab !== 'admin' || userRole !== 'admin') return;
    void pageActionsRef.current.loadAdminFollows(1, false, managedFollowUserId, adminFollowView);
  }, [adminFollowView, managedFollowUserId, tab, userRole]);

  useEffect(() => {
    if (tab !== 'admin' || userRole !== 'admin' || !broadcastJobs.some(job => job.status === 'pending' || job.status === 'running')) return;
    const timer = window.setInterval(() => { void pageActionsRef.current.loadBroadcasts(); }, 2000);
    return () => window.clearInterval(timer);
  }, [broadcastJobs, tab, userRole]);

  async function loadData() {
    setLoading(true);
    try { const s = await api.getMyStats(); setStats(s); } catch (error:any) { setPageNotice(error.message || '个人统计加载失败'); }
    setLoading(false);
  }
  async function loadMyProfile() {
    if (!currentUser) return;
    try { const p = await api.getUserProfile(currentUser.id); setMyProfile(p); } catch (error:any) { setPageNotice(error.message || '个人资料加载失败'); }
  }
  async function loadUserInfo() {
    try {
      const info = await api.getMyInfo();
      setUserRole(info.role);
      setAccountEmail(info.email || '');
      setShowBadge(info.showBadge !== false);
    } catch (error:any) { setPageNotice(error.message || '账号资料加载失败'); }
  }
  async function loadArticles(page = 1, append = false) {
    if (!currentUser) return;
    try {
      const data = await api.getUserArticles(currentUser.id, page, 20, 'published');
      setArticles(current => append ? [...current, ...(data.records || [])] : (data.records || []));
      setArticlePage(page); setArticleTotal(Number(data.total || 0));
    } catch (error:any) { setPageNotice(error.message || '作品加载失败'); }
  }
  async function loadDrafts(page = 1, append = false) {
    if (!currentUser) return;
    try {
      const data = await api.getUserArticles(currentUser.id, page, 20, 'draft');
      setDrafts(current => append ? [...current, ...(data.records || [])] : (data.records || []));
      setDraftPage(page); setDraftTotal(Number(data.total || 0));
    } catch (error:any) { setPageNotice(error.message || '草稿加载失败'); }
  }
  async function loadLiked(page = 1, append = false) { try { const data=await api.getLikedArticles(page,20); setLikedArticles(current => append ? [...current,...(data.records || [])] : (data.records || [])); setLikedPage(page); setLikedTotal(Number(data.total || 0)); } catch (error:any) { setPageNotice(error.message || '点赞列表加载失败'); } }
  async function loadBookmarks(page = 1, append = false, folderId = selectedBookmarkFolderId) {
    try {
      const data = await api.getBookmarks(page, 20, folderId || undefined);
      setBookmarks(current => append ? [...current, ...(data.records || [])] : (data.records || []));
      setBookmarkPage(page); setBookmarkTotal(Number(data.total || 0));
    } catch (error:any) { setPageNotice(error.message || '收藏加载失败'); }
  }
  async function loadBookmarkFolders() {
    try { setBookmarkFolders(await api.getBookmarkFolders()); }
    catch (error:any) { setPageNotice(error.message || '收藏夹加载失败'); }
  }
  async function saveBookmarkFolder(value:string) {
    if (!bookmarkFolderDialog) return;
    if (bookmarkFolderDialog.mode === 'create') await api.createBookmarkFolder(value);
    else await api.renameBookmarkFolder(bookmarkFolderDialog.folder.id, value);
    setBookmarkFolderDialog(null);
    await loadBookmarkFolders();
  }
  async function loadMyReports() {
    try { const data = await api.getMyReports(1, 50); setMyReports(data.records || []); }
    catch (error:any) { setPageNotice(error.message || '举报记录加载失败'); }
  }
  async function loadHistory(page = 1, append = false) {
    try {
      const data = await api.getBrowsingHistory(page, 20);
      setHistoryItems(current => append ? [...current, ...(data.records || [])] : (data.records || []));
      setHistoryTotal(Number(data.total || 0)); setHistoryPage(page);
    } catch (error:any) { setPageNotice(error.message || '浏览历史加载失败'); }
  }
  async function loadTrash(page = 1, append = false) {
    try {
      const data = await api.getTrash(page, 20);
      setTrashItems(current => append ? [...current, ...(data.records || [])] : (data.records || []));
      setTrashTotal(Number(data.total || 0)); setTrashPage(page);
    } catch (error:any) { setPageNotice(error.message || '回收站加载失败'); }
  }
  async function loadComments() { await Promise.all([loadSentComments(1,false),loadReceivedComments(1,false)]); }
  async function loadSentComments(page = 1, append = false) { try { const data=await api.getMyComments(page,20); setMyComments(current => append ? [...current,...(data.records || [])] : (data.records || [])); setMyCommentPage(page); setMyCommentTotal(Number(data.total || 0)); } catch (error:any) { setPageNotice(error.message || '发出的评论加载失败'); } }
  async function loadReceivedComments(page = 1, append = false) { try { const data=await api.getReceivedComments(page,20); setReceivedComments(current => append ? [...current,...(data.records || [])] : (data.records || [])); setReceivedCommentPage(page); setReceivedCommentTotal(Number(data.total || 0)); } catch (error:any) { setPageNotice(error.message || '收到的评论加载失败'); } }
  async function loadNotifications(page = 1, append = false) { try {
    setNotificationError('');
    const [data, unreadCounts] = await Promise.all([
      api.getNotifications(page, 20, notificationType === 'all' ? undefined : notificationType, notificationFilter === 'unread', notificationKeyword),
      api.getNotificationUnreadCounts(),
    ]);
    const incoming = data.records || [];
    setNotificationPageIds(incoming.map((item:any) => Number(item.id)));
    const n = append ? [...notifications, ...incoming.filter((item:any) => !notifications.some(existing => existing.id === item.id))] : incoming;
    const oldIds = new Set(notifications.map((x: any) => x.id));
    const newArrivals = new Set<number>();
    n.forEach((x: any) => { if (!oldIds.has(x.id)) newArrivals.add(x.id); });
    if (newArrivals.size > 0) {
      setJustArrivedIds(newArrivals);
      setTimeout(() => setJustArrivedIds(new Set()), 2500);
    }
    setNotifications(n); 
    setNotificationPage(page);
    setNotificationTotal(Number(data.total || 0));
    setUnreadCount(Number(unreadCounts.system || 0));
    setUnreadLikes(Number(unreadCounts.like || 0));
    setUnreadComments(Number(unreadCounts.comment || 0));
    setUnreadAccessReqs(Number(unreadCounts.access || 0));
  } catch (error:any) {
    setNotificationError(error.message || '通知加载失败，请检查网络后重试');
  } }
  async function loadPendingRequests(page = 1, append = false) { try { const data=await api.getReceivedAccessRequests(undefined,page,20); setPendingRequests(current => append ? [...current,...(data.records || [])] : (data.records || [])); setPendingAccessPage(page); setPendingAccessTotal(Number(data.total || 0)); } catch (error:any) { setPageNotice(error.message || '收到的访问申请加载失败'); } }
  async function loadFollowers(page = 1, append = false) { try { const data=await api.getFollowers(currentUser!.id,page,20); setMyFollowers(current => append ? [...current,...(data.records || [])] : (data.records || [])); setFollowerPage(page); setFollowerTotal(Number(data.total || 0)); } catch (error:any) { setPageNotice(error.message || '粉丝列表加载失败'); } }
  async function loadFollowing(page = 1, append = false) { try { const data=await api.getFollowing(currentUser!.id,page,20); setMyFollowing(current => append ? [...current,...(data.records || [])] : (data.records || [])); setFollowingPage(page); setFollowingTotal(Number(data.total || 0)); } catch (error:any) { setPageNotice(error.message || '关注列表加载失败'); } }
  async function loadMyAccessRequests(page = 1, append = false) { try { const data=await api.getMyAccessRequests(page,20); setMyAccessRequests(current => append ? [...current,...(data.records || [])] : (data.records || [])); setMyAccessPage(page); setMyAccessTotal(Number(data.total || 0)); } catch (error:any) { setPageNotice(error.message || '访问申请加载失败'); } }
  async function loadAdminData() {
    try {
      setAdminStats(await api.getAdminStats());
      await loadAdminUsers();
      await loadAdminReports();
      await Promise.all([loadBroadcasts(), loadAuditEvents(), loadBroadcastPreview(), loadAccessBans()]);
      loadMyAccessRequests();
      loadPendingRequests();
    } catch (error:any) { setPageNotice(error.message || '管理中心数据加载失败'); }
  }
  async function loadBroadcastPreview() {
    const data = await api.getBroadcastPreview();
    setBroadcastRecipientCount(Number(data.recipientCount || 0));
  }
  async function loadBroadcasts() {
    const data = await api.getBroadcasts(1, 10);
    setBroadcastJobs(data.records || []);
  }
  async function loadAuditEvents() {
    const data = await api.getAuditEvents(1, 20);
    setAuditEvents(data.records || []);
  }
  async function loadAccessBans() { setAccessBans(await api.getAccessBans()); }
  async function confirmBroadcast() {
    if (!broadcastContent.trim() || broadcastBusy) return;
    setBroadcastBusy(true);
    try {
      await api.createBroadcast(broadcastContent.trim());
      setBroadcastContent('');
      setShowBroadcastConfirmation(false);
      await Promise.all([loadBroadcasts(), loadAuditEvents()]);
    } catch (error:any) {
      setAdminNotice({ title:'广播创建失败', message:error.message || '请稍后重试。' });
    } finally { setBroadcastBusy(false); }
  }
  async function cancelBroadcast() {
    if (!broadcastCancelTarget || broadcastBusy) return;
    setBroadcastBusy(true);
    try {
      await api.cancelBroadcast(Number(broadcastCancelTarget.id));
      setBroadcastCancelTarget(null);
      await Promise.all([loadBroadcasts(), loadAuditEvents()]);
    } catch (error:any) {
      setAdminNotice({ title:'取消广播失败', message:error.message || '任务可能已经结束。' });
    } finally { setBroadcastBusy(false); }
  }
  async function loadAdminUsers() {
    const data = await api.getAdminUsers(adminUserPage, 10, adminUserKeyword, adminUserFilter);
    setAdminUsers(data.records || []);
    setAdminUserTotal(Number(data.total || 0));
    setAdminUserPages(Math.max(1, Number(data.pages || 1)));
  }
  async function loadAdminFollows(page = 1, append = false, userId = managedFollowUserId, direction = adminFollowView) {
    if (!userId) return;
    const data = await api.getAdminFollows(page, 20, userId, direction);
    setAdminFollows(current => append ? [...current, ...(data.records || []).filter(item => !current.some(existing => existing.id === item.id))] : (data.records || []));
    setAdminFollowPage(page); setAdminFollowTotal(Number(data.total || 0));
  }
  async function loadAdminReports() {
    try {
      const data = await api.getAdminReports(1, 50, adminReportStatus === 'all' ? undefined : adminReportStatus);
      setAdminReports(data.records || []);
    } catch (error:any) {
      setPageNotice(error.message || '举报列表加载失败');
    }
  }

  async function openNotificationPreferences() {
    try {
      setNotificationPreferences(await api.getNotificationPreferences());
      setShowNotificationPreferences(true);
    } catch (error:any) {
      setPageNotice(error.message || '通知偏好加载失败');
    }
  }

  async function saveNotificationPreferences() {
    try {
      await api.updateNotificationPreferences(notificationPreferences);
      setShowNotificationPreferences(false);
      await loadNotifications(1, false);
      window.dispatchEvent(new Event('notifications-read'));
    } catch (error:any) {
      setPageNotice(error.message || '通知偏好保存失败');
    }
  }

  const approveRequest = async (id: number) => {
    try { await api.approveAccessRequest(id); loadPendingRequests(); loadNotifications(); } catch (err: any) { setPageNotice(err.message || '审批失败'); }
  };
  const rejectRequest = async (id: number) => {
    try { await api.rejectAccessRequest(id); loadPendingRequests(); loadNotifications(); } catch (err: any) { setPageNotice(err.message || '审批失败'); }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAvatarCropFile(file);
    e.target.value = '';
  };

  const uploadCroppedAvatar = async (file: File) => {
    setUploadingAvatar(true);
    try { const url = await api.uploadFile(file, currentUser?.role === 'admin'); setAvatar(url); setAvatarCropFile(null); } catch (err: any) { setPageNotice(err.message || '头像上传失败'); } finally { setUploadingAvatar(false); }
  };

  const handleSaveProfile = async () => {
    setSaving(true);
    try { await api.updateProfile({ nickname, avatar }); window.location.reload(); } catch (err: any) { setPageNotice(err.message || '资料保存失败'); } finally { setSaving(false); }
  };

  const handleChangePassword = async () => {
    if (!oldPassword || !newPassword) return;
    setChangingPassword(true); setPasswordError('');
    try { await api.changePassword(oldPassword, newPassword); await logout(); router.replace('/login?passwordChanged=1'); }
    catch (err: any) { setPasswordError(err.message); } finally { setChangingPassword(false); }
  };

  const handleDeleteAccount = async () => {
    if (!deleteAccountPassword) { setDeleteAccountError('请输入当前密码'); return; }
    if (deleteAccountConfirm !== '注销账号') { setDeleteAccountError('请完整输入“注销账号”'); return; }
    setDeletingAccount(true);
    setDeleteAccountError('');
    try {
      await api.deleteMyAccount(deleteAccountPassword, deleteAccountConfirm);
      await logout();
      router.replace('/');
      router.refresh();
    } catch (error: any) {
      setDeleteAccountError(error.message || '账号注销失败，请稍后重试');
    } finally {
      setDeletingAccount(false);
    }
  };

  useEffect(() => {
    if (emailCodeCooldown <= 0) return;
    const timer = window.setTimeout(() => setEmailCodeCooldown(value => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [emailCodeCooldown]);

  const requestSettingsEmailCode = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmailAddress.trim())) {
      setEmailSettingsError('请输入有效的邮箱地址');
      return;
    }
    setEmailSettingsBusy(true); setEmailSettingsError('');
    try {
      const result = await api.requestEmailChangeCode(newEmailAddress.trim());
      setEmailDevelopmentCode(result.developmentCode || '');
      setEmailCodeCooldown(Number(result.resendAfter || 60));
    } catch (err: any) {
      setEmailSettingsError(err.message || '验证码发送失败');
    } finally {
      setEmailSettingsBusy(false);
    }
  };

  const saveAccountEmail = async () => {
    if (!/^\d{6}$/.test(emailVerificationCode)) { setEmailSettingsError('请输入 6 位邮箱验证码'); return; }
    if (accountEmail && !emailPassword) { setEmailSettingsError('请输入当前密码确认身份'); return; }
    setEmailSettingsBusy(true); setEmailSettingsError('');
    try {
      await api.updateEmail(newEmailAddress.trim(), emailVerificationCode, accountEmail ? emailPassword : '');
      await logout();
      router.replace('/login?emailChanged=1');
    } catch (err: any) {
      setEmailSettingsError(err.message || '邮箱更新失败');
    } finally {
      setEmailSettingsBusy(false);
    }
  };
  const handleToggleBadge = async () => {
    const newShow = !showBadge;
    try { await api.toggleBadge(newShow); setShowBadge(newShow); } catch (error:any) { setPageNotice(error.message || '通知角标设置失败'); }
  };

  const handleAdminBan = async (adminUser: any, banned: boolean) => {
    if (banned) { setAdminRestriction({ user: adminUser, kind: 'ban' }); setRestrictionDuration(60); setRestrictionUntil(''); return; }
    setPendingAdminAction({ kind:'unban', target:adminUser });
  };
  const handleAdminMute = async (adminUser: any, muted: boolean) => {
    if (muted) { setAdminRestriction({ user: adminUser, kind: 'mute' }); setRestrictionDuration(60); setRestrictionUntil(''); return; }
    try { await api.muteUser(adminUser.id, false); loadAdminData(); } catch (err: any) { setPageNotice(err.message || '解除禁言失败'); }
  };
  const handleAccessBan = (adminUser:any, kind:'ban_ip'|'ban_device') => {
    setAdminRestriction({ user:adminUser, kind }); setRestrictionDuration(60); setRestrictionUntil('');
  };
  const applyAdminRestriction = async () => {
    if (!adminRestriction) return;
    let minutes = restrictionDuration === 'custom' ? Math.ceil((new Date(restrictionUntil).getTime() - Date.now()) / 60000) : restrictionDuration;
    if (restrictionDuration === 'custom' && (!restrictionUntil || minutes <= 0)) { setPageNotice('请选择晚于当前时间的到期时间'); return; }
    try {
      if (adminRestriction.kind === 'ban') await api.banUser(adminRestriction.user.id, true, Number(minutes));
      else if (adminRestriction.kind === 'mute') await api.muteUser(adminRestriction.user.id, true, Number(minutes));
      else await api.banUserAccess(adminRestriction.user.id, adminRestriction.kind === 'ban_ip' ? 'ip' : 'device', Number(minutes));
      setAdminRestriction(null);
      loadAdminData();
    } catch (err: any) { setPageNotice(err.message || '限制操作失败'); }
  };
  const handleAdminDeleteArticle = async (userId: number) => {
    setPendingAdminAction({ kind:'delete_articles', target:userId });
  };
  const handleAdminDeleteUser = async (adminUser: any) => {
    setPendingAdminAction({ kind:'delete_user', target:adminUser });
  };
  const handleDeleteFollow = async (followId: number) => {
    setPendingAdminAction({ kind:'delete_follow', target:followId });
  };

  const confirmAdminAction = async () => {
    if (!pendingAdminAction) return;
    const actionKind = pendingAdminAction.kind;
    try {
      if (pendingAdminAction.kind === 'unban') await api.banUser(pendingAdminAction.target.id, false);
      else if (pendingAdminAction.kind === 'delete_articles') await api.deleteUserArticles(Number(pendingAdminAction.target));
      else if (pendingAdminAction.kind === 'delete_user') await api.deleteAdminUser(Number(pendingAdminAction.target.id));
      else await api.deleteAdminFollow(Number(pendingAdminAction.target));
      setPendingAdminAction(null);
      await loadAdminData();
      if (actionKind === 'delete_follow' && managedFollowUserId) await loadAdminFollows(1, false);
    } catch (err:any) { setPageNotice(err.message || '管理操作失败'); }
  };

  const handleResolveReport = async (report: any, status: 'resolved' | 'rejected') => {
    setReportResolutionTarget({ report, status });
  };
  const confirmResolveReport = async (resolution: string) => {
    if (!reportResolutionTarget || !resolution.trim()) return;
    try {
      await api.resolveReport(reportResolutionTarget.report.id, reportResolutionTarget.status, resolution.trim());
      setReportResolutionTarget(null);
      await loadAdminReports();
      await loadNotifications();
    } catch (error:any) {
      setPageNotice(error.message || '举报处理失败');
    }
  };

  const refreshUnreadCounts = async () => {
    try {
      const counts = await api.getNotificationUnreadCounts();
      setUnreadCount(Number(counts.system || 0));
      setUnreadLikes(Number(counts.like || 0));
      setUnreadComments(Number(counts.comment || 0));
      setUnreadAccessReqs(Number(counts.access || 0));
    } catch { /* the visible list keeps its current counters until the next refresh */ }
  };

  const markAllTypeAsRead = async (type: string) => {
    try {
      await api.markAllNotificationsRead(type);
    } catch (error:any) { setPageNotice(error.message || '批量已读失败'); }
    setNotifications(prev => prev.map(n => n.type === type ? { ...n, isRead: true } : n));
    await refreshUnreadCounts();
    window.dispatchEvent(new Event('notifications-read'));
  };

  const markAllSystemNotificationsAsRead = async () => {
    try {
      await api.markAllNotificationsRead('system_all');
      setNotifications(latest => latest.map((notification: any) =>
        isSystemNotification(notification.type) ? { ...notification, isRead: true } : notification));
      await refreshUnreadCounts();
      window.dispatchEvent(new Event('notifications-read'));
    } catch (error:any) { setPageNotice(error.message || '系统通知已读操作失败'); }
  };

  const markAsRead = async (notifId: number) => {
    try { await api.markNotificationAsRead(notifId); } catch (error:any) { setPageNotice(error.message || '通知已读操作失败'); return; }
    setNotifications(prev => prev.map(n => n.id === notifId ? { ...n, isRead: true } : n));
    await refreshUnreadCounts();
    window.dispatchEvent(new Event('notifications-read'));
  };

  const toggleNotificationSelection = (id: number) => {
    setSelectedNotificationIds(current => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const selectCurrentNotificationPage = () => {
    setSelectedNotificationIds(current => new Set([...current, ...notificationPageIds]));
  };

  const cancelNotificationSelection = () => {
    setSelectedNotificationIds(new Set());
    setNotificationSelectionMode(false);
  };

  const batchMarkNotificationsRead = async () => {
    const ids = [...selectedNotificationIds];
    if (!ids.length || notificationBusy) return;
    setNotificationBusy(true);
    try {
      await api.markNotificationsRead(ids);
      setNotifications(current => current.map(item =>
        selectedNotificationIds.has(Number(item.id)) ? { ...item, isRead: true } : item));
      cancelNotificationSelection();
      await refreshUnreadCounts();
      window.dispatchEvent(new Event('notifications-read'));
    } catch (error:any) {
      setPageNotice(error.message || '批量标记已读失败');
    } finally {
      setNotificationBusy(false);
    }
  };

  const deleteSingleNotification = async (id: number) => {
    try {
      await api.deleteNotification(id);
      setNotifications(current => current.filter(item => item.id !== id));
      setNotificationTotal(value => Math.max(0, value - 1));
      await refreshUnreadCounts();
      window.dispatchEvent(new Event('notifications-read'));
    } catch (error:any) {
      setPageNotice(error.message || '通知删除失败');
    }
  };

  const confirmNotificationDeletion = async () => {
    const action = notificationConfirm;
    if (!action || notificationBusy) return;
    setNotificationBusy(true);
    try {
      if (action === 'selected') {
        const ids = [...selectedNotificationIds];
        if (!ids.length) return;
        await api.deleteNotifications(ids);
        cancelNotificationSelection();
      } else {
        await api.clearNotifications(action === 'read');
      }
      setNotificationConfirm(null);
      await loadNotifications(1, false);
      window.dispatchEvent(new Event('notifications-read'));
    } catch (error:any) {
      setPageNotice(error.message || '通知删除失败');
    } finally {
      setNotificationBusy(false);
    }
  };

  const notifTypeLabel = (type: string) => {
    const map: Record<string, string> = { system: '系统', like: '点赞', comment: '评论', follow: '关注', follow_new_article: '关注的新文章', follow_new_version: '关注的新版本', access_req: '访问申请', access_resp: '申请回复', group_formed:'群组成立', group_invite_response:'群邀请回复', group_renamed:'群组更名', group_role:'群权限', group_kicked:'群成员变更', group_deleted:'群组删除', group_dissolved:'群组解散' };
    return map[type] || type;
  };
  const notifTypeColor = (type: string) => {
    const map: Record<string, string> = { system: 'bg-red-100 text-red-600', like: 'bg-pink-100 text-pink-600', comment: 'bg-blue-100 text-blue-600', follow: 'bg-green-100 text-green-600', follow_new_article: 'bg-emerald-100 text-emerald-700', follow_new_version: 'bg-amber-100 text-amber-700', access_req: 'bg-purple-100 text-purple-600', access_resp: 'bg-cyan-100 text-cyan-600' };
    return map[type] || 'bg-gray-100 text-gray-600';
  };

  const tabs: { key: TabType; label: string }[] = [
    { key: 'articles', label: '我的作品' },
    { key: 'bookmarks', label: '我的收藏' },
    { key: 'likes', label: '我的点赞' },
    { key: 'comments', label: '我的评论' },
    { key: 'access-reqs', label: '访问申请' },
    { key: 'notifications', label: '系统通知' },
    { key: 'drafts', label: '草稿箱' },
  ];
  const utilityTabs: { key: TabType; label: string; description: string; icon: typeof Settings }[] = [
    { key: 'history', label: '浏览历史', description: '最近看过的文章', icon: Clock3 },
    { key: 'trash', label: '文章回收站', description: '恢复或彻底删除文章', icon: Trash2 },
    { key: 'settings', label: '个人设置', description: '头像、密码和账号安全', icon: Settings },
    { key: 'reports', label: '举报记录', description: '查看举报及平台处理进度', icon: Flag },
  ];
  if (userRole === 'admin') utilityTabs.push({ key: 'admin', label: '管理中心', description: '用户、内容与举报管理', icon: ShieldCheck });

  const handleTabClick = (key: TabType) => {
    setMobileMenuOpen(false);
    setToolsMenuOpen(false);
    if (key !== tab) transitionContent(() => setTab(key));
  };
  const openTutorial = () => {
    setMobileMenuOpen(false);
    setToolsMenuOpen(false);
    window.dispatchEvent(new Event(OPEN_TUTORIAL_EVENT));
  };

  const ArticleItem = ({ article, link }: { article: any; link: string }) => (
    <a href={link} className="block p-4 rounded-lg bg-claude-card border border-claude-border hover:border-claude-accent transition-all">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold truncate">{article.title || '无标题'}</h3>
        {article.visibility === 'title_only' && <span className="text-xs px-1.5 py-0.5 rounded bg-orange-100 text-orange-600">仅标题</span>}
      </div>
      <p className="text-sm text-claude-muted mt-1 line-clamp-2">{article.content ? article.content.replace(/[#*【】→\s]/g, '').substring(0, 150) : ''}</p>
      <div className="flex items-center gap-3 mt-2 text-xs text-claude-muted">
        <span>{formatDate(article.createdAt)}</span>
        <span>{article.viewCount || 0} 阅读</span>
        <span>{article.likeCount || 0} 点赞</span>
        <span>{article.commentCount || 0} 评论</span>
      </div>
    </a>
  );

  const adminFollowUsers = adminUsers;
  const managedFollowUser = useMemo(
    () => adminFollowUsers.find((user: any) => Number(user.id) === managedFollowUserId) || null,
    [adminFollowUsers, managedFollowUserId],
  );
  const managedFollowRelations = useMemo(() => {
    if (!managedFollowUserId) return [];
    const usersById = new Map(adminUsers.map((user: any) => [Number(user.id), user]));
    return adminFollows.map((follow: any) => {
        const counterpartId = adminFollowView === 'followers' ? Number(follow.followerId) : Number(follow.followeeId);
        const fallbackName = adminFollowView === 'followers' ? follow.followerName : follow.followeeName;
        return {
          ...follow,
          counterpart: usersById.get(counterpartId) || { id: counterpartId, nickname: fallbackName || `用户 ${counterpartId}` },
        };
      });
  }, [adminFollowView, adminFollows, adminUsers, managedFollowUserId]);
  const pagedAdminUsers = adminUsers;
  const adminUserPageCount = adminUserPages;

  pageActionsRef.current = {
    loadData, loadUserInfo, loadMyProfile, loadNotifications, loadPendingRequests,
    loadArticles, loadDrafts, loadBookmarkFolders, loadBookmarks, loadHistory, loadTrash,
    loadLiked, markAllTypeAsRead, loadComments, markAllSystemNotificationsAsRead,
    loadMyReports, loadAdminData, loadMyAccessRequests, loadAdminReports, loadAdminUsers, loadAdminFollows, loadBroadcasts,
  };

  if (loading && !stats) {
    return (
      <div className="flex items-center justify-center py-20 text-claude-muted">
        <div className="animate-spin w-6 h-6 border-2 border-claude-border border-t-claude-text rounded-full" />
      </div>
    );
  }

  return (
    <div className="animate-fade-in max-w-4xl mx-auto profile-page">
      <div className="profile-hero flex items-center gap-4 mb-6 pb-6 border-b border-claude-border">
        <div className="relative">
              {avatar ? <img src={mediaUrl(avatar)} alt="avatar" className="w-16 h-16 rounded-full object-cover border-2 border-claude-border" /> :
            <div className="w-16 h-16 rounded-full bg-claude-hover flex items-center justify-center text-xl text-claude-muted">{(currentUser?.nickname || currentUser?.username || '?')[0]}</div>}
          {showBadge && unreadCount > 0 && (
            <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-red-500 text-white text-[10px] flex items-center justify-center">{unreadCount}</span>
          )}
        </div>
        <div>
          <h1 className="text-xl font-semibold">{currentUser?.nickname || currentUser?.username}</h1>
          <p className="text-sm text-claude-muted">账号：{currentUser?.username}</p>
        </div>
        {stats && (
          <div className="profile-stats flex items-center gap-4 ml-auto text-sm text-claude-muted">
            <button onClick={() => handleTabClick('articles')} className="hover:text-claude-text transition-colors cursor-pointer"><strong className="text-claude-text">{stats.publishedCount}</strong> 作品</button>
            <button onClick={() => handleTabClick('likes')} className="hover:text-claude-text transition-colors cursor-pointer"><strong className="text-claude-text">{stats.totalLikes}</strong> 获赞</button>
            <button onClick={() => handleTabClick('comments')} className="hover:text-claude-text transition-colors cursor-pointer"><strong className="text-claude-text">{stats.totalComments}</strong> 评论</button>
            {myProfile && (
              <><button onClick={() => { loadFollowers(); setShowFollowerPanel('followers'); }} className="hover:text-claude-text transition-colors cursor-pointer"><strong className="text-claude-text">{myProfile.followerCount || 0}</strong> 粉丝</button>
              <button onClick={() => { loadFollowing(); setShowFollowerPanel('following'); }} className="hover:text-claude-text transition-colors cursor-pointer"><strong className="text-claude-text">{myProfile.followingCount || 0}</strong> 关注</button></>
            )}
          </div>
        )}
        <div className={`profile-tools-menu ${toolsMenuOpen ? 'open' : ''}`}>
              <button type="button" data-tutorial="profile-tools" className={`profile-tools-trigger ${utilityTabs.some(item => item.key === tab) ? 'active' : ''}`} aria-haspopup="menu" aria-expanded={toolsMenuOpen} onClick={() => setToolsMenuOpen(value => !value)}>
            <MoreHorizontal size={18}/><span>更多功能</span>
          </button>
          {toolsMenuOpen && <div className="profile-tools-popover" role="menu">
                {utilityTabs.map(item => { const Icon = item.icon; return <button type="button" key={item.key} role="menuitem" className={tab === item.key ? 'active' : ''} onClick={() => handleTabClick(item.key)}><Icon size={17}/><span><b>{item.label}</b><small>{item.description}</small></span></button>; })}
                <button type="button" data-tutorial="tutorial-entry" role="menuitem" onClick={openTutorial}><CircleHelp size={17}/><span><b>新手教程</b><small>重新体验完整功能引导</small></span></button>
          </div>}
        </div>
        <div className="profile-mobile-primary"><button className={tab === 'articles' ? 'active' : ''} onClick={() => handleTabClick('articles')}><span>我的作品</span><small>{stats?.publishedCount || 0} 篇</small></button><button className={tab === 'drafts' ? 'active' : ''} onClick={() => handleTabClick('drafts')}><span>草稿箱</span><small>{stats?.draftCount || 0} 篇</small></button></div>
        <button className="profile-menu-trigger" data-tutorial="profile-menu-trigger" onClick={() => setMobileMenuOpen(true)} aria-label="打开个人中心菜单"><Menu size={22} /></button>
      </div>

      <div className="profile-desktop-tabs"><DragSegmented scrollable className={`profile-tabs mb-6 ${utilityTabs.some(item => item.key === tab) ? 'utility-active' : ''}`} value={tab} onChange={handleTabClick} ariaLabel="个人中心栏目，可左右滑动查看更多" options={tabs.map(t => ({ value: t.key, label: <>{t.label}{t.key === 'notifications' && unreadCount > 0 && <span className="segment-count">{unreadCount}</span>}{t.key === 'likes' && unreadLikes > 0 && <span className="segment-dot" />}{t.key === 'comments' && unreadComments > 0 && <span className="segment-dot" />}{t.key === 'access-reqs' && unreadAccessReqs > 0 && <span className="segment-dot" />}</> }))} /></div>
      {mobileMenuOpen && <div className="profile-menu-backdrop" onClick={() => setMobileMenuOpen(false)}>
        <aside className="profile-menu-sheet" onClick={event => event.stopPropagation()}>
          <header><strong>个人中心</strong><button onClick={() => setMobileMenuOpen(false)} aria-label="关闭菜单"><X size={20} /></button></header>
          <nav>{tabs.filter(t => t.key !== 'articles' && t.key !== 'drafts').map(t => {
            const count = t.key === 'notifications' ? unreadCount : t.key === 'likes' ? unreadLikes : t.key === 'comments' ? unreadComments : t.key === 'access-reqs' ? unreadAccessReqs : 0;
            return <button key={t.key} className={tab === t.key ? 'active' : ''} onClick={() => handleTabClick(t.key)}><span>{t.label}</span>{count > 0 && <b>{count > 99 ? '99+' : count}</b>}<i>›</i></button>;
          })}</nav>
          <div className="profile-menu-utilities"><small>更多功能</small>
            {utilityTabs.map(item => { const Icon = item.icon; return <button type="button" key={item.key} className={tab === item.key ? 'active' : ''} onClick={() => handleTabClick(item.key)}><Icon size={18}/><span>{item.label}</span><i>›</i></button>; })}
            <button type="button" data-tutorial="tutorial-entry" onClick={openTutorial}><CircleHelp size={18}/><span>新手教程</span><i>›</i></button>
          </div>
        </aside>
      </div>}

      <div className={contentTransitionClass}>

      {tab === 'articles' && (
        <div className="profile-works-panel">
          <div className="profile-works-toolbar"><span>我的作品</span><DragSegmented className="view-tabs" options={[{ value: 'grid', label: <Grid2X2 size={17} />, ariaLabel: '网格布局' }, { value: 'list', label: <List size={18} />, ariaLabel: '列表布局' }, { value: 'double', label: <Columns2 size={18} />, ariaLabel: '双列布局' }]} value={layout} onChange={setLayout} ariaLabel="我的作品布局" /></div>
          {articles.length === 0 ? <p className="text-center py-12 text-claude-muted">还没有发布过作品</p> :
            <div className={layout === 'grid' ? 'article-grid' : layout === 'double' ? 'article-double' : 'article-list'}>{articles.map(a => <ArticleCard key={a.id} article={a} layout={layout} />)}</div>}
          {articles.length < articleTotal && <button className="comments-load-more" onClick={() => loadArticles(articlePage + 1, true)}>加载更多作品（{articles.length}/{articleTotal}）</button>}
        </div>
      )}

      {tab === 'drafts' && (
        <div className="profile-works-panel">
          <div className="profile-works-toolbar"><span>草稿箱</span><DragSegmented className="view-tabs" options={[{ value: 'grid', label: <Grid2X2 size={17} />, ariaLabel: '网格布局' }, { value: 'list', label: <List size={18} />, ariaLabel: '列表布局' }, { value: 'double', label: <Columns2 size={18} />, ariaLabel: '双列布局' }]} value={layout} onChange={setLayout} ariaLabel="草稿箱布局" /></div>
          {drafts.length === 0 ? (
            <div className="text-center py-12"><p className="text-claude-muted mb-3">还没有草稿</p>
              <a href="/editor/new" className="px-4 py-2 rounded-md bg-claude-text text-white text-sm hover:opacity-90">开始写作</a></div>
          ) : <div className={layout === 'grid' ? 'article-grid' : layout === 'double' ? 'article-double' : 'article-list'}>{drafts.map(a => <ArticleCard key={a.id} article={a} layout={layout} href={'/editor/' + a.id} />)}</div>}
          {drafts.length < draftTotal && <button className="comments-load-more" onClick={() => loadDrafts(draftPage + 1, true)}>加载更多草稿（{drafts.length}/{draftTotal}）</button>}
        </div>
      )}

      {tab === 'bookmarks' && (
        <div className="profile-works-panel">
          <div className="profile-works-toolbar bookmark-toolbar">
            <span className="bookmark-toolbar-title"><Bookmark size={16}/><b>我的收藏</b><small>{bookmarkTotal} 篇</small></span>
            <div className="bookmark-toolbar-actions">
              <button type="button" onClick={() => setBookmarkFolderDialog({mode:'create'})}>新建收藏夹</button>
              <DragSegmented className="view-tabs" options={[{ value: 'grid', label: <Grid2X2 size={17} />, ariaLabel: '网格布局' }, { value: 'list', label: <List size={18} />, ariaLabel: '列表布局' }, { value: 'double', label: <Columns2 size={18} />, ariaLabel: '双列布局' }]} value={layout} onChange={setLayout} ariaLabel="我的收藏布局" />
            </div>
          </div>
          <div className="bookmark-folder-tabs"><button className={selectedBookmarkFolderId === null ? 'active' : ''} onClick={() => setSelectedBookmarkFolderId(null)}>全部</button>{bookmarkFolders.map(folder => <span key={folder.id}><button className={selectedBookmarkFolderId === Number(folder.id) ? 'active' : ''} onClick={() => setSelectedBookmarkFolderId(Number(folder.id))}>{folder.name}<small>{folder.itemCount}</small></button>{!folder.isDefault && <i><button onClick={() => setBookmarkFolderDialog({mode:'rename',folder})}>改名</button><button onClick={() => setBookmarkFolderToDelete(folder)}>删除</button></i>}</span>)}</div>
          {bookmarks.length === 0 ? <p className="text-center py-12 text-claude-muted">还没有收藏文章，阅读时点击“收藏”即可保留。</p> :
            <div className={layout === 'grid' ? 'article-grid' : layout === 'double' ? 'article-double' : 'article-list'}>{bookmarks.map(article => <ArticleCard article={article} layout={layout} key={article.id}/>)}</div>}
          {bookmarks.length < bookmarkTotal && <button className="comments-load-more" onClick={() => loadBookmarks(bookmarkPage + 1, true)}>加载更多收藏</button>}
        </div>
      )}

      {tab === 'history' && <div className="profile-works-panel">
        <div className="profile-works-toolbar"><span><Clock3 size={16}/> 浏览历史</span><small>{historyTotal} 篇</small>{historyItems.length > 0 && <button type="button" onClick={() => setConfirmClearHistory(true)}>清空历史</button>}</div>
        {historyItems.length === 0 ? <p className="text-center py-12 text-claude-muted">还没有浏览记录</p> : <div className="history-list">{historyItems.map(item => <a href={`/article/${item.id}`} key={item.id}><div><strong>{item.title || '未命名文章'}</strong><p>{item.summary || '暂无摘要'}</p></div><time>最近浏览：{formatDateTime(item.viewedAt)}</time></a>)}</div>}
        {historyItems.length < historyTotal && <button className="comments-load-more" onClick={() => loadHistory(historyPage + 1, true)}>加载更多历史</button>}
      </div>}

      {tab === 'trash' && <div className="profile-works-panel">
        <div className="profile-works-toolbar"><span><Trash2 size={16}/> 文章回收站</span><small>{trashTotal} 篇</small></div>
        {trashItems.length === 0 ? <p className="text-center py-12 text-claude-muted">回收站为空</p> : <div className="trash-list">{trashItems.map(item => <article key={item.id}><div><strong>{item.title || '未命名文章'}</strong><p>删除于 {formatDateTime(item.deletedAt)}</p></div><div><button onClick={async () => { await api.restoreArticle(item.id); await loadTrash(1,false); await loadArticles(); }}><RotateCcw size={14}/>恢复</button><button className="danger" onClick={() => setTrashDeleteTarget(item)}><Trash2 size={14}/>永久删除</button></div></article>)}</div>}
        {trashItems.length < trashTotal && <button className="comments-load-more" onClick={() => loadTrash(trashPage + 1, true)}>加载更多</button>}
      </div>}

      {tab === 'likes' && (
        <div className="space-y-3">
          <DragSegmented className="sub-tabs" value={likeTab} onChange={setLikeTab} ariaLabel="点赞分类" options={[{ value: 'sent', label: '我发出的' }, { value: 'received', label: '收到的' }]} />
          {likeTab === 'sent' ? (
            likedArticles.length === 0 ? <p className="text-center py-12 text-claude-muted">还没有点赞的文章</p> :
              <>{likedArticles.map((a: any) => <ArticleItem key={a.id} article={a} link={'/article/' + a.id} />)}{likedArticles.length < likedTotal && <button className="comments-load-more" onClick={() => loadLiked(likedPage + 1,true)}>加载更多点赞（{likedArticles.length}/{likedTotal}）</button>}</>
          ) : (
            <div className="space-y-2">
              {notifications.filter((n: any) => n.type === 'like').length === 0 ? <p className="text-center py-12 text-claude-muted">还没有人赞过你的文章</p> :
                notifications.filter((n: any) => n.type === 'like').map((n: any) => {
                  const isNew = justArrivedIds.has(n.id);
                  return (
                  <a key={n.id} href={n.articleId ? '/article/' + n.articleId + '?highlight=' + n.commentId : undefined}
                    onClick={(e) => { if (!n.articleId) { e.preventDefault(); markAsRead(n.id); } }}
                    className={'block p-3 rounded-lg border transition-all cursor-pointer ' + (n.isRead ? 'bg-claude-card border-claude-border' : 'bg-blue-50 border-blue-200') + (isNew ? ' animate-new-item' : '') + ' hover:border-claude-accent'}>
                    <p className="text-sm">{n.content}</p>
                    <p className="text-xs text-claude-muted mt-1">{formatDate(n.createdAt)}</p>
                  </a>
                  );
                })}
            </div>
          )}
        </div>
      )}

      {tab === 'comments' && (
        <div>
          <DragSegmented className="sub-tabs mb-4" value={commentTab} onChange={setCommentTab} ariaLabel="评论分类" options={[{ value: 'sent', label: '我发出的' }, { value: 'received', label: '收到的' }]} />
          {commentTab === 'sent' && (
            <div className="space-y-3">
              {myComments.length === 0 ? <p className="text-center py-12 text-claude-muted">还没有评论</p> :
                myComments.map((c: any) => (
                  <a key={c.id} href={'/article/' + c.articleId} className="block p-4 rounded-lg bg-claude-card border border-claude-border hover:border-claude-accent transition-all">
                    <div className="flex items-center justify-between">
                      <p className="text-sm line-clamp-2 flex-1 min-w-0">{c.content}</p>
                      <button onClick={(e) => { e.preventDefault(); setCommentDeleteTarget(c); }} className="text-red-400 hover:text-red-600 text-xs ml-2 flex-shrink-0">删除</button>
                    </div>
                    <p className="text-xs text-claude-muted mt-1">{formatDate(c.createdAt)}</p>
                  </a>
                ))}
              {myComments.length < myCommentTotal && <button className="comments-load-more" onClick={() => loadSentComments(myCommentPage + 1,true)}>加载更多评论（{myComments.length}/{myCommentTotal}）</button>}
            </div>
          )}
          {commentTab === 'received' && (
            <div className="space-y-2">
              {receivedComments.length === 0 ? <p className="text-center py-12 text-claude-muted">还没有人评论你的文章</p> : <></>}
              {receivedComments.map((c: any) => (
                <a key={'c-' + c.id} href={'/article/' + c.articleId} className="block p-4 rounded-lg bg-claude-card border border-claude-border hover:border-claude-accent transition-all">
                  <div className="flex items-center gap-2 text-xs text-claude-muted mb-1">
                    <span className="font-medium text-claude-text">{c.authorName || '用户' + c.userId}</span>
                    <span>{formatDate(c.createdAt)}</span>
                  </div>
                  <p className="text-sm line-clamp-2">{c.content}</p>
                </a>
              ))}
              {receivedComments.length < receivedCommentTotal && <button className="comments-load-more" onClick={() => loadReceivedComments(receivedCommentPage + 1,true)}>加载更多收到的评论（{receivedComments.length}/{receivedCommentTotal}）</button>}
            </div>
          )}
        </div>
      )}

      {tab === 'notifications' && (
        <div className="space-y-2">
          <div className="notification-search-row"><input value={notificationKeyword} onChange={event => setNotificationKeyword(event.target.value)} placeholder="搜索通知内容" /><button type="button" onClick={openNotificationPreferences}><Settings size={14}/>通知偏好</button></div>
          <div className="notification-type-tabs">{[
            ['all','全部'],['system','系统'],['comment','评论'],['like','点赞'],['follow','关注'],['group','群组'],['access','访问']
          ].map(([value,label]) => <button key={value} className={notificationType === value ? 'active' : ''} onClick={() => setNotificationType(value as typeof notificationType)}>{label}</button>)}</div>
          <div className="notification-toolbar">
            <div><button className={notificationFilter === 'all' ? 'active' : ''} onClick={() => setNotificationFilter('all')}>全部</button><button className={notificationFilter === 'unread' ? 'active' : ''} onClick={() => setNotificationFilter('unread')}>只看未读</button></div>
            <div className="notification-actions">
              {!notificationSelectionMode ? <button onClick={() => setNotificationSelectionMode(true)}>多选</button> : <>
                <button onClick={selectCurrentNotificationPage}>全选当前页</button>
                <button onClick={() => setSelectedNotificationIds(new Set())}>取消全选</button>
                <button disabled={!selectedNotificationIds.size || notificationBusy} onClick={batchMarkNotificationsRead}>批量已读</button>
                <button className="danger" disabled={!selectedNotificationIds.size || notificationBusy} onClick={() => setNotificationConfirm('selected')}>批量删除</button>
                <button onClick={cancelNotificationSelection}>退出多选</button>
              </>}
              <details className="notification-more"><summary><MoreHorizontal size={15}/>更多</summary><div>
                <button onClick={async () => { try { await api.markAllNotificationsRead(); await loadNotifications(1, false); window.dispatchEvent(new Event('notifications-read')); } catch (error:any) { setPageNotice(error.message || '全部已读失败'); } }}>全部已读</button>
                <button onClick={() => setNotificationConfirm('read')}>清空已读</button>
                <button className="danger" onClick={() => setNotificationConfirm('all')}><Trash2 size={14}/>清空全部</button>
              </div></details>
            </div>
          </div>
          {notificationError && <div className="feed-error-state"><span>{notificationError}</span><button onClick={() => loadNotifications(notificationPage, false)}>重新加载</button></div>}
          {notifications.length === 0 ? <p className="text-center py-12 text-claude-muted">{notificationKeyword ? '没有匹配的通知' : '暂无通知'}</p> :
            notifications.map((n: any) => {
              const isNew = justArrivedIds.has(n.id);
              const targetArticleId = n.articleId || ((n.type === 'follow_new_article' || n.type === 'follow_new_version') ? n.relatedId : undefined);
              const targetGroupId = n.type?.startsWith('group_') ? n.relatedId : undefined;
              const targetUserId = n.type === 'follow' ? (n.actorUserId || n.relatedId) : undefined;
              const linkHref = targetArticleId ? '/article/' + targetArticleId : targetGroupId ? '/groups/' + targetGroupId : targetUserId ? '/user/' + targetUserId : undefined;
              return (
              <div key={n.id} className={'notification-row border transition-all ' + (n.isRead ? 'bg-claude-card border-claude-border' : 'bg-blue-50 border-blue-200') + (isNew ? ' animate-new-item' : '') + (selectedNotificationIds.has(Number(n.id)) ? ' selected' : '')}>
                {notificationSelectionMode && <label className="notification-check" aria-label={`选择通知 ${n.id}`}><input type="checkbox" checked={selectedNotificationIds.has(Number(n.id))} onChange={() => toggleNotificationSelection(Number(n.id))}/><span /></label>}
                <a href={notificationSelectionMode ? undefined : linkHref} onClick={(e) => { if (notificationSelectionMode) { e.preventDefault(); toggleNotificationSelection(Number(n.id)); return; } markAsRead(n.id); if (!linkHref) e.preventDefault(); }}><div className="flex items-center gap-2">
                  <span className={'text-xs px-1.5 py-0.5 rounded ' + notifTypeColor(n.type)}>{notifTypeLabel(n.type)}</span>
                  {!n.isRead && <span className="w-2 h-2 rounded-full bg-red-500" />}
                </div>
                <p className="text-sm mt-1">{n.content}</p>
                <p className="text-xs text-claude-muted mt-1">{formatDate(n.createdAt)}</p>
                </a>{!notificationSelectionMode && <button aria-label="删除通知" onClick={() => deleteSingleNotification(Number(n.id))}><Trash2 size={15}/></button>}
              </div>
              );
            })}
          {notifications.length < notificationTotal && <button className="comments-load-more" onClick={() => loadNotifications(notificationPage + 1, true)}>加载更多通知</button>}
        </div>
      )}

      {tab === 'reports' && (
        <div className="space-y-3">
          <div className="profile-works-toolbar"><span>我的举报记录</span><small>{myReports.length} 条</small></div>
          {myReports.length === 0 ? <p className="text-center py-12 text-claude-muted">暂无举报记录</p> : myReports.map((report:any) => <article className="report-history-card" key={report.id}><div><b>{report.targetType === 'article' ? '文章' : report.targetType === 'comment' ? '评论' : '用户'} #{report.targetId}</b><span className={'status ' + report.status}>{report.status === 'pending' ? '处理中' : report.status === 'resolved' ? '已处理' : '未采纳'}</span></div><p>{report.details || '未填写补充说明'}</p>{report.resolution && <small>处理结果：{report.resolution}</small>}</article>)}
        </div>
      )}

      {tab === 'settings' && (
        <div className="max-w-md">
          <div className="space-y-4">
            <div>
              <label className="block text-sm text-claude-muted mb-2">头像</label>
              <div className="flex items-center gap-4">
                {avatar ? <img src={mediaUrl(avatar)} alt="" className="w-20 h-20 rounded-full object-cover border-2 border-claude-border" /> :
                  <div className="w-20 h-20 rounded-full bg-claude-hover flex items-center justify-center text-2xl text-claude-muted">{(currentUser?.nickname || currentUser?.username || '?')[0]}</div>}
                <div>
                  <button onClick={() => fileInputRef.current?.click()} disabled={uploadingAvatar}
                    className="px-3 py-1.5 rounded-md border border-claude-border text-sm text-claude-muted hover:text-claude-text hover:border-claude-accent">{uploadingAvatar ? '上传中...' : '更换头像'}</button>
                  <p className="text-xs text-claude-muted/60 mt-1">支持 PNG, JPG, GIF, WebP, BMP</p>
                  <input ref={fileInputRef} type="file" accept="image/png,image/jpeg,image/gif,image/webp,image/bmp" onChange={handleAvatarUpload} className="hidden" />
                </div>
              </div>
            </div>
            <div>
              <label className="block text-sm text-claude-muted mb-1">昵称</label>
              <input type="text" value={nickname} onChange={e => setNickname(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-claude-border bg-claude-card focus:outline-none focus:border-claude-accent" />
            </div>
            <div className="pt-4 border-t border-claude-border">
              <button onClick={() => setShowPasswordModal(true)}
                className="px-4 py-2 rounded-md border border-claude-border text-sm text-claude-muted hover:text-claude-text hover:border-claude-accent">修改密码</button>
            </div>
            <div className="settings-email-row">
              <div><span><Mail size={17} /></span><div><strong>安全邮箱</strong><p>{accountEmail || '尚未绑定'} · 用于登录验证和找回密码</p></div></div>
              <button type="button" onClick={() => { setNewEmailAddress(accountEmail); setShowEmailModal(true); }}>
                {accountEmail ? '更换邮箱' : '立即绑定'}
              </button>
            </div>
            <div className="pt-4 border-t border-claude-border">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={showBadge} onChange={handleToggleBadge} className="rounded border-claude-border" />
                <span className="text-sm text-claude-muted">显示未读消息红点</span>
              </label>
            </div>
            <button onClick={handleSaveProfile} disabled={saving}
              className="px-6 py-2 rounded-lg bg-claude-text text-white text-sm hover:opacity-90 disabled:opacity-50">{saving ? '保存中...' : '保存设置'}</button>
            <div className="pt-5 mt-2 border-t border-red-200">
              <div className="rounded-xl border border-red-200 bg-red-50/60 p-4">
                <h3 className="text-sm font-medium text-red-700">危险操作</h3>
                <p className="mt-1 text-xs leading-5 text-red-600/80">注销后账号及文章、评论、消息、关注和点赞等数据将永久删除，无法恢复。</p>
                <button type="button" onClick={() => { setDeleteAccountError(''); setShowDeleteAccountModal(true); }}
                  className="mt-3 px-4 py-2 rounded-md border border-red-300 bg-white text-sm text-red-600 hover:bg-red-600 hover:text-white">注销账号</button>
              </div>
            </div>
          </div>
          {showPasswordModal && (
            <div className="fixed inset-0 bg-black/20 flex items-center justify-center z-50">
              <div className="bg-claude-card rounded-xl p-6 w-full max-w-sm mx-4 animate-slide-up">
                <h3 className="font-medium mb-4">修改密码</h3>
                <div className="space-y-3">
                  <div><label className="text-xs text-claude-muted mb-1 block">旧密码</label>
                    <input type="password" value={oldPassword} onChange={e => setOldPassword(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-claude-border bg-claude-hover text-sm" /></div>
                  <div><label className="text-xs text-claude-muted mb-1 block">新密码</label>
                    <input type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-claude-border bg-claude-hover text-sm" minLength={8} maxLength={72} /></div>
                  {passwordError && <p className="text-red-500 text-xs">{passwordError}</p>}
                  <button onClick={handleChangePassword} disabled={changingPassword}
                    className="w-full py-2 rounded-lg bg-claude-text text-white text-sm hover:opacity-90 disabled:opacity-50">{changingPassword ? '修改中...' : '确认修改'}</button>
                  <button onClick={() => setShowPasswordModal(false)}
                    className="w-full py-2 text-sm text-claude-muted hover:text-claude-text">取消</button>
                </div>
              </div>
            </div>
          )}
          {showDeleteAccountModal && (
            <div className="fixed inset-0 bg-black/35 flex items-center justify-center z-50 p-4" onMouseDown={() => !deletingAccount && setShowDeleteAccountModal(false)}>
              <div className="bg-claude-card rounded-xl p-6 w-full max-w-sm shadow-2xl animate-slide-up" onMouseDown={event => event.stopPropagation()}>
                <h3 className="text-lg font-semibold text-red-700">永久注销账号</h3>
                <p className="mt-2 text-xs leading-5 text-claude-muted">此操作无法撤销。请输入当前密码，并输入“注销账号”完成确认。</p>
                <div className="space-y-3 mt-5">
                  <div><label className="text-xs text-claude-muted mb-1 block">当前密码</label>
                    <input type="password" value={deleteAccountPassword} onChange={event => { setDeleteAccountPassword(event.target.value); setDeleteAccountError(''); }} autoComplete="current-password"
                      className="w-full px-3 py-2 rounded-lg border border-claude-border bg-claude-hover text-sm" /></div>
                  <div><label className="text-xs text-claude-muted mb-1 block">请输入“注销账号”</label>
                    <input type="text" value={deleteAccountConfirm} onChange={event => { setDeleteAccountConfirm(event.target.value); setDeleteAccountError(''); }} placeholder="注销账号"
                      className="w-full px-3 py-2 rounded-lg border border-red-200 bg-red-50/40 text-sm" /></div>
                  {deleteAccountError && <p className="text-red-600 text-xs">{deleteAccountError}</p>}
                  <button type="button" onClick={handleDeleteAccount} disabled={deletingAccount || !deleteAccountPassword || deleteAccountConfirm !== '注销账号'}
                    className="w-full py-2 rounded-lg bg-red-600 text-white text-sm hover:bg-red-700 disabled:opacity-40">{deletingAccount ? '正在注销...' : '确认永久注销'}</button>
                  <button type="button" onClick={() => { setShowDeleteAccountModal(false); setDeleteAccountPassword(''); setDeleteAccountConfirm(''); setDeleteAccountError(''); }} disabled={deletingAccount}
                    className="w-full py-2 text-sm text-claude-muted hover:text-claude-text disabled:opacity-40">取消</button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'access-reqs' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-medium">收到的访问申请</h3>
            <span className="text-xs text-claude-muted">共 {pendingRequests.filter((r: any) => r.status === 'pending').length} 条待审批</span>
          </div>
          {pendingRequests.length === 0 ? (
            <p className="text-center py-8 text-claude-muted">暂无待审批的申请</p>
          ) : (
            <div className="space-y-2 mb-6">
              {pendingRequests.map((r: any) => (
                <div key={r.id} className="p-3 rounded-lg bg-claude-card border border-claude-border">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0 cursor-pointer" onClick={() => setDetailRequest(r)}>
                      <div className="flex items-center gap-2 mb-1">
                        <div className="w-6 h-6 rounded-full bg-claude-hover flex items-center justify-center text-xs overflow-hidden flex-shrink-0">
                            {r.requesterAvatar ? <img src={mediaUrl(r.requesterAvatar)} alt="" className="w-full h-full object-cover" /> : (r.requesterName || '?')[0]}
                        </div>
                        <a href={'/user/' + r.requesterId} onClick={e => e.stopPropagation()} className="text-sm font-medium truncate hover:text-claude-accent hover:underline">{r.requesterName || '用户 ' + r.requesterId}</a>
                      </div>
                      <p className="text-xs text-claude-muted line-clamp-2" title={r.reason}>申请理由：{r.reason}</p>
                      <p className="text-xs text-claude-muted/60 mt-0.5">文章：{r.articleTitle || '文章 ' + r.articleId} · {formatDate(r.createdAt)}</p>
                    </div>
                    <div className="flex flex-col items-end gap-1 flex-shrink-0">
                      <span className={'text-xs px-1.5 py-0.5 rounded ' + (r.status === 'approved' ? 'bg-green-100 text-green-600' : r.status === 'rejected' ? 'bg-red-100 text-red-600' : 'bg-yellow-100 text-yellow-600')}>
                        {r.status === 'approved' ? '已通过' : r.status === 'rejected' ? '已拒绝' : '待审批'}
                      </span>
                    </div>
                  </div>
                  {r.status === 'pending' && (
                    <div className="flex gap-2 mt-2 pt-2 border-t border-claude-border">
                      <button onClick={() => approveRequest(r.id)} className="px-3 py-1.5 text-xs rounded-md bg-green-500 text-white hover:bg-green-600 transition-colors">通过</button>
                      <button onClick={() => rejectRequest(r.id)} className="px-3 py-1.5 text-xs rounded-md bg-red-500 text-white hover:bg-red-600 transition-colors">拒绝</button>
                    </div>
                  )}
                </div>
              ))}
              {pendingRequests.length < pendingAccessTotal && <button className="comments-load-more" onClick={() => loadPendingRequests(pendingAccessPage + 1,true)}>加载更多收到的申请（{pendingRequests.length}/{pendingAccessTotal}）</button>}
            </div>
          )}

          <h3 className="text-sm font-medium mb-2">我提交的访问申请</h3>
          {myAccessRequests.length === 0 ? (
            <p className="text-center py-8 text-claude-muted">暂无申请记录</p>
          ) : (
            <div className="space-y-2">
              {myAccessRequests.map((r: any) => (
                <div key={r.id} className="p-3 rounded-lg bg-claude-card border border-claude-border">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium truncate max-w-[200px]">{r.articleTitle || '文章 ' + r.articleId}</p>
                    <span className={'text-xs px-1.5 py-0.5 rounded ' + (r.status === 'approved' ? 'bg-green-100 text-green-600' : r.status === 'rejected' ? 'bg-red-100 text-red-600' : 'bg-yellow-100 text-yellow-600')}>
                      {r.status === 'approved' ? '已通过' : r.status === 'rejected' ? '已拒绝' : '待审批'}
                    </span>
                  </div>
                  <p className="text-xs text-claude-muted mt-1 line-clamp-2">理由：{r.reason}</p>
                  {r.reply && <p className="text-xs text-claude-muted mt-0.5">回复：{r.reply}</p>}
                  <p className="text-xs text-claude-muted/60 mt-1">{formatDate(r.createdAt)}</p>
                </div>
              ))}
              {myAccessRequests.length < myAccessTotal && <button className="comments-load-more" onClick={() => loadMyAccessRequests(myAccessPage + 1,true)}>加载更多申请记录（{myAccessRequests.length}/{myAccessTotal}）</button>}
            </div>
          )}
        </div>
      )}

      {tab === 'admin' && userRole === 'admin' && (
        <div className="space-y-6">
          {adminStats && <section className="admin-metric-grid">
            <article><strong>{adminStats.userCount || 0}</strong><span>用户总数</span></article>
            <article><strong>{adminStats.newUsers7d || 0}</strong><span>近 7 天新增</span></article>
            <article><strong>{adminStats.publishedCount || 0}</strong><span>已发布文章</span></article>
            <article><strong>{adminStats.newArticles7d || 0}</strong><span>近 7 天文章</span></article>
            <article><strong>{adminStats.commentCount || 0}</strong><span>评论总数</span></article>
          </section>}
          <section className="admin-access-ban-panel">
            <header><div><h3>IP 与设备封禁</h3><p>登录或注册成功后会更新最近使用的 IP 和设备标识；封禁会在所有 API 请求进入前生效。</p></div><button type="button" onClick={() => void loadAccessBans()}>刷新</button></header>
            {accessBans.length === 0 ? <p>暂无生效中的 IP 或设备封禁</p> : <div>{accessBans.map(item => <article key={item.id}>
              <span><b>{item.banType === 'ip' ? 'IP' : '设备'}</b><code>{item.banValue}</code><small>{item.expiresAt ? `到期：${formatDateTime(item.expiresAt)}` : '永久封禁'} · {item.creatorName || `管理员 #${item.createdBy}`}</small></span>
              <button type="button" onClick={async () => { await api.revokeAccessBan(Number(item.id)); await loadAccessBans(); }}>解除封禁</button>
            </article>)}</div>}
          </section>
          <section className="admin-broadcast-panel">
            <header><div><h3>全站广播</h3><p>发送前预览内容和接收人数；任务会在后台分批执行，可查看进度或中途取消。</p></div><span>{broadcastRecipientCount} 位接收者</span></header>
            <textarea value={broadcastContent} maxLength={1000} onChange={event => setBroadcastContent(event.target.value)} placeholder="输入需要发送给全站用户的系统通知…" />
            <div className="admin-broadcast-compose-footer"><small>{broadcastContent.length} / 1000</small><button type="button" disabled={!broadcastContent.trim() || broadcastBusy} onClick={() => setShowBroadcastConfirmation(true)}>预览并发送</button></div>
            {broadcastJobs.length > 0 && <div className="admin-broadcast-jobs">{broadcastJobs.map(job => {
              const complete = Number(job.sentCount || 0) + Number(job.failedCount || 0);
              const total = Math.max(1, Number(job.totalCount || 0));
              const percent = Math.min(100, Math.round(complete / total * 100));
              const label:Record<string,string> = { pending:'等待发送', running:'发送中', completed:'已完成', cancelled:'已取消', failed:'执行失败' };
              return <article key={job.id}><div><strong>{label[job.status] || job.status}</strong><small>{formatDateTime(job.createdAt)} · 已发送 {job.sentCount || 0} / {job.totalCount || 0}{Number(job.failedCount || 0) > 0 ? ` · 失败 ${job.failedCount}` : ''}</small></div><span className="admin-broadcast-progress"><i style={{width:`${percent}%`}} /></span>{(job.status === 'pending' || job.status === 'running') && <button type="button" onClick={() => setBroadcastCancelTarget(job)}>取消任务</button>}</article>;
            })}</div>}
          </section>
          <section className="admin-audit-panel">
            <header><div><h3>管理操作审计</h3><p>最近 20 条高风险管理操作，便于上线后追踪操作者和结果。</p></div><button type="button" onClick={() => void loadAuditEvents()}>刷新</button></header>
            {auditEvents.length === 0 ? <p>暂无审计记录</p> : <div>{auditEvents.map(event => <article key={event.id}><span><b>{event.action}</b><small>{event.actorName || `管理员 #${event.actorId}`} · {formatDateTime(event.createdAt)}</small></span><em>{event.target || '—'}</em><strong>{event.result}</strong></article>)}</div>}
          </section>
          <section className="admin-report-panel">
            <header>
              <div><h3>内容举报</h3><p>核对举报对象后给出明确处理说明，结果会通知举报人。</p></div>
              <CustomSelect value={adminReportStatus} onChange={value => setAdminReportStatus(value as typeof adminReportStatus)}
                ariaLabel="举报处理状态" options={[
                  { value:'pending', label:'待处理' }, { value:'resolved', label:'已处理' },
                  { value:'rejected', label:'未采纳' }, { value:'all', label:'全部' },
                ]} />
            </header>
            {adminReports.length === 0 ? <p className="admin-report-empty">当前没有符合条件的举报</p> :
              <div className="admin-report-list">{adminReports.map((report:any) => {
                const targetHref = report.targetType === 'article' ? `/article/${report.targetId}` : report.targetType === 'user' ? `/user/${report.targetId}` : '';
                const reasonLabels:Record<string,string> = { spam:'垃圾广告', abuse:'辱骂骚扰', copyright:'版权侵权', privacy:'隐私泄露', misinformation:'虚假信息', other:'其他问题' };
                return <article key={report.id}>
                  <div className="admin-report-main">
                    <span>{report.targetType === 'article' ? '文章' : report.targetType === 'comment' ? '评论' : '用户'} #{report.targetId}</span>
                    <strong>{reasonLabels[report.reason] || report.reason}</strong>
                    {report.details && <p>{report.details}</p>}
                    <small>举报人 #{report.reporterId} · {formatDateTime(report.createdAt)}</small>
                    {report.resolution && <em>处理说明：{report.resolution}</em>}
                  </div>
                  <div className="admin-report-actions">
                    {targetHref && <a href={targetHref}>查看对象</a>}
                    {report.status === 'pending' ? <>
                      <button type="button" onClick={() => handleResolveReport(report, 'rejected')}>不予采纳</button>
                      <button type="button" className="primary" onClick={() => handleResolveReport(report, 'resolved')}>确认处理</button>
                    </> : <b className={report.status}>{report.status === 'resolved' ? '已处理' : '未采纳'}</b>}
                  </div>
                </article>;
              })}</div>}
          </section>
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-medium">待审批的访问申请</h3>
            <span className="text-xs text-claude-muted">共 {pendingRequests.filter((r: any) => r.status === 'pending').length} 条待审批</span>
          </div>
          {pendingRequests.length === 0 ? (
            <p className="text-center py-8 text-claude-muted">暂无待审批的申请</p>
          ) : (
            <div className="space-y-2 mb-6">
              {pendingRequests.map((r: any) => (
                <div key={r.id} className="p-3 rounded-lg bg-claude-card border border-claude-border">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium truncate max-w-[200px]">{r.articleTitle || '文章 ' + r.articleId}</p>
                    <span className={'text-xs px-1.5 py-0.5 rounded ' + (r.status === 'approved' ? 'bg-green-100 text-green-600' : r.status === 'rejected' ? 'bg-red-100 text-red-600' : 'bg-yellow-100 text-yellow-600')}>
                      {r.status === 'approved' ? '已通过' : r.status === 'rejected' ? '已拒绝' : '待审批'}
                    </span>
                  </div>
                  <p className="text-xs text-claude-muted mt-1">申请者：{r.requesterName || '用户 ' + r.requesterId} | 理由：{r.reason}</p>
                  {r.reply && <p className="text-xs text-claude-muted mt-0.5">回复：{r.reply}</p>}
                  <p className="text-xs text-claude-muted/60 mt-1">{formatDate(r.createdAt)}</p>
                  {r.status === 'pending' && (
                    <div className="flex gap-2 mt-2">
                      <button onClick={() => approveRequest(r.id)} className="px-3 py-1.5 text-xs rounded-md bg-green-500 text-white hover:bg-green-600 transition-colors">通过</button>
                      <button onClick={() => rejectRequest(r.id)} className="px-3 py-1.5 text-xs rounded-md bg-red-500 text-white hover:bg-red-600 transition-colors">拒绝</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* User management */}
          <h3 className="text-sm font-medium mb-3 mt-6">用户管理</h3>
          <div className="admin-user-filters">
            <input value={adminUserKeyword} onChange={event => { setAdminUserKeyword(event.target.value); setAdminUserPage(1); }} placeholder="搜索 ID、账号、昵称或邮箱" />
            <CustomSelect value={adminUserFilter} onChange={value => { setAdminUserFilter(value as typeof adminUserFilter); setAdminUserPage(1); }}
              ariaLabel="用户状态筛选" options={[
                { value:'all', label:'全部用户' }, { value:'active', label:'正常' },
                { value:'banned', label:'已封禁' }, { value:'muted', label:'已禁言' },
                { value:'admin', label:'管理员' },
              ]} />
            <span>{adminUserTotal} 人</span>
          </div>
          {adminUsers.length > 0 && (
            <div className="space-y-2 mb-6">
              {pagedAdminUsers.map((u: any) => (
                <div key={u.id} className="flex items-center justify-between p-3 rounded-lg bg-claude-card border border-claude-border">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-claude-hover flex items-center justify-center text-xs">{u.nickname?.[0] || u.username[0]}</div>
                    <div><p className="text-sm font-medium">{u.nickname || u.username}</p><p className="text-xs text-claude-muted">ID: {u.id} &middot; {u.role}</p></div>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap justify-end">
                    <a href={`/user/${u.id}`} className="px-2 py-1 text-xs rounded bg-claude-hover text-claude-text hover:bg-claude-border">进入主页</a>
                    {u.role !== 'admin' && <>{u.isBanned ? (
                      <button onClick={() => handleAdminBan(u, false)} className="px-2 py-1 text-xs rounded bg-green-100 text-green-700 hover:bg-green-200">解封</button>
                    ) : (<button onClick={() => handleAdminBan(u, true)} className="px-2 py-1 text-xs rounded bg-red-100 text-red-700 hover:bg-red-200">封禁</button>)}
                    {u.isMuted ? (
                      <button onClick={() => handleAdminMute(u, false)} className="px-2 py-1 text-xs rounded bg-green-100 text-green-700 hover:bg-green-200">解禁</button>
                    ) : (<button onClick={() => handleAdminMute(u, true)} className="px-2 py-1 text-xs rounded bg-yellow-100 text-yellow-700 hover:bg-yellow-200">禁言</button>)}
                    <button onClick={() => handleAccessBan(u, 'ban_ip')} className="px-2 py-1 text-xs rounded bg-red-100 text-red-700 hover:bg-red-200">封禁此 IP</button>
                    <button onClick={() => handleAccessBan(u, 'ban_device')} className="px-2 py-1 text-xs rounded bg-red-100 text-red-700 hover:bg-red-200">封禁此设备</button>
                    <button onClick={() => handleAdminDeleteArticle(u.id)} className="px-2 py-1 text-xs rounded bg-red-100 text-red-700 hover:bg-red-200">删除所有文章</button>
                    <button onClick={() => handleAdminDeleteUser(u)} className="px-2 py-1 text-xs rounded bg-red-600 text-white hover:bg-red-700">删除用户</button></>}
                  </div>
                </div>
              ))}
              <div className="admin-user-pagination"><button disabled={adminUserPage <= 1} onClick={() => setAdminUserPage(page => page - 1)}>上一页</button><span>{Math.min(adminUserPage, adminUserPageCount)} / {adminUserPageCount}</span><button disabled={adminUserPage >= adminUserPageCount} onClick={() => setAdminUserPage(page => page + 1)}>下一页</button></div>
            </div>
          )}

          <button type="button" aria-expanded={showFollowManager} className={`admin-follow-trigger${showFollowManager ? ' active' : ''}`} onClick={() => setShowFollowManager(current => !current)}>关注管理 <span>{adminUserTotal} 位用户　{showFollowManager ? '收起' : '按用户分页管理'}</span></button>
          {showFollowManager && <section className={`admin-follow-inline${managedFollowUser ? ' has-selection' : ''}`}>
            <div className="admin-follow-user-list">
              {adminFollowUsers.length === 0 ? <p>暂无用户</p> : adminFollowUsers.map((u:any) => <article key={u.id} className={managedFollowUserId === Number(u.id) ? 'selected' : ''}>
                <a href={`/user/${u.id}`} className="admin-follow-user-main">
                  <span className="admin-follow-user-avatar">{u.avatar ? <img src={mediaUrl(u.avatar)} alt="" /> : (u.nickname || u.username || '?')[0]}</span>
                  <span><strong>{u.nickname || u.username || `用户 ${u.id}`}</strong><small>ID {u.id} · {u.role === 'admin' ? '管理员' : '用户'}</small></span>
                </a>
                <div className="admin-follow-user-counts"><span>选择后按方向加载关系</span></div>
                <button type="button" className="admin-follow-user-action" onClick={() => {
                  setManagedFollowUserId(Number(u.id));
                  setAdminFollowView('following');
                }}>{managedFollowUserId === Number(u.id) ? '正在管理' : '管理关系'}</button>
              </article>)}
            </div>
            {managedFollowUser && <aside className="admin-follow-relation-panel">
              <header>
                <div>
                  <strong>{managedFollowUser.nickname || managedFollowUser.username}</strong>
                  <small>管理该用户的关注关系</small>
                </div>
                <button type="button" onClick={() => setManagedFollowUserId(null)} aria-label="关闭关系管理"><X size={18} /></button>
              </header>
              <div className="admin-follow-relation-tabs">
                <button type="button" className={adminFollowView === 'following' ? 'active' : ''} onClick={() => setAdminFollowView('following')}>正在关注 {adminFollowView === 'following' && <b>{adminFollowTotal}</b>}</button>
                <button type="button" className={adminFollowView === 'followers' ? 'active' : ''} onClick={() => setAdminFollowView('followers')}>粉丝 {adminFollowView === 'followers' && <b>{adminFollowTotal}</b>}</button>
              </div>
              <div className="admin-follow-relation-list">
                {managedFollowRelations.length === 0 ? <p>当前没有{adminFollowView === 'following' ? '正在关注的用户' : '粉丝'}</p> : managedFollowRelations.map((relation: any) => {
                  const relatedUser = relation.counterpart;
                  const relatedName = relatedUser.nickname || relatedUser.username || `用户 ${relatedUser.id}`;
                  return <article key={relation.id}>
                    <a href={`/user/${relatedUser.id}`} className="admin-follow-relation-user">
                      <span className="admin-follow-user-avatar">{relatedUser.avatar ? <img src={mediaUrl(relatedUser.avatar)} alt="" /> : relatedName[0]}</span>
                      <span><strong>{relatedName}</strong><small>{relation.createdAt ? formatDateTime(relation.createdAt) : '关注时间未知'}</small></span>
                    </a>
                    <div className="admin-follow-relation-actions">
                      <a href={`/user/${relatedUser.id}`}>查看主页</a>
                      <button type="button" onClick={() => handleDeleteFollow(Number(relation.id))}>解除关系</button>
                    </div>
                  </article>;
                })}
                {adminFollows.length < adminFollowTotal && <button type="button" className="feed-load-more" onClick={() => loadAdminFollows(adminFollowPage + 1, true)}>加载更多关系</button>}
              </div>
            </aside>}
          </section>}
        </div>
      )}

      </div>

      {/* 粉丝/关注侧滑面板 */}
      {showFollowerPanel && (
        <div className="fixed inset-0 bg-black/20 flex items-center justify-center z-50">
          <div className="bg-claude-card rounded-xl p-6 w-full max-w-md mx-4 animate-slide-up max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-medium">{showFollowerPanel === 'followers' ? '我的粉丝' : '我的关注'}</h3>
              <button onClick={() => setShowFollowerPanel(null)} className="text-claude-muted hover:text-claude-text text-sm">关闭</button>
            </div>
            <div className="space-y-2 overflow-y-auto flex-1">
              {(showFollowerPanel === 'followers' ? myFollowers : myFollowing).length === 0 ? (
                <p className="text-center py-8 text-claude-muted">{showFollowerPanel === 'followers' ? '还没有粉丝' : '还没有关注的人'}</p>
              ) : (<>
                {(showFollowerPanel === 'followers' ? myFollowers : myFollowing).map((f: any) => (
                  <a key={f.id} href={'/user/' + f.id} onClick={() => setShowFollowerPanel(null)}
                    className="flex items-center gap-3 p-3 rounded-lg bg-claude-card border border-claude-border hover:border-claude-accent transition-all">
                    <div className="w-8 h-8 rounded-full bg-claude-hover flex items-center justify-center text-xs overflow-hidden">
                            {f.avatar ? <img src={mediaUrl(f.avatar)} alt="" className="w-full h-full object-cover" /> : (f.nickname || f.username || '?')[0]}
                    </div>
                    <div><p className="text-sm font-medium">{f.nickname || f.username}</p>
                    <p className="text-xs text-claude-muted">{f.followedAt ? '关注于 ' + formatDate(f.followedAt) : ''}</p></div>
                  </a>
                ))}
                {showFollowerPanel === 'followers' && myFollowers.length < followerTotal && <button className="comments-load-more" onClick={() => loadFollowers(followerPage + 1,true)}>加载更多粉丝</button>}
                {showFollowerPanel === 'following' && myFollowing.length < followingTotal && <button className="comments-load-more" onClick={() => loadFollowing(followingPage + 1,true)}>加载更多关注</button>}
              </>)}
            </div>
          </div>
        </div>
      )}
      {/* 访问申请详情弹窗 */}
      {detailRequest && (
        <div className="fixed inset-0 bg-black/20 flex items-center justify-center z-50">
          <div className="bg-claude-card rounded-xl p-6 w-full max-w-lg mx-4 animate-slide-up">
            <h3 className="font-medium mb-4">访问申请详情</h3>
            <div className="space-y-3 text-sm">
              <div>
                <span className="text-claude-muted">申请者：</span>
                <span className="font-medium">
                  <a href={'/user/' + detailRequest.requesterId} className="hover:text-claude-accent hover:underline">{detailRequest.requesterName || '用户 ' + detailRequest.requesterId}</a>
                </span>
              </div>
              <div>
                <span className="text-claude-muted">文章：</span>
                <a href={'/article/' + detailRequest.articleId} className="hover:text-claude-accent hover:underline">{detailRequest.articleTitle || '文章 ' + detailRequest.articleId}</a>
              </div>
              <div>
                <span className="text-claude-muted">申请理由：</span>
                <p className="mt-1 p-2 rounded bg-claude-hover whitespace-pre-wrap">{detailRequest.reason}</p>
              </div>
              <div>
                <span className="text-claude-muted">状态：</span>
                <span className={'text-xs px-1.5 py-0.5 rounded ' + (detailRequest.status === 'approved' ? 'bg-green-100 text-green-600' : detailRequest.status === 'rejected' ? 'bg-red-100 text-red-600' : 'bg-yellow-100 text-yellow-600')}>
                  {detailRequest.status === 'approved' ? '已通过' : detailRequest.status === 'rejected' ? '已拒绝' : '待审批'}
                </span>
              </div>
              <div>
                <span className="text-claude-muted">申请时间：</span>
                <span>{formatDateTime(detailRequest.createdAt)}</span>
              </div>
              {detailRequest.reply && (
                <div>
                  <span className="text-claude-muted">回复：</span>
                  <p className="mt-1 p-2 rounded bg-claude-hover">{detailRequest.reply}</p>
                </div>
              )}
              {detailRequest.status === 'pending' && (
                <div className="flex gap-2 pt-2">
                  <button onClick={() => { approveRequest(detailRequest.id); setDetailRequest(null); }} className="flex-1 py-2 rounded-lg bg-green-500 text-white hover:bg-green-600 text-sm transition-colors">通过</button>
                  <button onClick={() => { rejectRequest(detailRequest.id); setDetailRequest(null); }} className="flex-1 py-2 rounded-lg bg-red-500 text-white hover:bg-red-600 text-sm transition-colors">拒绝</button>
                </div>
              )}
            </div>
            <button onClick={() => setDetailRequest(null)} className="w-full mt-4 py-2 rounded-lg border border-claude-border text-sm text-claude-muted hover:text-claude-text">关闭</button>
          </div>
        </div>
      )}
      {adminRestriction && <div className="admin-action-backdrop" onMouseDown={() => setAdminRestriction(null)}><section className="admin-action-card" role="dialog" aria-modal="true" onMouseDown={event => event.stopPropagation()}><header><div><strong>{adminRestriction.kind === 'ban' ? '封禁用户' : adminRestriction.kind === 'mute' ? '禁言用户' : adminRestriction.kind === 'ban_ip' ? '封禁此 IP' : '封禁此设备'}</strong><small>{adminRestriction.user.nickname || adminRestriction.user.username}</small></div><button onClick={() => setAdminRestriction(null)}>×</button></header><div className="admin-duration-options">{[{ value: 60, label: '一小时' }, { value: 1440, label: '一天' }, { value: 10080, label: '一周' }, { value: 43200, label: '一个月' }, { value: 0, label: '永久' }, { value: 'custom' as const, label: '自定义时间' }].map(option => <button key={String(option.value)} className={restrictionDuration === option.value ? 'active' : ''} onClick={() => setRestrictionDuration(option.value)}>{option.label}</button>)}</div>{restrictionDuration === 'custom' && <label className="admin-custom-time"><span>选择到期时间</span><input type="datetime-local" value={restrictionUntil} min={new Date(Date.now() + 60000).toISOString().slice(0, 16)} onChange={event => setRestrictionUntil(event.target.value)} /></label>}<footer><button onClick={() => setAdminRestriction(null)}>取消</button><button className="primary-action" onClick={applyAdminRestriction}>确认{adminRestriction.kind === 'mute' ? '禁言' : '封禁'}</button></footer></section></div>}
      {avatarCropFile && <ImageCropper file={avatarCropFile} title="裁切头像" initialAspect={1} aspects={[1]} onCancel={() => setAvatarCropFile(null)} onConfirm={uploadCroppedAvatar} />}
      {showNotificationPreferences && <div className="system-modal-backdrop" onMouseDown={() => setShowNotificationPreferences(false)}>
        <section className="system-modal-card notification-preference-card" role="dialog" aria-modal="true" onMouseDown={event => event.stopPropagation()}>
          <header><div><strong>通知偏好</strong><small>关闭后不再展示该类通知及未读数</small></div><button onClick={() => setShowNotificationPreferences(false)}><X size={18}/></button></header>
          <div className="system-modal-body">{[
            ['system','系统与管理员通知'],['comment','评论与回复'],['like','点赞'],['follow','关注与关注作者更新'],['group','群组动态'],['access','访问申请']
          ].map(([key,label]) => <label className="notification-preference-row" key={key}><span>{label}</span><input type="checkbox" checked={notificationPreferences[key] !== false} onChange={event => setNotificationPreferences(current => ({...current,[key]:event.target.checked}))}/></label>)}</div>
          <footer><button onClick={() => setShowNotificationPreferences(false)}>取消</button><button className="primary-action" onClick={saveNotificationPreferences}>保存偏好</button></footer>
        </section>
      </div>}
      <ConfirmDialog open={Boolean(notificationConfirm)}
        title={notificationConfirm === 'selected' ? '批量删除通知' : notificationConfirm === 'read' ? '清空已读通知' : '清空所有通知'}
        description={notificationConfirm === 'selected' ? `将删除已选择的 ${selectedNotificationIds.size} 条通知，删除后无法恢复。` : notificationConfirm === 'read' ? '所有已读通知都会删除，未读通知将保留。删除后无法恢复。' : '所有历史通知都会删除且无法恢复。确定继续吗？'}
        confirmLabel={notificationConfirm === 'read' ? '清空已读' : '确认删除'} danger busy={notificationBusy}
        onCancel={() => setNotificationConfirm(null)} onConfirm={confirmNotificationDeletion} />
      <TextInputDialog open={Boolean(bookmarkFolderDialog)} title={bookmarkFolderDialog?.mode === 'rename' ? '重命名收藏夹' : '新建收藏夹'} description="收藏夹用于区分稍后阅读、灵感素材等内容。" initialValue={bookmarkFolderDialog?.folder?.name || ''} placeholder="收藏夹名称" onCancel={() => setBookmarkFolderDialog(null)} onConfirm={saveBookmarkFolder}/>
      <ConfirmDialog open={Boolean(bookmarkFolderToDelete)} title="删除收藏夹" description="收藏夹内的文章会移入默认收藏夹，不会取消收藏。" confirmLabel="删除收藏夹" danger onCancel={() => setBookmarkFolderToDelete(null)} onConfirm={async () => { if (!bookmarkFolderToDelete) return; await api.deleteBookmarkFolder(bookmarkFolderToDelete.id); setBookmarkFolderToDelete(null); setSelectedBookmarkFolderId(null); await loadBookmarkFolders(); await loadBookmarks(1,false,null); }}/>
      <ConfirmDialog open={confirmClearHistory} title="清空浏览历史" description="所有浏览记录都会删除，文章本身不受影响。" confirmLabel="清空历史" danger onCancel={() => setConfirmClearHistory(false)} onConfirm={async () => { await api.clearBrowsingHistory(); setConfirmClearHistory(false); await loadHistory(1,false); }}/>
      <ConfirmDialog open={Boolean(trashDeleteTarget)} title="永久删除文章" description={`《${trashDeleteTarget?.title || '未命名文章'}》将被彻底删除且无法恢复。`} confirmLabel="永久删除" danger onCancel={() => setTrashDeleteTarget(null)} onConfirm={async () => { if (!trashDeleteTarget) return; await api.permanentlyDeleteArticle(trashDeleteTarget.id); setTrashDeleteTarget(null); await loadTrash(1,false); }}/>
      <ConfirmDialog open={Boolean(commentDeleteTarget)} title="删除这条评论？" description="评论删除后无法恢复，请确认是否继续。" confirmLabel="确认删除" danger onCancel={() => setCommentDeleteTarget(null)} onConfirm={async () => { if (!commentDeleteTarget) return; await api.deleteComment(commentDeleteTarget.id); setCommentDeleteTarget(null); await loadSentComments(1,false); }}/>
      <ConfirmDialog open={Boolean(pendingAdminAction)} title={pendingAdminAction?.kind === 'unban' ? '解除用户封禁？' : pendingAdminAction?.kind === 'delete_follow' ? '解除关注关系？' : pendingAdminAction?.kind === 'delete_articles' ? '永久删除该用户全部文章？' : '永久删除用户？'} description={pendingAdminAction?.kind === 'delete_user' ? `用户“${pendingAdminAction.target?.nickname || pendingAdminAction.target?.username || ''}”及其文章、评论、消息和关注关系都会被删除，且无法恢复。` : pendingAdminAction?.kind === 'delete_articles' ? '该用户的全部文章将永久删除且无法恢复。' : '请确认是否继续执行此管理操作。'} confirmLabel="确认执行" danger onCancel={() => setPendingAdminAction(null)} onConfirm={confirmAdminAction}/>
      <TextInputDialog open={Boolean(reportResolutionTarget)} title={reportResolutionTarget?.status === 'resolved' ? '确认违规并处理' : '不予采纳举报'} description="请填写将通知给举报人的处理说明。" placeholder="输入处理结论和依据" allowEmpty={false} confirmLabel="提交处理结果" onCancel={() => setReportResolutionTarget(null)} onConfirm={confirmResolveReport}/>
      <ConfirmDialog open={Boolean(pageNotice)} title="操作未完成" description={pageNotice} confirmLabel="知道了" showCancel={false} onCancel={() => setPageNotice('')} onConfirm={() => setPageNotice('')}/>
      {showBroadcastConfirmation && <div className="system-dialog-backdrop" onMouseDown={() => setShowBroadcastConfirmation(false)}><section className="system-dialog broadcast-preview-dialog" role="alertdialog" aria-modal="true" aria-labelledby="broadcast-preview-title" onMouseDown={event => event.stopPropagation()}><header><div><span>FINAL CHECK</span><h2 id="broadcast-preview-title">确认发送全站广播</h2></div><button type="button" onClick={() => setShowBroadcastConfirmation(false)}><X size={19}/></button></header><p>这条通知预计发送给 <b>{broadcastRecipientCount}</b> 位用户。发送后已送达的通知不能自动撤回。</p><blockquote>{broadcastContent}</blockquote><footer><button type="button" onClick={() => setShowBroadcastConfirmation(false)} disabled={broadcastBusy}>返回修改</button><button type="button" className="primary" onClick={confirmBroadcast} disabled={broadcastBusy}>{broadcastBusy ? '正在创建任务…' : '确认并开始发送'}</button></footer></section></div>}
      <ConfirmDialog open={Boolean(broadcastCancelTarget)} title="取消广播任务？" description="尚未发送的用户将不再收到通知；已经送达的通知会保留。" confirmLabel="确认取消" danger busy={broadcastBusy} onCancel={() => setBroadcastCancelTarget(null)} onConfirm={cancelBroadcast}/>
      <ConfirmDialog open={Boolean(adminNotice)} title={adminNotice?.title || '操作失败'} description={adminNotice?.message || ''} confirmLabel="知道了" showCancel={false} onCancel={() => setAdminNotice(null)} onConfirm={() => setAdminNotice(null)}/>
      {showEmailModal && <div className="system-modal-backdrop" onMouseDown={() => setShowEmailModal(false)}>
        <section className="system-modal-card email-binding-card" role="dialog" aria-modal="true" onMouseDown={event => event.stopPropagation()}>
          <header><div><strong>{accountEmail ? '更换安全邮箱' : '绑定安全邮箱'}</strong><small>验证码会发送到新邮箱</small></div>
            <button type="button" onClick={() => setShowEmailModal(false)}><X size={18} /></button></header>
          <div className="system-modal-body space-y-3">
            <label className="auth-field"><span>新邮箱</span>
              <input type="email" value={newEmailAddress} onChange={event => setNewEmailAddress(event.target.value)} />
            </label>
            {emailDevelopmentCode && <p className="development-code">本地开发验证码：<b>{emailDevelopmentCode}</b></p>}
            <label className="auth-field"><span>邮箱验证码</span>
              <div className="email-code-row">
                <input value={emailVerificationCode} onChange={event => setEmailVerificationCode(event.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" placeholder="6 位数字" />
                <button type="button" disabled={emailSettingsBusy || emailCodeCooldown > 0} onClick={requestSettingsEmailCode}>
                  {emailCodeCooldown > 0 ? `${emailCodeCooldown}s` : '获取验证码'}
                </button>
              </div>
            </label>
            {accountEmail && <label className="auth-field"><span>当前密码</span>
              <input type="password" value={emailPassword} onChange={event => setEmailPassword(event.target.value)} autoComplete="current-password" />
            </label>}
            <p className="auth-security-note"><ShieldCheck size={16} />{accountEmail ? '更换邮箱属于高风险操作，完成后将退出当前会话。' : '首次绑定只验证新邮箱，不需要输入当前密码；绑定后可用邮箱找回密码。'}</p>
            {emailSettingsError && <p className="auth-error">{emailSettingsError}</p>}
          </div>
          <footer><button type="button" onClick={() => setShowEmailModal(false)}>取消</button>
            <button type="button" className="primary-action" disabled={emailSettingsBusy} onClick={saveAccountEmail}>{accountEmail ? '确认更换' : '确认绑定'}</button></footer>
        </section>
      </div>}
      <style>{`@keyframes newItemPulse { 0%,100% { background-color: transparent; } 30%,70% { background-color: #fff7ed; } } .animate-new-item { animation: newItemPulse 2.5s ease-in-out; }`}</style>
    </div>
  );
}
