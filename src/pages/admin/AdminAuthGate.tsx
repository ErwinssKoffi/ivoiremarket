import { useEffect, useState, type ReactNode } from 'react';
import { Lock } from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest } from '../../services/api';
import {
  getSupabaseClient,
  isSupabaseAuthConfigured,
  signInWithSupabase,
  signOutSupabase,
} from '../../services/supabase';
import { useAuthStore } from '../../stores/authStore';
import type { AdminUser } from '../../types';
import { Button, Input, LoadingSkeleton } from '../../components/ui';

type RawAdminUser = Partial<AdminUser> & {
  ID?: string;
  Email?: string;
  FullName?: string;
  full_name?: string;
  Roles?: string[];
};

function normalizeAdminUser(raw: RawAdminUser): AdminUser {
  return {
    id: String(raw.id ?? raw.ID ?? ''),
    email: String(raw.email ?? raw.Email ?? ''),
    fullName: String(raw.fullName ?? raw.full_name ?? raw.FullName ?? raw.email ?? ''),
    roles: Array.isArray(raw.roles) ? raw.roles : Array.isArray(raw.Roles) ? raw.Roles : [],
  };
}

export function AdminAuthGate({ children }: { children: ReactNode }) {
  const { user, setSession, clearSession } = useAuthStore();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sessionChecked, setSessionChecked] = useState(Boolean(user));
  const useSupabase = isSupabaseAuthConfigured();

  useEffect(() => {
    let active = true;

    if (!useSupabase) {
      clearSession();
      setSessionChecked(true);
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      clearSession();
      setSessionChecked(true);
      return;
    }

    const hydrateFromToken = async (accessToken: string | null) => {
      if (!accessToken) {
        if (active) {
          clearSession();
          setSessionChecked(true);
        }
        return;
      }
      try {
        const me = await apiRequest<RawAdminUser>('/admin/me', {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (active && me) {
          setSession(accessToken, normalizeAdminUser(me));
        }
      } catch {
        await signOutSupabase();
        if (active) clearSession();
      } finally {
        if (active) setSessionChecked(true);
      }
    };

    if (!user) {
      supabase.auth
        .getSession()
        .then(({ data }) => hydrateFromToken(data.session?.access_token ?? null))
        .catch(() => {
          if (active) setSessionChecked(true);
        });
    } else {
      setSessionChecked(true);
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === 'SIGNED_OUT' || !session?.access_token) {
        clearSession();
      } else if (event === 'TOKEN_REFRESHED') {
        const current = useAuthStore.getState().user;
        if (current) {
          setSession(session.access_token, current);
        }
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [useSupabase, user, setSession, clearSession]);

  if (!useSupabase) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-8 space-y-3">
          <h1 className="text-lg font-bold text-[#0F172A]">Configuration administrateur requise</h1>
          <p className="text-sm text-slate-600">
            Configurez VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY pour activer la connexion administrateur.
          </p>
        </div>
      </div>
    );
  }

  if (user) return <>{children}</>;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const accessToken = await signInWithSupabase(email, password);
      try {
        const me = await apiRequest<RawAdminUser>('/admin/me', {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        setSession(accessToken, normalizeAdminUser(me));
        toast.success('Connexion administrateur réussie (Supabase Auth)');
      } catch (profileErr) {
        await signOutSupabase();
        throw profileErr;
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Identifiants invalides');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-8 space-y-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#0F172A] text-white flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-[#0F172A]">
              Administration IvoireMarché
            </h1>
            <p className="text-xs text-slate-500">
              Accès protégé · Supabase Auth JWT & vérification RBAC par l’API Go.
            </p>
          </div>
        </div>

        {!sessionChecked ? (
          <LoadingSkeleton rows={3} />
        ) : (
          <form onSubmit={handleLogin} className="space-y-4">
            <Input
              label="Email administrateur"
              id="login_email"
              type="email"
              autoComplete="username"
              placeholder="admin@ivoiremarche.ci"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <Input
              label="Mot de passe"
              id="login_password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <Button type="submit" variant="primary" size="lg" disabled={submitting} className="w-full">
              {submitting ? 'Vérification...' : 'Se connecter'}
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
