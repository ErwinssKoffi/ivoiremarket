import { useAuthStore } from '../stores/authStore';

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code = 'API_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { auth?: boolean } = {}
): Promise<T> {
  const { auth = false, headers = {}, ...rest } = options;
  const reqHeaders = new Headers(headers);
  if (!reqHeaders.has('Content-Type') && rest.body) {
    reqHeaders.set('Content-Type', 'application/json');
  }
  const isAdminPath = auth || path.startsWith('/admin');
  if (isAdminPath) {
    reqHeaders.set('X-Requested-With', 'XMLHttpRequest');
  }
  if (auth) {
    const token = useAuthStore.getState().token;
    if (token) {
      reqHeaders.set('Authorization', `Bearer ${token}`);
    }
  }

  const res = await fetch(`/api/v1${path}`, {
    ...rest,
    credentials: isAdminPath ? 'same-origin' : rest.credentials,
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
