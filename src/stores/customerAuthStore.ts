import { create } from 'zustand';
import type { CustomerAccount } from '../types';

/**
 * Session client conservée en mémoire React + cookie HttpOnly `im_customer_session` côté serveur
 * (jamais de jeton brut stocké dans localStorage). Strictement isolée de la session admin.
 */
interface CustomerAuthState {
  token: string | null;
  customer: CustomerAccount | null;
  hydrated: boolean;
  setSession: (token: string | null, customer: CustomerAccount) => void;
  updateCustomer: (customer: CustomerAccount) => void;
  clearSession: () => void;
  setHydrated: (hydrated: boolean) => void;
}

export const useCustomerAuthStore = create<CustomerAuthState>((set) => ({
  token: null,
  customer: null,
  hydrated: false,
  setSession: (token, customer) => set({ token, customer, hydrated: true }),
  updateCustomer: (customer) => set((state) => ({ ...state, customer })),
  clearSession: () => set({ token: null, customer: null, hydrated: true }),
  setHydrated: (hydrated) => set({ hydrated }),
}));

/**
 * Empêche toute redirection ouverte : n'accepte qu'un chemin interne commençant par `/`.
 */
export function sanitizeRedirectPath(raw: string | null | undefined, fallback = '/mon-compte'): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return fallback;
  }
  if (trimmed.startsWith('/admin')) {
    return fallback;
  }
  return trimmed;
}
