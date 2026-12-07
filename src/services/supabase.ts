import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || '';

let cachedClient: SupabaseClient | null = null;

/**
 * Indique si l'authentification Supabase Auth JWT est configurée côté frontend.
 * Seule la clé publique `VITE_SUPABASE_ANON_KEY` est autorisée dans le navigateur
 * (`SUPABASE_SERVICE_ROLE_KEY` doit rester strictement côté serveur).
 */
export function isSupabaseAuthConfigured(): boolean {
  return Boolean(supabaseUrl && supabaseAnonKey);
}

/**
 * Retourne le singleton Supabase Client configuré pour conserver la session
 * dans sessionStorage (et jamais en localStorage persistant) avec rafraîchissement automatique.
 */
export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseAuthConfigured()) return null;
  if (!cachedClient) {
    const storage = typeof window !== 'undefined' ? window.sessionStorage : undefined;
    cachedClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: Boolean(storage),
        storage,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return cachedClient;
}

export async function getSupabaseAccessToken(): Promise<string | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const { data } = await client.auth.getSession();
  return data.session?.access_token ?? null;
}

export async function signInWithSupabase(email: string, password: string): Promise<string> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase Auth non configuré');
  }
  const { data, error } = await client.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });
  if (error || !data.session?.access_token) {
    throw new Error(error?.message || 'Identifiants Supabase invalides');
  }
  return data.session.access_token;
}

export async function signOutSupabase(): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  try {
    await client.auth.signOut();
  } catch {
    // Ignore les erreurs réseau lors de la déconnexion
  }
}
