import { apiRequest } from '../services/api';
import { isSupabaseAuthConfigured, signOutSupabase } from '../services/supabase';
import { useAuthStore } from '../stores/authStore';

const CONSOLE_UNLOCK_KEY = 'im_admin_console_unlocked';
export const ADMIN_CONSOLE_EVENT = 'im-admin-console-change';

export function isAdminConsoleUnlocked(): boolean {
  if (typeof window === 'undefined') return false;
  if (useAuthStore.getState().token || useAuthStore.getState().user) return true;
  try {
    return window.sessionStorage.getItem(CONSOLE_UNLOCK_KEY) === '1';
  } catch {
    return false;
  }
}

export function unlockAdminConsole(redirect = true): string {
  if (typeof window === 'undefined') return '/admin';
  try {
    window.sessionStorage.setItem(CONSOLE_UNLOCK_KEY, '1');
  } catch {
    // Ignore storage restriction
  }
  window.dispatchEvent(new Event(ADMIN_CONSOLE_EVENT));
  if (redirect && !window.location.pathname.startsWith('/admin')) {
    window.location.assign('/admin');
  }
  return 'Accès console administration déverrouillé (/admin).';
}

export async function lockAdminConsole(redirect = false): Promise<string> {
  if (typeof window === 'undefined') return '/';
  if (isSupabaseAuthConfigured()) {
    await signOutSupabase();
  }
  try {
    await apiRequest('/admin/logout', { method: 'POST', auth: true });
  } catch {
    // Ignore si déjà déconnecté, expiré ou backend Go stateless JWT
  }
  try {
    window.sessionStorage.removeItem(CONSOLE_UNLOCK_KEY);
  } catch {
    // Ignore storage restriction
  }
  useAuthStore.getState().clearSession();
  window.dispatchEvent(new Event(ADMIN_CONSOLE_EVENT));
  if (redirect && window.location.pathname.startsWith('/admin')) {
    window.location.assign('/');
  }
  return 'Session révoquée et accès console administration verrouillé.';
}

declare global {
  interface Window {
    openAdmin?: () => string;
    admin?: () => string;
    lockAdmin?: () => Promise<string>;
  }
}

export function registerAdminConsoleCommands(): void {
  if (typeof window === 'undefined') return;
  window.openAdmin = () => unlockAdminConsole(true);
  window.admin = () => unlockAdminConsole(true);
  window.lockAdmin = () => lockAdminConsole(true);
}
