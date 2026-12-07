import { useAuthStore } from '../stores/authStore';
import { getSupabaseAccessToken, isSupabaseAuthConfigured } from './supabase';

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code = 'API_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function resolveApiBase(): string {
  const raw = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() || '';
  return raw ? raw.replace(/\/+$/, '') : '';
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { auth?: boolean } = {}
): Promise<T> {
  const { auth = false, headers = {}, ...rest } = options;
  const reqHeaders = new Headers(headers);
  const isFormData = typeof FormData !== 'undefined' && rest.body instanceof FormData;
  if (!reqHeaders.has('Content-Type') && rest.body && !isFormData) {
    reqHeaders.set('Content-Type', 'application/json');
  }
  const isAdminPath = auth || path.startsWith('/admin');
  if (isAdminPath) {
    reqHeaders.set('X-Requested-With', 'XMLHttpRequest');
  }
  if (auth && !reqHeaders.has('Authorization')) {
    let token = useAuthStore.getState().token;
    if (!token && isSupabaseAuthConfigured()) {
      token = await getSupabaseAccessToken();
    }
    if (token) {
      reqHeaders.set('Authorization', `Bearer ${token}`);
    }
  }

  const base = resolveApiBase();
  const res = await fetch(`${base}/api/v1${path}`, {
    ...rest,
    credentials: isAdminPath ? (base ? 'include' : 'same-origin') : rest.credentials,
    headers: reqHeaders,
  });

  const json = await res.json().catch(() => ({
    success: false,
    message: 'Réponse serveur invalide',
    code: 'PARSE_ERROR',
  }));

  if (!res.ok || json.success === false) {
    if (res.status === 401 && auth) {
      useAuthStore.getState().clearSession();
    }
    throw new ApiError(json.message || 'Erreur réseau', res.status, json.code || 'API_ERROR');
  }

  return json.data as T;
}
