import { create } from 'zustand';
import { api } from '@/lib/api';
import { markAccountSignedOut } from '@/lib/offline-drafts';

interface AuthState {
  user: any | null;
  isLoggedIn: boolean;
  initialized: boolean;
  offlineSession: boolean;
  login: (username: string, password: string, emailCode?: string) => Promise<any>;
  register: (username: string, password: string, nickname: string | undefined, email: string, emailCode: string, avatar?: string) => Promise<void>;
  logout: () => Promise<void>;
  init: () => Promise<void>;
}

const OFFLINE_USER_KEY = 'starwrite:offline-user';

function safeUserSnapshot(user: any | null) {
  if (!user || typeof user !== 'object') return null;
  const { id, username, nickname, avatar, role, email, showBadge } = user;
  return { id, username, nickname, avatar, role, email, showBadge };
}

function rememberUser(user: any | null) {
  if (typeof window === 'undefined') return;
  try {
    if (user) window.localStorage.setItem(OFFLINE_USER_KEY, JSON.stringify(safeUserSnapshot(user)));
    else window.localStorage.removeItem(OFFLINE_USER_KEY);
  } catch { /* private mode or storage quota */ }
}

function readRememberedUser() {
  if (typeof window === 'undefined') return null;
  try { return JSON.parse(window.localStorage.getItem(OFFLINE_USER_KEY) || 'null'); }
  catch { return null; }
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  isLoggedIn: false,
  initialized: false,
  offlineSession: false,

  login: async (username, password, emailCode) => {
    const data = await api.login(username, password, emailCode);
    if (data.user) {
      rememberUser(data.user);
      set({ user: data.user, isLoggedIn: true, offlineSession: false });
    }
    return data;
  },

  register: async (username, password, nickname, email, emailCode, avatar) => {
    const data = await api.register(username, password, nickname, email, emailCode, avatar);
    rememberUser(data.user);
    set({ user: data.user, isLoggedIn: true, offlineSession: false });
  },

  logout: async () => {
    const accountId = get().user?.id;
    if (accountId != null) {
      try { await markAccountSignedOut(String(accountId)); } catch { /* IndexedDB can be unavailable */ }
    }
    try { await api.logout(); } catch {}
    rememberUser(null);
    set({ user: null, isLoggedIn: false, initialized: true, offlineSession: false });
  },

  init: async () => {
    try {
      const user = await api.getSession();
      rememberUser(user);
      set({ user, isLoggedIn: Boolean(user), initialized: true, offlineSession: false });
    } catch {
      const offlineUser = typeof navigator !== 'undefined' && !navigator.onLine ? readRememberedUser() : null;
      set({ user: offlineUser, isLoggedIn: Boolean(offlineUser), initialized: true, offlineSession: Boolean(offlineUser) });
    }
  },
}));
