import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Banknote,
  Eye,
  EyeOff,
  Lock,
  MapPin,
  PackageCheck,
  ShieldCheck,
  ShoppingBag,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest } from '../../services/api';
import { sanitizeRedirectPath, useCustomerAuthStore } from '../../stores/customerAuthStore';
import { useCartStore } from '../../stores/cartStore';
import type { CustomerAuthResponse } from '../../types';
import { Button, Input } from '../../components/ui';
import { EASE_EDITORIAL } from '../../components/motion/MotionPrimitives';

const loginSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(3, 'Veuillez saisir votre adresse e-mail ou votre numéro de téléphone'),
  password: z.string().min(1, 'Veuillez saisir votre mot de passe'),
});

type LoginFormValues = z.infer<typeof loginSchema>;

export function CustomerLoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirectTo = sanitizeRedirectPath(searchParams.get('redirect'), '/mon-compte');
  const isFromCheckout = redirectTo.startsWith('/commande');

  const { customer, setSession } = useCustomerAuthStore();
  const { items, setSelectedZoneId, selectedZoneId } = useCartStore();
  const cartCount = items.reduce((sum, item) => sum + item.quantity, 0);

  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    document.title = 'Connexion client — IvoireMarché';
  }, []);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { identifier: '', password: '' },
  });

  if (customer) {
    return <Navigate to={redirectTo} replace />;
  }

  const onSubmit = async (values: LoginFormValues) => {
    setSubmitting(true);
    setServerError(null);
    try {
      const result = await apiRequest<CustomerAuthResponse>('/auth/login', {
        method: 'POST',
        body: JSON.stringify(values),
      });
      setSession(result.token, result.customer);
      if (!selectedZoneId && result.customer.default_zone_id) {
        setSelectedZoneId(result.customer.default_zone_id);
      }
      toast.success(`Ravi de vous revoir, ${result.customer.first_name} !`);
      navigate(redirectTo, { replace: true });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Identifiant ou mot de passe incorrect.';
      setServerError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const registerHref =
    searchParams.get('redirect')
      ? `/inscription?redirect=${encodeURIComponent(redirectTo)}`
      : '/inscription';

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
      {isFromCheckout && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: EASE_EDITORIAL }}
          className="mb-6 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3 text-sm text-[#0F172A]">
            <div className="w-8 h-8 rounded-lg bg-amber-600 text-white flex items-center justify-center shrink-0">
              <ShoppingBag className="w-4 h-4" />
            </div>
            <div>
              <p className="font-semibold">Connectez-vous pour valider votre commande</p>
              <p className="text-xs text-slate-600">
                {cartCount > 0
                  ? `${cartCount} article${cartCount > 1 ? 's sont conservés' : ' est conservé'} dans votre panier. Vous reviendrez automatiquement au récapitulatif.`
                  : 'Vous serez redirigé automatiquement vers la finalisation de votre commande.'}
              </p>
            </div>
          </div>
          <Link
            to="/panier"
            className="text-xs font-semibold text-amber-800 hover:text-amber-950 underline underline-offset-2"
          >
            Voir mon panier
          </Link>
        </motion.div>
      )}

      <motion.div
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.44, ease: EASE_EDITORIAL }}
        className="grid grid-cols-1 lg:grid-cols-12 bg-white border border-slate-200 rounded-2xl overflow-hidden elevation-card"
      >
        {/* Panneau éditorial de réassurance */}
        <aside className="lg:col-span-5 bg-[#0F172A] text-white p-7 sm:p-9 flex flex-col justify-between gap-8">
          <div className="space-y-4">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-400">
              <ShieldCheck className="w-3.5 h-3.5" />
              Espace client sécurisé
            </span>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight leading-tight">
              Accédez à votre compte IvoireMarché
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Validez vos commandes en toute sécurité, suivez vos livraisons à Abidjan et dans toute la Côte d’Ivoire, et retrouvez vos adresses enregistrées.
            </p>
          </div>

          <ul className="space-y-4 text-sm">
            <li className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-white/10 text-amber-400 flex items-center justify-center shrink-0">
                <Banknote className="w-4 h-4" />
              </div>
              <div>
                <p className="font-semibold text-white">Paiement à la livraison</p>
                <p className="text-xs text-slate-300 mt-0.5">
                  Vérifiez votre colis devant le livreur avant de régler en espèces (FCFA).
                </p>
              </div>
            </li>
            <li className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-white/10 text-amber-400 flex items-center justify-center shrink-0">
                <PackageCheck className="w-4 h-4" />
              </div>
              <div>
                <p className="font-semibold text-white">Suivi de toutes vos commandes</p>
                <p className="text-xs text-slate-300 mt-0.5">
                  Consultez chaque étape : confirmation, préparation, coursier et remise.
                </p>
              </div>
            </li>
            <li className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-white/10 text-amber-400 flex items-center justify-center shrink-0">
                <MapPin className="w-4 h-4" />
              </div>
              <div>
                <p className="font-semibold text-white">Coordonnées pré-remplies</p>
                <p className="text-xs text-slate-300 mt-0.5">
                  Commune, quartier et point de repère mémorisés pour commander plus vite.
                </p>
              </div>
            </li>
          </ul>

          <p className="text-[11px] text-slate-400 border-t border-white/10 pt-4">
            Besoin d’aide ? Service client Abidjan : +225 07 00 00 00 00 (lun–sam, 8h30–19h).
          </p>
        </aside>

        {/* Formulaire de connexion */}
        <div className="lg:col-span-7 p-7 sm:p-10 flex flex-col justify-center">
          <div className="max-w-md w-full mx-auto space-y-6">
            <div>
              <h2 className="text-xl font-bold text-[#0F172A]">Se connecter</h2>
              <p className="text-sm text-slate-600 mt-1">
                Utilisez votre adresse e-mail ou votre numéro de téléphone ivoirien.
              </p>
            </div>

            {serverError && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
              >
                {serverError}
              </div>
            )}

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
              <Input
                label="E-mail ou téléphone (CI) *"
                id="login-identifier"
                type="text"
                autoComplete="username"
                placeholder="Ex: aya@exemple.ci ou 07 01 02 03 04"
                {...register('identifier')}
                error={errors.identifier?.message}
              />

              <div className="space-y-1.5">
                <label htmlFor="login-password" className="block text-sm font-medium text-slate-700">
                  Mot de passe *
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Votre mot de passe"
                    {...register('password')}
                    className={`w-full rounded-lg border bg-white px-3.5 py-2.5 pr-11 text-sm text-[#1E293B] placeholder:text-slate-400 focus:border-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#0F172A]/10 ${
                      errors.password ? 'border-red-400' : 'border-slate-200'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {errors.password && <p className="text-xs text-red-600">{errors.password.message}</p>}
              </div>

              <Button
                type="submit"
                variant="accent"
                size="lg"
                disabled={submitting}
                className="w-full mt-2 shadow-sm hover:shadow-md hover:shadow-amber-600/20"
              >
                <Lock className="w-4 h-4" />
                <span>
                  {submitting
                    ? 'Connexion en cours...'
                    : isFromCheckout
                      ? 'Se connecter et finaliser la commande'
                      : 'Se connecter'}
                </span>
              </Button>
            </form>

            <div className="pt-5 border-t border-slate-200 space-y-3 text-center">
              <p className="text-sm text-slate-600">Nouveau sur IvoireMarché ?</p>
              <Link to={registerHref} className="block">
                <Button type="button" variant="secondary" className="w-full">
                  <span>Créer un compte client</span>
                  <ArrowRight className="w-4 h-4" />
                </Button>
              </Link>
              <p className="text-xs text-slate-500 pt-1">
                <Link to="/boutique" className="hover:text-[#0F172A] underline underline-offset-2">
                  Continuer à parcourir la boutique
                </Link>
              </p>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
