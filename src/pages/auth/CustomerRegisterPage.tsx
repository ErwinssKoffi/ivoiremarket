import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  ShieldCheck,
  ShoppingBag,
  UserPlus,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest } from '../../services/api';
import { sanitizeRedirectPath, useCustomerAuthStore } from '../../stores/customerAuthStore';
import { useCartStore } from '../../stores/cartStore';
import type { CustomerAuthResponse, DeliveryZone } from '../../types';
import { formatXOF } from '../../utils/format';
import { isValidCIPhone } from '../../utils/phone';
import { Button, Input, Select } from '../../components/ui';
import { EASE_EDITORIAL } from '../../components/motion/MotionPrimitives';

const registerSchema = z
  .object({
    first_name: z.string().trim().min(2, 'Veuillez saisir votre prénom (2 caractères min.)'),
    last_name: z.string().trim().min(2, 'Veuillez saisir votre nom (2 caractères min.)'),
    email: z.string().trim().email('Adresse e-mail invalide'),
    phone: z
      .string()
      .trim()
      .refine(
        isValidCIPhone,
        'Numéro ivoirien invalide : 10 chiffres (01, 05, 07, 21, 25, 27) ou +225 requis'
      ),
    default_zone_id: z.string().optional(),
    password: z
      .string()
      .min(8, 'Au moins 8 caractères requis')
      .refine(
        (v) => /[A-Za-zÀ-ÖØ-öø-ÿ]/.test(v) && /\d/.test(v),
        'Doit contenir au moins une lettre et un chiffre'
      ),
    confirm_password: z.string().min(1, 'Veuillez confirmer votre mot de passe'),
  })
  .refine((data) => data.password === data.confirm_password, {
    message: 'Les deux mots de passe ne correspondent pas',
    path: ['confirm_password'],
  });

type RegisterFormValues = z.infer<typeof registerSchema>;

