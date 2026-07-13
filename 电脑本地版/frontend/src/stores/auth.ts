import { create } from 'zustand';
import { api } from '@/lib/api';

interface AuthState {
  user: any | null;
  token: string | null;
  isLoggedIn: boolean;
  initialized: boolean;
  login: (username: string, password: string) => Promise<void>;
  register: (username: string, password: string, nickname?: string, email?: string) => Promise<void>;
  logout: () => void;
  init: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  token: null,
  isLoggedIn: false,
  initialized: false,

  login: async (username, password) => {
    const data = await api.login(username, password);
    localStorage.setItem('token', data.token);
    set({ user: data.user, token: data.token, isLoggedIn: true });
  },

  register: async (username, password, nickname, email) => {
    const data = await api.register(username, password, nickname, email);
    localStorage.setItem('token', data.token);
    set({ user: data.user, token: data.token, isLoggedIn: true });
  },

  logout: () => {
    localStorage.removeItem('token');
    set({ user: null, token: null, isLoggedIn: false });
  },

  init: async () => {
    const token = localStorage.getItem('token');
    if (!token) {
      set({ initialized: true });
      return;
    }
    try {
      const user = await api.getMe();
      set({ user, token, isLoggedIn: true, initialized: true });
    } catch {
      localStorage.removeItem('token');
      set({ initialized: true });
    }
  },
}));
