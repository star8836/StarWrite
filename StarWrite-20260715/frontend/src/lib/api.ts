const CONFIGURED_API_BASE = process.env.NEXT_PUBLIC_API_URL;

function apiBase(): string {
  if (CONFIGURED_API_BASE && CONFIGURED_API_BASE !== 'auto') return CONFIGURED_API_BASE;
  if (typeof window !== 'undefined') return `${window.location.protocol}//${window.location.hostname}:8080/api/v1`;
  return 'http://localhost:8080/api/v1';
}

export function mediaUrl(value?: string | null): string {
  if (!value) return '';
  if (/^(https?:)?\/\//i.test(value) || value.startsWith('data:') || value.startsWith('blob:')) return value;
  const origin = apiBase().replace(/\/api\/v1\/?$/, '');
  return `${origin}/${value.replace(/^\//, '')}`;
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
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

class ApiClient {
  private async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json', ...options.headers };
    const res = await fetch(apiBase() + path, {
      method: options.method || 'GET',
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
      credentials: 'include',
    });
    const json = await res.json();
    if (!res.ok || json.code !== 200) {
      throw new ApiError(Number(json.code || res.status), json.message || '请求失败', res.status);
    }
    return json.data;
  }

  login = (username: string, password: string) => this.request<{ user: any }>('/auth/login', { method: 'POST', body: { username, password } });
  getCaptcha = () => this.request<{ id: string; image: string; expiresIn: number }>('/auth/captcha');
  register = (username: string, password: string, nickname?: string, email?: string, avatar?: string, captchaId?: string, captchaAnswer?: string) => this.request<{ user: any }>('/auth/register', { method: 'POST', body: { username, password, nickname, email, avatar, captchaId, captchaAnswer } });
  logout = () => this.request<void>('/auth/logout', { method: 'POST' });
  getMe = () => this.request<any>('/auth/me');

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
  getArticle = (id: number) => this.request<any>('/articles/' + id);
  createArticle = (data: any) => this.request<any>('/articles', { method: 'POST', body: data });
  updateArticle = (id: number, data: any) => this.request<any>('/articles/' + id, { method: 'PUT', body: data });
  deleteArticle = (id: number) => this.request<void>('/articles/' + id, { method: 'DELETE' });
  toggleLike = (articleId: number) => this.request<boolean>('/articles/' + articleId + '/like', { method: 'POST' });
  getLikeStatus = (articleId: number) => this.request<boolean>('/articles/' + articleId + '/like-status');
  getArticleTags = (articleId: number) => this.request<any[]>('/articles/' + articleId + '/tags');

  searchArticles = (page = 1, size = 20, keyword: string, type = 'title', tagIds: number[] = [], days?: number, from?: string, to?: string) => {
    let path = '/articles/search?page=' + page + '&size=' + size + '&keyword=' + encodeURIComponent(keyword) + '&type=' + type;
    if (days) path += '&days=' + days;
    if (from && to) path += '&from=' + encodeURIComponent(from) + '&to=' + encodeURIComponent(to);
    return this.request<{ records: any[]; total: number }>(this.appendTagIds(path, tagIds));
  };

  getComments = (articleId: number, page = 1, size = 20) => this.request<any>('/articles/' + articleId + '/comments?page=' + page + '&size=' + size);
  createComment = (articleId: number, content: string, parentId?: number) => this.request<any>('/articles/' + articleId + '/comments', { method: 'POST', body: { content, parentId } });

  continueWriting = (context: string) => this.request<string>('/ai/continue-writing', { method: 'POST', body: { context } });
  predictNext = (text: string) => this.request<string>('/ai/predict-next', { method: 'POST', body: { text } });
  rewriteStyle = (content: string, styleName: string, styleDescription: string) => this.request<string>('/ai/rewrite-style', { method: 'POST', body: { content, styleName, styleDescription } });
  analyzeStyle = (referenceText: string) => this.request<string>('/ai/analyze-style', { method: 'POST', body: { referenceText } });
  polishParagraph = (paragraph: string) => this.request<string>('/ai/polish', { method: 'POST', body: { paragraph } });
  correctGrammar = (text: string) => this.request<{ errors: { original: string; corrected: string; reason: string }[] }>('/ai/correct-grammar', { method: 'POST', body: { text } });

  getTags = () => this.request<any[]>('/tags');
  getTag = (id: number) => this.request<any>('/tags/' + id);
  createTag = (name: string) => this.request<any>('/tags', { method: 'POST', body: { name } });
  deleteTag = (id: number) => this.request<void>('/tags/' + id, { method: 'DELETE' });

  uploadFile = async (file: File): Promise<string> => {
    const formData = new FormData();
    formData.append('file', file);
    const res = await fetch(apiBase() + '/upload', {
      method: 'POST',
      body: formData,
      credentials: 'include',
    });
    const json = await res.json();
    if (!res.ok || json.code !== 200) throw new Error(json.message || '上传失败');
    return json.data;
  };

  getUserArticles = (userId: number, page = 1, size = 20) => this.request<{ records: any[]; total: number }>('/users/' + userId + '/articles?page=' + page + '&size=' + size);
  getMyStats = () => this.request<{ publishedCount: number; draftCount: number; totalLikes: number; totalComments: number }>('/users/me/stats');
  getLikedArticles = () => this.request<any[]>('/users/me/liked-articles');
  getMyComments = () => this.request<any[]>('/users/me/comments');
  getReceivedComments = () => this.request<any[]>('/users/me/received-comments');
  updateProfile = (data: { nickname?: string; avatar?: string }) => this.request<any>('/users/me/profile', { method: 'PUT', body: data });
  changePassword = (oldPassword: string, newPassword: string) => this.request<void>('/users/me/change-password', { method: 'POST', body: { oldPassword, newPassword } });
  deleteMyAccount = (password: string, confirmation: string) => this.request<void>('/users/me/account', { method: 'DELETE', body: { password, confirmation } });
  setGesturePattern = (pattern: string) => this.request<void>('/users/me/set-gesture', { method: 'POST', body: { pattern } });
  resetPasswordByGesture = (username: string, gesturePattern: string) => this.request<string>('/users/reset-password-by-gesture', { method: 'POST', body: { username, gesturePattern } });
  setPasswordWithToken = (token: string, newPassword: string) => this.request<void>('/users/set-password-with-token', { method: 'POST', body: { token, newPassword } });
  getMyInfo = () => this.request<any>('/users/me/info');
  toggleBadge = (show: boolean) => this.request<void>('/users/me/toggle-badge', { method: 'POST', body: { show } });
  getNotifications = () => this.request<any[]>('/users/me/notifications');
  getUserProfile = (userId: number) => this.request<any>('/users/' + userId + '/profile');
  searchUsers = (keyword: string) => this.request<any[]>('/users/search?keyword=' + encodeURIComponent(keyword));

  followUser = (userId: number) => this.request<void>('/users/' + userId + '/follow', { method: 'POST' });
  unfollowUser = (userId: number) => this.request<void>('/users/' + userId + '/unfollow', { method: 'POST' });
  getFollowers = (userId: number) => this.request<any[]>('/users/' + userId + '/followers');
  getFollowing = (userId: number) => this.request<any[]>('/users/' + userId + '/following');
  getFollowStatus = (userId: number) => this.request<{ following: boolean }>('/users/me/follow-status/' + userId);
  getMessageRelationship = (userId: number) => this.request<{ following: boolean; followedBy: boolean; mutual: boolean }>('/messages/relationship/' + userId);
  getConversation = (userId: number) => this.request<any[]>('/messages/with/' + userId);
  getConversations = () => this.request<any[]>('/messages/conversations');
  sendMessage = (userId: number, content: string) => this.request<any>('/messages/to/' + userId, { method: 'POST', body: { content } });
  getFollowingArticles = () => this.request<any[]>('/articles/following');
  markArticleAsRead = (articleId: number) => this.request<void>('/articles/' + articleId + '/mark-read', { method: 'POST' });

  submitAccessRequest = (articleId: number, reason: string) => this.request<void>('/articles/' + articleId + '/request-access', { method: 'POST', body: { reason } });
  getMyAccessRequests = () => this.request<any[]>('/users/me/access-requests');
  getReceivedAccessRequests = (status?: string) => {
    let path = '/users/me/received-access-requests';
    if (status) path += '?status=' + encodeURIComponent(status);
    return this.request<any[]>(path);
  };
  approveAccessRequest = (id: number) => this.request<void>('/access-requests/' + id + '/approve', { method: 'PATCH' });
  rejectAccessRequest = (id: number) => this.request<void>('/access-requests/' + id + '/reject', { method: 'PATCH' });

  getStyleTemplates = () => this.request<any[]>('/style-templates');
  createStyleTemplate = (data: any) => this.request<any>('/style-templates', { method: 'POST', body: data });
  deleteStyleTemplate = (id: number) => this.request<void>('/style-templates/' + id, { method: 'DELETE' });

  getAdminStats = () => this.request<{ userCount: number; articleCount: number; publishedCount: number; commentCount: number }>('/admin/stats');
  getAdminUsers = () => this.request<any[]>('/admin/users');
  banUser = (id: number, banned: boolean) => this.request<void>('/admin/users/' + id + '/ban', { method: 'POST', body: { banned } });
  muteUser = (id: number, muted: boolean) => this.request<void>('/admin/users/' + id + '/mute', { method: 'POST', body: { muted } });
  unpublishArticle = (id: number) => this.request<void>('/admin/articles/' + id + '/unpublish', { method: 'POST', body: {} });
  notifyAll = (content: string) => this.request<void>('/admin/notify-all', { method: 'POST', body: { content } });
  deleteUserArticles = (userId: number) => this.request<void>('/admin/users/' + userId + '/delete-articles', { method: 'POST', body: {} });
  getAdminFollows = () => this.request<{ follows: any[]; total: number }>('/admin/follows');
  deleteAdminFollow = (id: number) => this.request<void>('/admin/follows/' + id, { method: 'DELETE' });
  markNotificationAsRead = (id: number) => this.request<void>('/notifications/' + id + '/read', { method: 'PATCH' });
  deleteComment = (id: number) => this.request<void>('/comments/' + id, { method: 'DELETE' });
}

export const api = new ApiClient();
