import { isSupabaseAuthConfigured, signOutSupabase } from '../services/supabase';
import { useAuthStore } from '../stores/authStore';

export async function lockAdminConsole(redirect = false): Promise<string> {
  if (typeof window === 'undefined') return '/';
  if (isSupabaseAuthConfigured()) {
    await signOutSupabase();
  }
  useAuthStore.getState().clearSession();
  if (redirect && window.location.pathname.startsWith('/admin')) {
    window.location.assign('/');
  }
  return 'Session révoquée et accès console administration verrouillé.';
}
