const CONFIGURED_API_BASE = process.env.NEXT_PUBLIC_API_URL;
const DEVICE_ID_KEY = 'starwrite_device_id';

function deviceId(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    let value = window.localStorage.getItem(DEVICE_ID_KEY);
    if (!value) {
      value = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
      window.localStorage.setItem(DEVICE_ID_KEY, value);
    }
    return value;
  } catch {
    return undefined;
  }
}

function apiBase(): string {
  // 浏览器始终使用同源 API：本地由 Next.js rewrites 转发，生产由 Nginx 转发。
  // 这样无需向公网暴露 8080，也不会在 HTTPS 页面中触发混合内容。
  if (CONFIGURED_API_BASE && CONFIGURED_API_BASE !== 'auto') return CONFIGURED_API_BASE;
  return '/api/v1';
}

export function mediaUrl(value?: string | null): string {
  if (!value) return '';
  if (/^https?:\/\//i.test(value)) {
    if (typeof window !== 'undefined') {
      try {
        const url = new URL(value);
        const isLocalBackend = url.port === '8080' && (
          url.hostname === 'localhost' ||
          url.hostname === '127.0.0.1' ||
          url.hostname === window.location.hostname
        );
        if (isLocalBackend) {
          return `${window.location.origin}${url.pathname}${url.search}${url.hash}`;
        }
      } catch { /* keep the original value below */ }
    }
    return value;
  }
  if (value.startsWith('//') || value.startsWith('data:') || value.startsWith('blob:')) return value;
  const origin = apiBase().replace(/\/api\/v1\/?$/, '');
  return `${origin}/${value.replace(/^\//, '')}`;
}

