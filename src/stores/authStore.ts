import { create } from 'zustand';
import type { AdminUser } from '../types';

// Le jeton Supabase reste en mémoire ici; le client Supabase conserve sa session dans sessionStorage.
interface AuthState {
  token: string | null;
  user: AdminUser | null;
  setSession: (token: string | null, user: AdminUser) => void;
  clearSession: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  token: null,
  user: null,
  setSession: (token, user) => set({ token, user }),
  clearSession: () => set({ token: null, user: null }),
}));