export function CustomerRegisterPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirectTo = sanitizeRedirectPath(searchParams.get('redirect'), '/mon-compte');
  const isFromCheckout = redirectTo.startsWith('/commande');

  const { customer, setSession } = useCustomerAuthStore();
  const { items, selectedZoneId, setSelectedZoneId } = useCartStore();
  const cartCount = items.reduce((sum, item) => sum + item.quantity, 0);

  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    document.title = 'Créer un compte client — IvoireMarché';
  }, []);

  const zonesQuery = useQuery({
    queryKey: ['public-delivery-zones'],
    queryFn: () => apiRequest<DeliveryZone[]>('/delivery/zones'),
  });

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      first_name: '',
      last_name: '',
      email: '',
      phone: '',
      default_zone_id: selectedZoneId || '',
      password: '',
      confirm_password: '',
    },
  });

  if (customer) {
    return <Navigate to={redirectTo} replace />;
  }

  const passwordVal = watch('password') || '';
  const hasMinLen = passwordVal.length >= 8;
  const hasLetter = /[A-Za-zÀ-ÖØ-öø-ÿ]/.test(passwordVal);
  const hasDigit = /\d/.test(passwordVal);

  const onSubmit = async (values: RegisterFormValues) => {
    setSubmitting(true);
    setServerError(null);
    try {
      const result = await apiRequest<CustomerAuthResponse>('/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          first_name: values.first_name,
          last_name: values.last_name,
          email: values.email,
          phone: values.phone,
          password: values.password,
          default_zone_id: values.default_zone_id || null,
        }),
      });
      setSession(result.token, result.customer);
      if (result.customer.default_zone_id) {
        setSelectedZoneId(result.customer.default_zone_id);
      }
      toast.success(`Bienvenue sur IvoireMarché, ${result.customer.first_name} !`);
      navigate(redirectTo, { replace: true });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Impossible de créer le compte client.';
      setServerError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const loginHref =
    searchParams.get('redirect')
      ? `/connexion?redirect=${encodeURIComponent(redirectTo)}`
      : '/connexion';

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
              <p className="font-semibold">Créez votre compte en 30 secondes pour commander</p>
              <p className="text-xs text-slate-600">
                {cartCount > 0
                  ? `${cartCount} article${cartCount > 1 ? 's restent' : ' reste'} dans votre panier. Vos informations seront pré-remplies automatiquement.`
                  : 'Vos coordonnées seront immédiatement pré-remplies sur la page de commande.'}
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
        {/* Panneau gauche */}
        <aside className="lg:col-span-4 bg-[#0F172A] text-white p-7 sm:p-9 flex flex-col justify-between gap-8">
          <div className="space-y-4">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-400">
              <ShieldCheck className="w-3.5 h-3.5" />
              Inscription gratuite
            </span>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight leading-tight">
              Rejoignez IvoireMarché
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Un seul compte pour confirmer vos commandes, retrouver vos reçus et suivre chaque livraison en Côte d’Ivoire.
            </p>
          </div>

          <div className="space-y-3 text-xs text-slate-200">
            {[
              'Aucune carte bancaire demandée',
              'Paiement 100 % en espèces à la livraison',
              'Vérification du colis devant le livreur',
              'Vos données restent strictement confidentielles',
            ].map((point) => (
              <div key={point} className="flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{point}</span>
              </div>
            ))}
          </div>

          <div className="pt-4 border-t border-white/10">
            <p className="text-xs text-slate-300 mb-2">Vous avez déjà un compte ?</p>
            <Link
              to={loginHref}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-400 hover:text-amber-300 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Me connecter à mon compte</span>
            </Link>
          </div>
        </aside>

        {/* Formulaire d'inscription */}
        <div className="lg:col-span-8 p-7 sm:p-10">
          <div className="max-w-lg mx-auto space-y-6">
            <div>
              <h2 className="text-xl font-bold text-[#0F172A]">Créer mon compte client</h2>
              <p className="text-sm text-slate-600 mt-1">
                Renseignez vos coordonnées exactes pour faciliter l’appel de confirmation du livreur.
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
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label="Prénom *"
                  id="reg-first-name"
                  autoComplete="given-name"
                  placeholder="Ex: Aya"
                  {...register('first_name')}
                  error={errors.first_name?.message}
                />
                <Input
                  label="Nom *"
                  id="reg-last-name"
                  autoComplete="family-name"
                  placeholder="Ex: Kouakou"
                  {...register('last_name')}
                  error={errors.last_name?.message}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label="Adresse e-mail *"
                  id="reg-email"
                  type="email"
                  autoComplete="email"
                  placeholder="Ex: aya@exemple.ci"
                  {...register('email')}
                  error={errors.email?.message}
                />
                <Input
                  label="Téléphone CI (WhatsApp / appel) *"
                  id="reg-phone"
                  type="tel"
                  autoComplete="tel"
                  placeholder="Ex: 07 01 02 03 04"
                  {...register('phone')}
                  error={errors.phone?.message}
                />
              </div>

              <Select
                label="Zone de livraison habituelle (facultatif)"
                id="reg-zone"
                {...register('default_zone_id')}
              >
                <option value="">Choisir plus tard...</option>
                {(zonesQuery.data || []).map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.city} — {z.commune} ({formatXOF(z.delivery_fee_xof)})
                  </option>
                ))}
              </Select>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="reg-password" className="block text-sm font-medium text-slate-700">
                    Mot de passe *
                  </label>
                  <div className="relative">
                    <input
                      id="reg-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder="8 caractères minimum"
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

                <Input
                  label="Confirmer le mot de passe *"
                  id="reg-confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Répétez le mot de passe"
                  {...register('confirm_password')}
                  error={errors.confirm_password?.message}
                />
              </div>

              <div className="flex flex-wrap gap-3 text-[11px] pt-0.5">
                <span className={hasMinLen ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
                  {hasMinLen ? '✓' : '○'} 8 caractères min.
                </span>
                <span className={hasLetter ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
                  {hasLetter ? '✓' : '○'} 1 lettre
                </span>
                <span className={hasDigit ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
                  {hasDigit ? '✓' : '○'} 1 chiffre
                </span>
              </div>

              <Button
                type="submit"
                variant="accent"
                size="lg"
                disabled={submitting}
                className="w-full mt-2 shadow-sm hover:shadow-md hover:shadow-amber-600/20"
              >
                <UserPlus className="w-4 h-4" />
                <span>
                  {submitting
                    ? 'Création du compte...'
                    : isFromCheckout
                      ? 'Créer mon compte et continuer la commande'
                      : 'Créer mon compte client'}
                </span>
              </Button>
            </form>

            <p className="text-[11px] text-slate-500 text-center">
              En créant votre compte, vous acceptez nos{' '}
              <Link to="/cgv" className="underline hover:text-[#0F172A]">
                conditions générales de vente
              </Link>{' '}
              et notre{' '}
              <Link to="/confidentialite" className="underline hover:text-[#0F172A]">
                politique de confidentialité
              </Link>
              .
            </p>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
