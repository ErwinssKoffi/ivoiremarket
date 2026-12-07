import { create } from 'zustand';
import type { AdminUser } from '../types';

// Session administrateur conservée en mémoire React (et cookie HttpOnly côté serveur, jamais en localStorage)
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
