import { useEffect, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Lock, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest } from '../../services/api';
import { useAuthStore } from '../../stores/authStore';
import type { AdminUser } from '../../types';
import { Button, Input, LoadingSkeleton } from '../../components/ui';

interface BootstrapStatus {
  needs_bootstrap: boolean;
  env_passcode_configured: boolean;
}

export function AdminAuthGate({ children }: { children: ReactNode }) {
  const { user, setSession } = useAuthStore();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sessionChecked, setSessionChecked] = useState(Boolean(user));

  // Vérifie s'il existe déjà une session cookie HttpOnly valide côté serveur
  useEffect(() => {
    if (user) {
      setSessionChecked(true);
      return;
    }
    let active = true;
    apiRequest<AdminUser>('/admin/me')
      .then((me) => {
        if (active && me) {
          setSession(null, me);
        }
      })
      .catch(() => {
        // Aucune session active : afficher l'écran de connexion
      })
      .finally(() => {
        if (active) setSessionChecked(true);
      });
    return () => {
      active = false;
    };
  }, [user, setSession]);

  const statusQuery = useQuery({
    queryKey: ['admin-bootstrap-status'],
    queryFn: () => apiRequest<BootstrapStatus>('/admin/bootstrap-status'),
    enabled: sessionChecked && !user,
  });

  if (user) {
    return <>{children}</>;
  }

  const needsBootstrap = statusQuery.data?.needs_bootstrap ?? false;

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiRequest<{ token: string; user: AdminUser }>('/admin/bootstrap', {
        method: 'POST',
        body: JSON.stringify({ full_name: fullName, email, password }),
      });
      setSession(res.token, res.user);
      toast.success('Compte propriétaire initial créé et activé');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Échec de création du compte');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiRequest<{ token: string; user: AdminUser }>('/admin/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setSession(res.token, res.user);
      toast.success('Connexion administrateur réussie');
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
          <div className="w-10 h-10 rounded-lg bg-[#0F172A] text-white flex items-center justify-center">
            {needsBootstrap ? <ShieldCheck className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
          </div>
          <div>
            <h1 className="text-lg font-bold text-[#0F172A]">
              {needsBootstrap ? 'Initialisation Propriétaire' : 'Administration IvoireMarché'}
            </h1>
            <p className="text-xs text-slate-500">
              {needsBootstrap
                ? 'Créez le premier compte propriétaire sécurisé (verrouillé après création).'
                : 'Accès protégé · Session sécurisée HttpOnly & verrouillage automatique.'}
            </p>
          </div>
        </div>

        {!sessionChecked || statusQuery.isLoading ? (
          <LoadingSkeleton rows={3} />
        ) : needsBootstrap ? (
          <form onSubmit={handleBootstrap} className="space-y-4">
            <Input
              label="Nom complet du propriétaire"
              id="boot_name"
              placeholder="Ex: Kouadio Marc"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
            <Input
              label="Email professionnel"
              id="boot_email"
              type="email"
              autoComplete="username"
              placeholder="proprietaire@ivoiremarche.ci"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <Input
              label="Mot de passe fort (12 car. min., maj., min., chiffre)"
              id="boot_password"
              type="password"
              autoComplete="new-password"
              minLength={12}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <Button type="submit" variant="primary" size="lg" disabled={submitting} className="w-full">
              {submitting ? 'Initialisation...' : 'Créer le compte propriétaire'}
            </Button>
          </form>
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