export function stripSignedMediaUrls(value?: string | null): string {
  if (!value) return value || '';
  return value.replace(
    /\/uploads\/([A-Za-z0-9._-]+)\?article=\d+&scope=(?:visible|full)&version=\d+&expires=\d+&signature=[A-Za-z0-9_-]+/g,
    '/uploads/$1',
  );
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export class ApiError extends Error {
  constructor(
    public readonly code: number,
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function decodeApiResponse<T>(status: number, ok: boolean, text: string): T {
  if (status === 204) return undefined as T;
  let json: any;
  try { json = text ? JSON.parse(text) : null; } catch { json = null; }
  if (!json || typeof json !== 'object') {
    const message = status === 502 || status === 503
      ? '服务暂时不可用，请稍后重试'
      : ok ? '服务器返回了无法识别的数据' : `请求失败（HTTP ${status}）`;
    throw new ApiError(status, message, status);
  }
  if (!ok || json.code !== 200) {
    const serverMessage = typeof json.message === 'string' ? json.message : '';
    const safeMessage = status >= 500 && status !== 503 ? '服务器内部错误，请稍后重试' : (serverMessage || '请求失败');
    throw new ApiError(Number(json.code || status), safeMessage, status);
  }
  return json.data as T;
}

class ApiClient {
  private async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json', ...options.headers };
    const currentDeviceId = deviceId();
    if (currentDeviceId) headers['X-Device-Id'] = currentDeviceId;
    // 后端 JWT 存在 HttpOnly Cookie 中，credentials:'include' 是所有登录态请求的必要条件。
    const controller = new AbortController();
    const timeoutMs = options.timeoutMs ?? (path.startsWith('/ai/') ? 60_000 : 20_000);
    const timeout = globalThis.setTimeout(() => controller.abort('timeout'), timeoutMs);
    const cancel = () => controller.abort('cancelled');
    options.signal?.addEventListener('abort', cancel, { once: true });
    let res: Response;
    try {
      res = await fetch(apiBase() + path, {
        method: options.method || 'GET',
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        credentials: 'include',
        signal: controller.signal,
      });
    } catch {
      if (controller.signal.aborted) throw new ApiError(408, '请求超时或已取消，请重试', 408);
      throw new ApiError(0, '网络连接中断，请检查网络后重试', 0);
    } finally {
      globalThis.clearTimeout(timeout);
      options.signal?.removeEventListener('abort', cancel);
    }
    const text = await res.text();
    return decodeApiResponse<T>(res.status, res.ok, text);
  }

  login = (username: string, password: string, emailCode?: string) =>
    this.request<{ user?: any; verificationRequired?: boolean; maskedEmail?: string; expiresIn?: number; resendAfter?: number; developmentCode?: string; emailBindingRequired?: boolean }>(
      '/auth/login', { method: 'POST', body: { username, password, emailCode } });
  requestLoginEmailCode = (username: string, password: string) =>
    this.request<{ maskedEmail: string; expiresIn: number; resendAfter: number; developmentCode?: string }>(
      '/auth/email-codes/login', { method: 'POST', body: { username, password } });
  requestRegistrationEmailCode = (email: string) =>
    this.request<{ maskedEmail: string; expiresIn: number; resendAfter: number; developmentCode?: string }>(
      '/auth/email-codes/register', { method: 'POST', body: { email } });
  requestPasswordResetEmailCode = (account: string) =>
    this.request<{ message: string; maskedEmail: string; expiresIn: number; resendAfter: number; developmentCode?: string }>(
      '/auth/email-codes/password-reset', { method: 'POST', body: { account } });
  resetPasswordByEmail = (account: string, emailCode: string, newPassword: string) =>
    this.request<void>('/auth/password-reset', { method: 'POST', body: { account, emailCode, newPassword } });
  register = (username: string, password: string, nickname: string | undefined, email: string, emailCode: string, avatar?: string) =>
    this.request<{ user: any }>('/auth/register', { method: 'POST', body: { username, password, nickname, email, emailCode, avatar } });
  logout = () => this.request<void>('/auth/logout', { method: 'POST' });
  getMe = () => this.request<any>('/auth/me');
  getSession = () => this.request<any | null>('/auth/session');

  private appendTagIds(path: string, tagIds: number[] = []) {
    return tagIds.reduce((value, id) => value + '&tagIds=' + encodeURIComponent(id), path);
  }

  getArticles = (page = 1, size = 20, sort?: string, days?: number, tagIds: number[] = [], from?: string, to?: string) => {
    let path = '/articles?page=' + page + '&size=' + size;
    if (sort) path += '&sort=' + sort;
    if (days) path += '&days=' + days;
    if (from && to) path += '&from=' + encodeURIComponent(from) + '&to=' + encodeURIComponent(to);
    return this.request<{ records: any[]; total: number }>(this.appendTagIds(path, tagIds));
  };
  getRandomArticles = (limit = 20, days?: number, tagIds: number[] = []) => {
    let path = '/articles/random?limit=' + limit;
    if (days) path += '&days=' + days;
    return this.request<any[]>(this.appendTagIds(path, tagIds));
  };
  getRandomArticlesByDate = (from: string, to: string, limit = 20, tagIds: number[] = []) => this.request<any[]>(this.appendTagIds('/articles/random?from=' + encodeURIComponent(from) + '&to=' + encodeURIComponent(to) + '&limit=' + limit, tagIds));
  getRandomArticlePage = (page = 1, size = 20, seed = 1, days?: number, tagIds: number[] = [], from?: string, to?: string) => {
    let path = `/articles/random-page?page=${page}&size=${size}&seed=${Math.trunc(seed)}`;
    if (days) path += `&days=${days}`;
    if (from && to) path += `&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
    return this.request<{ records:any[]; total:number; pages:number }>(this.appendTagIds(path, tagIds));
  };
  getArticle = (id: number) => this.request<any>('/articles/' + id);
  createArticle = (data: any) => this.request<any>('/articles', { method: 'POST', body: data });
  updateArticle = (id: number, data: any) => this.request<any>('/articles/' + id, { method: 'PUT', body: data });
  createDraftCollection = (id: number, data: any) => this.request<any>('/articles/' + id + '/draft-collection', { method: 'POST', body: data });
  deleteArticle = (id: number) => this.request<void>('/articles/' + id, { method: 'DELETE' });
  deleteCurrentArticleVersion = (id: number) => this.request<void>('/articles/' + id + '/versions/current', { method: 'DELETE' });
  getArticleVersions = (id: number) => this.request<any[]>('/articles/' + id + '/versions');
  reorderArticleVersions = (id: number, versionIds: number[]) => this.request<void>('/articles/' + id + '/versions/order', { method: 'PUT', body: { versionIds } });
  renameArticleVersion = (id: number, versionId: number, name: string) => this.request<void>('/articles/' + id + '/versions/' + versionId + '/name', { method: 'PUT', body: { name } });
  updateArticleVersion = (id: number, versionId: number, data: any) => this.request<void>('/articles/' + id + '/versions/' + versionId, { method: 'PUT', body: data });
  toggleLike = (articleId: number, versionId = 0) => this.request<boolean>('/articles/' + articleId + '/like?versionId=' + versionId, { method: 'POST' });
  getLikeStatus = (articleId: number, versionId = 0) => this.request<boolean>('/articles/' + articleId + '/like-status?versionId=' + versionId);
  toggleBookmark = (articleId: number) => this.request<boolean>('/articles/' + articleId + '/bookmark', { method: 'POST' });
  getBookmarkStatus = (articleId: number) => this.request<boolean>('/articles/' + articleId + '/bookmark-status');
  getBookmarkInfo = (articleId: number) => this.request<{ bookmarked: boolean; folderId?: number }>('/articles/' + articleId + '/bookmark-info');
  getBookmarks = (page = 1, size = 20, folderId?: number) =>
    this.request<{ records: any[]; total: number; pages: number }>(
      '/users/me/bookmarks?page=' + page + '&size=' + size + (folderId ? '&folderId=' + folderId : ''));
  getBookmarkFolders = () => this.request<any[]>('/users/me/bookmark-folders');
  createBookmarkFolder = (name: string) => this.request<any>('/users/me/bookmark-folders', { method: 'POST', body: { name } });
  renameBookmarkFolder = (id: number, name: string) => this.request<void>(`/users/me/bookmark-folders/${id}`, { method: 'PATCH', body: { name } });
  deleteBookmarkFolder = (id: number) => this.request<void>(`/users/me/bookmark-folders/${id}`, { method: 'DELETE' });
  moveBookmark = (articleId: number, folderId: number) => this.request<void>(`/articles/${articleId}/bookmark-folder`, { method: 'PUT', body: { folderId } });
  recordArticleHistory = (articleId: number) => this.request<void>(`/articles/${articleId}/history`, { method: 'POST' });
  getBrowsingHistory = (page = 1, size = 20) =>
    this.request<{ records: any[]; total: number; pages: number }>(`/users/me/history?page=${page}&size=${size}`);
  clearBrowsingHistory = () => this.request<void>('/users/me/history', { method: 'DELETE' });
  getTrash = (page = 1, size = 20) =>
    this.request<{ records: any[]; total: number; pages: number }>(`/users/me/trash?page=${page}&size=${size}`);
  restoreArticle = (id: number) => this.request<void>(`/articles/${id}/restore`, { method: 'POST' });
  permanentlyDeleteArticle = (id: number) => this.request<void>(`/articles/${id}/permanent`, { method: 'DELETE' });
  getArticleTags = (articleId: number) => this.request<any[]>('/articles/' + articleId + '/tags');

  searchArticles = (page = 1, size = 20, keyword: string, type = 'title', tagIds: number[] = [], days?: number, from?: string, to?: string) => {
    let path = '/articles/search?page=' + page + '&size=' + size + '&keyword=' + encodeURIComponent(keyword) + '&type=' + type;
    if (days) path += '&days=' + days;
    if (from && to) path += '&from=' + encodeURIComponent(from) + '&to=' + encodeURIComponent(to);
    return this.request<{ records: any[]; total: number }>(this.appendTagIds(path, tagIds));
  };

  getComments = (articleId: number, page = 1, size = 20, versionId = 0) => this.request<any>('/articles/' + articleId + '/comments?page=' + page + '&size=' + size + '&versionId=' + versionId);
  createComment = (articleId: number, content: string, parentId?: number, versionId = 0) => this.request<any>('/articles/' + articleId + '/comments', { method: 'POST', body: { content, parentId, versionId } });
  updateComment = (id: number, content: string) => this.request<any>('/comments/' + id, { method: 'PATCH', body: { content } });
  withdrawComment = (id: number) => this.request<any>('/comments/' + id + '/withdraw', { method: 'POST' });
  recordVersionView = (articleId: number, versionId: number) => this.request<void>('/articles/' + articleId + '/versions/' + versionId + '/view', { method: 'POST' });
  updateHistoryShowcase = (articleId: number, data: { title: string; content: string; coverImage?: string }) => this.request<any>('/articles/' + articleId + '/history-showcase', { method: 'PUT', body: data });

  continueWriting = (context: string) => this.request<string>('/ai/continue-writing', { method: 'POST', body: { context } });
  predictNext = (text: string) => this.request<string>('/ai/predict-next', { method: 'POST', body: { text }, timeoutMs: 45_000 });
  rewriteStyle = (content: string, styleName: string, styleDescription: string) => this.request<string>('/ai/rewrite-style', { method: 'POST', body: { content, styleName, styleDescription } });
  analyzeStyle = (referenceText: string) => this.request<string>('/ai/analyze-style', { method: 'POST', body: { referenceText } });
  polishParagraph = (paragraph: string) => this.request<string>('/ai/polish', { method: 'POST', body: { paragraph } });
  correctGrammar = async (text: string) => {
    type GrammarResult = { errors: { original: string; corrected: string; reason: string }[] };
    const response = await this.request<GrammarResult | string>('/ai/correct-grammar', { method: 'POST', body: { text } });
    if (typeof response !== 'string') return response;
    const cleaned = response.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    const jsonStart = cleaned.indexOf('{');
    const jsonEnd = cleaned.lastIndexOf('}');
    if (jsonStart < 0 || jsonEnd < jsonStart) throw new Error('AI 纠错结果格式不正确，请重试');
    try {
      const parsed = JSON.parse(cleaned.slice(jsonStart, jsonEnd + 1)) as GrammarResult;
      return { errors: Array.isArray(parsed.errors) ? parsed.errors : [] };
    } catch {
      throw new Error('AI 纠错结果无法解析，请重试');
    }
  };

  getTags = () => this.request<any[]>('/tags');
  getTag = (id: number) => this.request<any>('/tags/' + id);
  createTag = (name: string) => this.request<any>('/tags', { method: 'POST', body: { name } });
  deleteTag = (id: number) => this.request<void>('/tags/' + id, { method: 'DELETE' });

  uploadFile = async (file: File, administrator = false, signal?: AbortSignal): Promise<string> => {
    const formData = new FormData();
    formData.append('file', file);
    const currentDeviceId = deviceId();
    const controller = new AbortController();
    const timeout = globalThis.setTimeout(() => controller.abort('timeout'), 20 * 60_000);
    const cancel = () => controller.abort('cancelled');
    signal?.addEventListener('abort', cancel, { once: true });
    let res: Response;
    try {
      res = await fetch(apiBase() + (administrator ? '/upload/admin' : '/upload'), {
        method: 'POST',
        body: formData,
        headers: currentDeviceId ? { 'X-Device-Id': currentDeviceId } : undefined,
        credentials: 'include',
        signal: controller.signal,
      });
    } catch {
      throw new Error(controller.signal.aborted ? '上传已取消或超时，请重试' : '上传连接中断，请检查网络后重试');
    } finally {
      globalThis.clearTimeout(timeout);
      signal?.removeEventListener('abort', cancel);
    }
    const responseText = await res.text();
    let json: any = {};
    try {
      json = responseText ? JSON.parse(responseText) : {};
    } catch {
      if (res.status === 413) throw new Error('文件超过服务器传输上限');
      throw new Error(`上传服务返回异常（HTTP ${res.status}）`);
    }
    if (!res.ok || json.code !== 200) throw new Error(json.message || '上传失败');
    return json.data;
  };

  getUserArticles = (userId: number, page = 1, size = 20, status?: 'published' | 'draft' | 'scheduled') =>
    this.request<{ records: any[]; total: number; pages: number }>(
      '/users/' + userId + '/articles?page=' + page + '&size=' + size + (status ? '&status=' + status : ''));
  getMyStats = () => this.request<{ publishedCount: number; draftCount: number; totalLikes: number; totalComments: number }>('/users/me/stats');
  getLikedArticles = (page = 1, size = 20) =>
    this.request<{ records: any[]; total: number; pages: number }>(`/users/me/liked-articles?page=${page}&size=${size}`);
  getMyComments = (page = 1, size = 20) =>
    this.request<{ records: any[]; total: number; pages: number }>(`/users/me/comments?page=${page}&size=${size}`);
  getReceivedComments = (page = 1, size = 20) =>
    this.request<{ records: any[]; total: number; pages: number }>(`/users/me/received-comments?page=${page}&size=${size}`);
  updateProfile = (data: { nickname?: string; avatar?: string }) => this.request<any>('/users/me/profile', { method: 'PUT', body: data });
  changePassword = (oldPassword: string, newPassword: string) => this.request<void>('/users/me/change-password', { method: 'POST', body: { oldPassword, newPassword } });
  deleteMyAccount = (password: string, confirmation: string) => this.request<void>('/users/me/account', { method: 'DELETE', body: { password, confirmation } });
  requestEmailChangeCode = (email: string) =>
    this.request<{ maskedEmail: string; expiresIn: number; resendAfter: number; developmentCode?: string }>(
      '/users/me/email/code', { method: 'POST', body: { email } });
  updateEmail = (email: string, emailCode: string, password: string) =>
    this.request<{ email: string; maskedEmail: string; reauthenticationRequired: boolean }>(
      '/users/me/email', { method: 'PUT', body: { email, emailCode, password } });
  getMyInfo = () => this.request<any>('/users/me/info');
  toggleBadge = (show: boolean) => this.request<void>('/users/me/toggle-badge', { method: 'POST', body: { show } });
  getNotifications = (page = 1, size = 20, type?: string, unreadOnly = false, keyword = '') => {
    let path = '/notifications?page=' + page + '&size=' + size + '&unreadOnly=' + unreadOnly;
    if (type) path += '&type=' + encodeURIComponent(type);
    if (keyword) path += '&keyword=' + encodeURIComponent(keyword);
    return this.request<{ records: any[]; total: number; pages: number }>(path);
  };
  getNotificationUnreadCount = () => this.request<number>('/notifications/unread-count');
  getNotificationUnreadCounts = () => this.request<Record<string, number>>('/notifications/unread-counts');
  markAllNotificationsRead = (type?: string) => this.request<void>('/notifications/read-all' + (type ? '?type=' + encodeURIComponent(type) : ''), { method: 'PATCH' });
  markNotificationsRead = (ids: number[]) =>
    this.request<void>('/notifications/batch/read', { method: 'PATCH', body: { ids } });
  deleteNotification = (id: number) => this.request<void>('/notifications/' + id, { method: 'DELETE' });
  deleteNotifications = (ids: number[]) =>
    this.request<number>('/notifications/batch', { method: 'DELETE', body: { ids } });
  clearNotifications = (readOnly = false, type?: string) => {
    let path = '/notifications?readOnly=' + readOnly;
    if (type) path += '&type=' + encodeURIComponent(type);
    return this.request<number>(path, { method: 'DELETE' });
  };
  getNotificationPreferences = () => this.request<Record<string, boolean>>('/notifications/preferences');
  updateNotificationPreferences = (preferences: Record<string, boolean>) =>
    this.request<void>('/notifications/preferences', { method: 'PUT', body: preferences });
  getUserProfile = (userId: number) => this.request<any>('/users/' + userId + '/profile');
  searchUsers = (keyword: string) => this.request<any[]>('/users/search?keyword=' + encodeURIComponent(keyword));
  getMutualFriends = (page = 1, size = 20, keyword = '') =>
    this.request<{ records:any[]; total:number; pages:number }>(`/users/me/mutuals?page=${page}&size=${size}&keyword=${encodeURIComponent(keyword)}`);

  followUser = (userId: number) => this.request<void>('/users/' + userId + '/follow', { method: 'POST' });
  unfollowUser = (userId: number) => this.request<void>('/users/' + userId + '/unfollow', { method: 'POST' });
  getFollowers = (userId: number, page = 1, size = 20) =>
    this.request<{ records: any[]; total: number; pages: number }>(`/users/${userId}/followers?page=${page}&size=${size}`);
  getFollowing = (userId: number, page = 1, size = 20) =>
    this.request<{ records: any[]; total: number; pages: number }>(`/users/${userId}/following?page=${page}&size=${size}`);
  getFollowStatus = (userId: number) => this.request<{ following: boolean }>('/users/me/follow-status/' + userId);
  getMessageRelationship = (userId: number) => this.request<{ following: boolean; followedBy: boolean; mutual: boolean }>('/messages/relationship/' + userId);
  getConversation = (userId: number, page = 1, size = 30) => this.request<{ records: any[]; total: number; pages: number }>('/messages/with/' + userId + '?page=' + page + '&size=' + size);
  getConversations = (page = 1, size = 20, keyword = '') =>
    this.request<{ records: any[]; total: number; pages: number }>(
      `/messages/conversations?page=${page}&size=${size}&keyword=${encodeURIComponent(keyword)}`);
  searchConversationMessages = (userId: number, keyword: string, page = 1, size = 20) =>
    this.request<{ records: any[]; total: number; pages: number }>(
      `/messages/with/${userId}/search?keyword=${encodeURIComponent(keyword)}&page=${page}&size=${size}`);
  getMessageUnreadCount = () => this.request<number>('/messages/unread-count');
  sendMessage = (userId: number, content: string) => this.request<any>('/messages/to/' + userId, { method: 'POST', body: { content } });
  updateConversationPreference = (userId: number, changes: { muted?: boolean; pinned?: boolean; hidden?: boolean; blocked?: boolean }) => this.request<any>('/messages/preferences/' + userId, { method: 'PATCH', body: changes });
  deleteConversation = (userId: number) => this.request<void>('/messages/with/' + userId, { method: 'DELETE' });
  getBlockedUsers = (page = 1, size = 20) => this.request<{ records: any[]; total: number; pages: number }>(`/messages/blocked?page=${page}&size=${size}`);
  getGroups = () => this.request<any[]>('/groups');
  createGroup = (name: string, inviteeIds: number[], coverImage?: string) => this.request<any>('/groups', { method: 'POST', body: { name, inviteeIds, coverImage } });
  getGroupInvitations = () => this.request<any[]>('/groups/invitations');
  getGroupInvitationCount = () => this.request<number>('/groups/invitations/count');
  respondGroupInvitation = (id: number, accept: boolean) => this.request<any>('/groups/invitations/' + id + '/respond', { method: 'POST', body: { accept } });
  inviteGroupMembers = (id: number, inviteeIds: number[]) => this.request<any>('/groups/' + id + '/invitations', { method: 'POST', body: { inviteeIds } });
  getGroup = (id: number) => this.request<any>('/groups/' + id);
  getGroupArticles = (id: number, page = 1, size = 20) =>
    this.request<{ records: any[]; total: number; pages: number }>(`/groups/${id}/articles?page=${page}&size=${size}`);
  renameGroup = (id: number, name: string) => this.request<any>('/groups/' + id + '/name', { method: 'PATCH', body: { name } });
  updateGroupCover = (id: number, coverImage: string) => this.request<any>('/groups/' + id + '/cover', { method: 'PUT', body: { coverImage } });
  setGroupMemberRole = (id: number, userId: number, admin: boolean) => this.request<void>('/groups/' + id + '/members/' + userId + '/role', { method: 'PATCH', body: { admin } });
  kickGroupMember = (id: number, userId: number) => this.request<void>('/groups/' + id + '/members/' + userId, { method: 'DELETE' });
  leaveGroup = (id: number) => this.request<void>('/groups/' + id + '/leave', { method: 'POST', body: {} });
  deleteGroup = (id: number) => this.request<void>('/groups/' + id, { method: 'DELETE' });
  setGroupRemark = (id: number, remark: string) => this.request<void>('/groups/' + id + '/remark', { method: 'PUT', body: { remark } });
  getUserRemark = (userId: number) => this.request<{ remark: string }>('/groups/remarks/users/' + userId);
  setUserRemark = (userId: number, remark: string) => this.request<void>('/groups/remarks/users/' + userId, { method: 'PUT', body: { remark } });
  getFollowingArticles = (page = 1, size = 20) =>
    this.request<{ records: any[]; total: number; pages: number }>(`/articles/following?page=${page}&size=${size}`);
  markArticleAsRead = (articleId: number) => this.request<void>('/articles/' + articleId + '/mark-read', { method: 'POST' });

  submitAccessRequest = (articleId: number, reason: string) => this.request<void>('/articles/' + articleId + '/request-access', { method: 'POST', body: { reason } });
  getMyAccessRequests = (page = 1, size = 20) =>
    this.request<{ records: any[]; total: number; pages: number }>(`/users/me/access-requests?page=${page}&size=${size}`);
  getReceivedAccessRequests = (status?: string, page = 1, size = 20) => {
    let path = `/users/me/received-access-requests?page=${page}&size=${size}`;
    if (status) path += '&status=' + encodeURIComponent(status);
    return this.request<{ records: any[]; total: number; pages: number }>(path);
  };
  approveAccessRequest = (id: number) => this.request<void>('/access-requests/' + id + '/approve', { method: 'PATCH' });
  rejectAccessRequest = (id: number) => this.request<void>('/access-requests/' + id + '/reject', { method: 'PATCH' });

  getStyleTemplates = () => this.request<any[]>('/style-templates');
  createStyleTemplate = (data: any) => this.request<any>('/style-templates', { method: 'POST', body: data });
  updateStyleTemplate = (id: number, data: any) => this.request<any>('/style-templates/' + id, { method: 'PUT', body: data });
  deleteStyleTemplate = (id: number) => this.request<void>('/style-templates/' + id, { method: 'DELETE' });
  submitReport = (targetType: 'article' | 'comment' | 'user', targetId: number, reason: string, details = '') =>
    this.request<any>('/reports', { method: 'POST', body: { targetType, targetId, reason, details } });
  getMyReports = (page = 1, size = 20) => this.request<any>('/users/me/reports?page=' + page + '&size=' + size);
  getAdminReports = (page = 1, size = 20, status?: string) => this.request<any>('/admin/reports?page=' + page + '&size=' + size + (status ? '&status=' + status : ''));
  resolveReport = (id: number, status: 'resolved' | 'rejected', resolution: string) =>
    this.request<void>('/admin/reports/' + id, { method: 'PATCH', body: { status, resolution } });

  getAdminStats = () => this.request<{ userCount: number; articleCount: number; publishedCount: number; commentCount: number }>('/admin/stats');
  getAdminUsers = (page = 1, size = 10, keyword = '', status = 'all') =>
    this.request<{ records: any[]; total: number; pages: number }>(
      `/admin/users?page=${page}&size=${size}&keyword=${encodeURIComponent(keyword)}&status=${encodeURIComponent(status)}`);
  banUser = (id: number, banned: boolean, durationMinutes?: number) => this.request<void>('/admin/users/' + id + '/ban', { method: 'POST', body: { banned, durationMinutes } });
  muteUser = (id: number, muted: boolean, durationMinutes?: number) => this.request<void>('/admin/users/' + id + '/mute', { method: 'POST', body: { muted, durationMinutes } });
  banUserAccess = (id: number, type: 'ip'|'device', durationMinutes?: number) => this.request<any>('/admin/users/' + id + '/access-ban', { method:'POST', body:{ type, durationMinutes } });
  getAccessBans = () => this.request<any[]>('/admin/access-bans');
  revokeAccessBan = (id: number) => this.request<void>('/admin/access-bans/' + id, { method:'DELETE' });
  deleteAdminUser = (id: number) => this.request<void>('/admin/users/' + id, { method: 'DELETE', body: { confirmation: 'DELETE' } });
  unpublishArticle = (id: number) => this.request<void>('/admin/articles/' + id + '/unpublish', { method: 'POST', body: {} });
  pinArticle = (id: number, config: { pinned: boolean; type?: 'permanent' | 'until' | 'once'; from?: string; until?: string }) => this.request<void>('/admin/articles/' + id + '/pin', { method: 'POST', body: config });
  notifyAll = (content: string) => this.request<void>('/admin/notify-all', { method: 'POST', body: { content } });
  getBroadcastPreview = () => this.request<{ recipientCount: number }>('/admin/broadcasts/preview');
  createBroadcast = (content: string) => this.request<any>('/admin/broadcasts', { method: 'POST', body: { content } });
  getBroadcasts = (page = 1, size = 10) => this.request<{ records: any[]; total: number; pages: number }>(`/admin/broadcasts?page=${page}&size=${size}`);
  getBroadcast = (id: number) => this.request<any>(`/admin/broadcasts/${id}`);
  cancelBroadcast = (id: number) => this.request<void>(`/admin/broadcasts/${id}/cancel`, { method: 'POST' });
  deleteUserArticles = (userId: number) => this.request<void>('/admin/users/' + userId + '/delete-articles', { method: 'POST', body: {} });
  getAdminFollows = (page = 1, size = 50, userId?: number, direction: 'all'|'followers'|'following' = 'all') =>
    this.request<{ records: any[]; total: number; pages: number }>(
      `/admin/follows?page=${page}&size=${size}&direction=${direction}` + (userId ? `&userId=${userId}` : ''));
  deleteAdminFollow = (id: number) => this.request<void>('/admin/follows/' + id, { method: 'DELETE' });
  getAdminGroups = (userId?: number, page = 1, size = 20) => {
    const params = new URLSearchParams({ page: String(page), size: String(size) });
    if (userId) params.set('userId', String(userId));
    return this.request<{ records: any[]; total: number; pages: number }>('/admin/groups?' + params.toString());
  };
  getAdminGroup = (id: number) => this.request<any>('/admin/groups/' + id);
  getAdminGroupArticles = (id: number, page = 1, size = 20) =>
    this.request<{ records: any[]; total: number; pages: number }>(`/admin/groups/${id}/articles?page=${page}&size=${size}`);
  deleteAdminGroup = (id: number) => this.request<void>('/admin/groups/' + id, { method: 'DELETE' });
  markNotificationAsRead = (id: number) => this.request<void>('/notifications/' + id + '/read', { method: 'PATCH' });
  deleteComment = (id: number) => this.request<void>('/comments/' + id, { method: 'DELETE' });
  getAuditEvents = (page = 1, size = 30) =>
    this.request<{ records: any[]; total: number; pages: number }>(`/admin/audit-events?page=${page}&size=${size}`);

}

export const api = new ApiClient();
