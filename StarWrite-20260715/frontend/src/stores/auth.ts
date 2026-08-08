import { create } from 'zustand';
import { api } from '@/lib/api';

interface AuthState {
  user: any | null;
  isLoggedIn: boolean;
  initialized: boolean;
  login: (username: string, password: string) => Promise<void>;
  register: (username: string, password: string, nickname?: string, email?: string, avatar?: string, captchaId?: string, captchaAnswer?: string) => Promise<void>;
  logout: () => Promise<void>;
  init: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  isLoggedIn: false,
  initialized: false,

  login: async (username, password) => {
    const data = await api.login(username, password);
    set({ user: data.user, isLoggedIn: true });
  },

  register: async (username, password, nickname, email, avatar, captchaId, captchaAnswer) => {
    const data = await api.register(username, password, nickname, email, avatar, captchaId, captchaAnswer);
    set({ user: data.user, isLoggedIn: true });
  },

  logout: async () => {
    try { await api.logout(); } catch {}
    set({ user: null, isLoggedIn: false, initialized: true });
  },

  init: async () => {
    try {
      const user = await api.getMe();
      set({ user, isLoggedIn: true, initialized: true });
    } catch {
      set({ user: null, isLoggedIn: false, initialized: true });
    }
  },
}));
