import { useEffect, useMemo, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Banknote,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  HelpCircle,
  Lock,
  LogOut,
  ShieldCheck,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { toast } from 'sonner';
import { ApiError, apiRequest } from '../../services/api';
import { useCartStore } from '../../stores/cartStore';
import { useCustomerAuthStore } from '../../stores/customerAuthStore';
import type { CustomerAuthResponse, DeliveryZone, OrderSummary } from '../../types';
import { formatXOF } from '../../utils/format';
import { isValidCIPhone } from '../../utils/phone';
import { Button, EmptyState, Input, PageHeader, Select } from '../../components/ui';
import { EASE_EDITORIAL } from '../../components/motion/MotionPrimitives';

export const checkoutSchema = z.object({
  first_name: z.string().trim().min(2, 'Veuillez saisir votre prénom'),
  last_name: z.string().trim().min(2, 'Veuillez saisir votre nom'),
  customer_phone: z
    .string()
    .trim()
    .refine(
      isValidCIPhone,
      'Numéro ivoirien invalide : 10 chiffres (01, 05, 07, 21, 25, 27) ou +225 requis'
    ),
  delivery_zone_id: z.string().min(1, 'Veuillez sélectionner votre zone de livraison'),
  delivery_address: z.string().trim().min(4, 'Veuillez indiquer votre adresse ou rue'),
  delivery_landmark: z.string().trim().min(2, 'Veuillez préciser un point de repère connu'),
  delivery_notes: z.string().optional(),
});

type CheckoutForm = z.infer<typeof checkoutSchema>;

const quickLoginSchema = z.object({
  identifier: z.string().trim().min(3, 'Veuillez indiquer votre e-mail ou numéro de téléphone'),
  password: z.string().min(1, 'Veuillez saisir votre mot de passe'),
});

type QuickLoginForm = z.infer<typeof quickLoginSchema>;

const CHECKOUT_FAQ_ITEMS = [
  {
    id: 'open-before-pay',
    question: 'Puis-je ouvrir le colis avant de payer ?',
    answer:
      'Oui. Vous pouvez vérifier l’état et la conformité de votre article directement devant le livreur avant de régler en espèces (FCFA).',
  },
  {
    id: 'cancel-before-dispatch',
    question: 'Puis-je annuler avant le départ du livreur ?',
    answer:
      'Oui, sans frais. Notre équipe vous appelle toujours pour confirmer la commande avant l’expédition ; vous pouvez modifier ou annuler à ce moment.',
  },
  {
    id: 'return-48h',
    question: 'Que faire si le produit présente un défaut après remise ?',
    answer:
      'Vous bénéficiez d’un délai de 48 heures après la livraison pour demander un échange ou un retour auprès de notre service client à Abidjan.',
  },
  {
    id: 'multi-items-fee',
    question: 'Les frais de livraison changent-ils pour plusieurs articles ?',
    answer:
      'Non : un seul forfait de livraison s’applique par commande groupée vers la même adresse.',
  },
];

export function CheckoutPage() {
  const navigate = useNavigate();
  const { items, clearCart, selectedZoneId: storedZoneId, setSelectedZoneId } = useCartStore();
  const { customer, setSession, clearSession } = useCustomerAuthStore();
  const [submitting, setSubmitting] = useState(false);
  const [loginSubmitting, setLoginSubmitting] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [showQuickPwd, setShowQuickPwd] = useState(false);
  const [openFaqId, setOpenFaqId] = useState<string | null>(CHECKOUT_FAQ_ITEMS[0].id);
  const [idempotencyKey] = useState(() => crypto.randomUUID());

  const zonesQuery = useQuery({
    queryKey: ['public-delivery-zones'],
    queryFn: () => apiRequest<DeliveryZone[]>('/delivery/zones'),
  });

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, dirtyFields },
  } = useForm<CheckoutForm>({
    resolver: zodResolver(checkoutSchema),
    defaultValues: {
      first_name: customer?.first_name || '',
      last_name: customer?.last_name || '',
      customer_phone: customer?.phone || '',
      delivery_zone_id: storedZoneId || customer?.default_zone_id || '',
      delivery_address: customer?.default_address || '',
      delivery_landmark: customer?.default_landmark || '',
      delivery_notes: '',
    },
  });

  const quickLoginForm = useForm<QuickLoginForm>({
    resolver: zodResolver(quickLoginSchema),
    defaultValues: { identifier: '', password: '' },
  });

  // Pré-remplissage automatique des champs dès que le client s'authentifie
  useEffect(() => {
    if (!customer) return;
    if (!dirtyFields.first_name && customer.first_name) {
      setValue('first_name', customer.first_name);
    }
    if (!dirtyFields.last_name && customer.last_name) {
      setValue('last_name', customer.last_name);
    }
    if (!dirtyFields.customer_phone && customer.phone) {
      setValue('customer_phone', customer.phone);
    }
    if (!dirtyFields.delivery_zone_id && !storedZoneId && customer.default_zone_id) {
      setValue('delivery_zone_id', customer.default_zone_id);
      setSelectedZoneId(customer.default_zone_id);
    }
    if (!dirtyFields.delivery_address && customer.default_address) {
      setValue('delivery_address', customer.default_address);
    }
    if (!dirtyFields.delivery_landmark && customer.default_landmark) {
      setValue('delivery_landmark', customer.default_landmark);
    }
  }, [customer, dirtyFields, setValue, storedZoneId, setSelectedZoneId]);

  const selectedZoneId = watch('delivery_zone_id') || storedZoneId;
  const zones = zonesQuery.data || [];
  const selectedZone = useMemo(() => zones.find((z) => z.id === selectedZoneId), [zones, selectedZoneId]);

  const subtotal = items.reduce((s, i) => s + i.indicativePriceXof * i.quantity, 0);
  const deliveryFee = selectedZone ? selectedZone.delivery_fee_xof : 0;
  const total = subtotal + deliveryFee;

  if (items.length === 0) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-12">
        <EmptyState
          title="Aucun article à commander"
          description="Votre panier est vide. Ajoutez au moins un article avant de passer commande."
          action={
            <Link to="/boutique">
              <Button>Retourner à la boutique</Button>
            </Link>
          }
        />
      </div>
    );
  }

  const zoneField = register('delivery_zone_id', {
    onChange: (e) => setSelectedZoneId(e.target.value),
  });

  const handleQuickLogin = async (values: QuickLoginForm) => {
    setLoginSubmitting(true);
    setLoginError(null);
    try {
      const result = await apiRequest<CustomerAuthResponse>('/auth/login', {
        method: 'POST',
        body: JSON.stringify(values),
      });
      setSession(result.token, result.customer);
      if (!storedZoneId && result.customer.default_zone_id) {
        setSelectedZoneId(result.customer.default_zone_id);
      }
      toast.success(`Connecté en tant que ${result.customer.first_name}. Vous pouvez valider votre commande.`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Identifiant ou mot de passe incorrect.';
      setLoginError(msg);
      toast.error(msg);
    } finally {
      setLoginSubmitting(false);
    }
  };

  const handleSwitchAccount = async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST', customerAuth: true });
    } catch {
      // Ignore erreur réseau
    } finally {
      clearSession();
      toast.info('Session fermée. Connectez-vous avec un autre compte pour valider votre panier.');
    }
  };

  const onSubmit = async (data: CheckoutForm) => {
    if (!customer) {
      toast.error('Veuillez vous authentifier avant de valider votre commande.');
      navigate('/connexion?redirect=/commande');
      return;
    }

    setSubmitting(true);
    try {
      const order = await apiRequest<OrderSummary>('/orders', {
        method: 'POST',
        customerAuth: true,
        headers: { 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify({
          ...data,
          items: items.map((i) => ({
            product_id: i.productId,
            variant_id: i.variantId || null,
            quantity: i.quantity,
          })),
        }),
      });
      clearCart();
      toast.success('Votre commande a été enregistrée !');
      navigate(`/commande/confirmation/${order.order_number}`, { state: { order } });
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 401) {
        clearSession();
        toast.error('Votre session a expiré. Veuillez vous reconnecter pour valider la commande.');
        return;
      }
      const msg = err instanceof Error ? err.message : 'Erreur lors de la validation de la commande';
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const orderSummaryAndFaq = (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.48, delay: 0.06, ease: EASE_EDITORIAL }}
      className="lg:col-span-5 space-y-5 lg:sticky lg:top-24"
    >
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 elevation-card">
        <h2 className="text-lg font-semibold text-[#0F172A]">Récapitulatif de commande</h2>

        <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
          {items.map((item) => (
            <div key={`${item.productId}-${item.variantId || 'default'}`} className="py-3 flex justify-between gap-3 text-sm">
              <div>
                <p className="font-medium text-[#0F172A]">{item.name}</p>
                <p className="text-xs text-slate-500 tabular-nums">Qté : {item.quantity}</p>
              </div>
              <span className="font-mono font-medium tabular-nums shrink-0">
                {formatXOF(item.indicativePriceXof * item.quantity)}
              </span>
            </div>
          ))}
        </div>

        <div className="pt-4 border-t border-slate-200 space-y-2 text-sm">
          <div className="flex justify-between">
            <span className="text-slate-600">Sous-total articles</span>
            <span className="font-mono tabular-nums">{formatXOF(subtotal)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-600">Frais de livraison</span>
            <span className="font-mono tabular-nums">
              {selectedZone ? formatXOF(deliveryFee) : 'Sélectionnez une zone'}
            </span>
          </div>
          {selectedZone && (
            <div className="flex justify-between text-xs text-emerald-700">
              <span>Délai estimé ({selectedZone.commune})</span>
              <span className="font-medium">{selectedZone.estimated_delivery}</span>
            </div>
          )}
          <div className="flex justify-between pt-3 border-t border-slate-200 text-base font-bold text-[#0F172A]">
            <span>Total à payer à la livraison</span>
            <span className="font-mono tabular-nums">{formatXOF(total)}</span>
          </div>
        </div>

        {customer ? (
          <Button
            type="submit"
            variant="accent"
            size="lg"
            disabled={submitting}
            className="w-full shadow-sm hover:shadow-md hover:shadow-amber-600/20"
          >
            {submitting ? 'Validation en cours...' : 'CONFIRMER MA COMMANDE'}
          </Button>
        ) : (
          <div className="space-y-2.5">
            <Link to="/connexion?redirect=/commande" className="block">
              <Button type="button" variant="accent" size="lg" className="w-full">
                <Lock className="w-4 h-4" />
                <span>SE CONNECTER POUR VALIDER</span>
              </Button>
            </Link>
            <p className="text-[11px] text-center text-slate-500">
              Authentification client requise avant la confirmation définitive.
            </p>
          </div>
        )}

        <p className="flex items-center gap-2 text-xs text-slate-500">
          <ShieldCheck className="w-4 h-4 text-[#1E3A5F] shrink-0" />
          <span>Calcul sécurisé côté serveur · Numéro de suivi généré immédiatement.</span>
        </p>
      </div>

      {/* Mini-FAQ contextuelle animée */}
      <section
        aria-label="Questions fréquentes avant confirmation"
        className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 elevation-card"
      >
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-600">
          <HelpCircle className="w-4 h-4 text-amber-600" />
          <span>Questions rapides avant de confirmer</span>
        </div>
        <div className="divide-y divide-slate-100">
          {CHECKOUT_FAQ_ITEMS.map((faq) => {
            const isOpen = openFaqId === faq.id;
            return (
              <div key={faq.id} className="py-2.5 first:pt-1 last:pb-0">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenFaqId(isOpen ? null : faq.id)}
                  className="w-full flex items-center justify-between gap-3 text-left text-xs font-semibold text-[#0F172A] hover:text-amber-700 transition-colors cursor-pointer"
                >
                  <span>{faq.question}</span>
                  <motion.span
                    animate={{ rotate: isOpen ? 180 : 0 }}
                    transition={{ duration: 0.22, ease: EASE_EDITORIAL }}
                    className="shrink-0 text-slate-400"
                  >
                    <ChevronDown className="w-4 h-4" />
                  </motion.span>
                </button>
                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.24, ease: EASE_EDITORIAL }}
                      className="overflow-hidden"
                    >
                      <p className="pt-2 text-xs text-slate-600 leading-relaxed">{faq.answer}</p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      </section>
    </motion.div>
  );

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-7">
      <PageHeader
        title="Finaliser ma commande"
        subtitle="Authentifiez-vous puis confirmez votre adresse. Paiement exclusivement en espèces à la livraison."
      />

      {/* Indicateur d'étapes clair */}
      <ol aria-label="Étapes de commande" className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        <li
          className={`flex items-center gap-2.5 rounded-xl border px-4 py-3 ${
            customer
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-[#0F172A] border-[#0F172A] text-white'
          }`}
        >
          {customer ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          ) : (
            <span className="w-5 h-5 rounded-full bg-amber-500 text-[#0F172A] font-bold inline-flex items-center justify-center shrink-0">
              1
            </span>
          )}
          <div>
            <p className="font-semibold">Identification client</p>
            <p className={`text-[11px] ${customer ? 'text-emerald-700' : 'text-slate-300'}`}>
              {customer ? `Connecté (${customer.first_name})` : 'Étape requise'}
            </p>
          </div>
        </li>
        <li
          className={`flex items-center gap-2.5 rounded-xl border px-4 py-3 ${
            customer
              ? 'bg-[#0F172A] border-[#0F172A] text-white'
              : 'bg-white border-slate-200 text-slate-500'
          }`}
        >
          <span
            className={`w-5 h-5 rounded-full font-bold inline-flex items-center justify-center shrink-0 ${
              customer ? 'bg-amber-500 text-[#0F172A]' : 'bg-slate-100 text-slate-500'
            }`}
          >
            2
          </span>
          <div>
            <p className="font-semibold">Livraison & validation</p>
            <p className={`text-[11px] ${customer ? 'text-slate-300' : 'text-slate-400'}`}>
              Commune, adresse & repère
            </p>
          </div>
        </li>
        <li className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-3 text-slate-500">
          <span className="w-5 h-5 rounded-full bg-slate-100 text-slate-500 font-bold inline-flex items-center justify-center shrink-0">
            3
          </span>
          <div>
            <p className="font-semibold">Paiement à la réception</p>
            <p className="text-[11px] text-slate-400">En espèces (FCFA) au livreur</p>
          </div>
        </li>
      </ol>

      {!customer ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <motion.section
            aria-label="Authentification requise avant validation"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.42, ease: EASE_EDITORIAL }}
            className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6 elevation-card"
          >
            <div className="flex items-start gap-4">
              <div className="w-11 h-11 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-semibold">
                  Votre panier est conservé
                </span>
                <h2 className="text-lg font-bold text-[#0F172A]">
                  Authentifiez-vous avant de valider votre commande
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Pour sécuriser votre livraison et vous permettre de suivre toutes vos commandes depuis votre espace client, connectez-vous ou créez gratuitement votre compte.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Link to="/connexion?redirect=/commande" className="block">
                <Button type="button" variant="primary" size="lg" className="w-full">
                  <Lock className="w-4 h-4" />
                  <span>Page de connexion</span>
                </Button>
              </Link>
              <Link to="/inscription?redirect=/commande" className="block">
                <Button type="button" variant="secondary" size="lg" className="w-full">
                  <UserPlus className="w-4 h-4" />
                  <span>Créer un compte</span>
                </Button>
              </Link>
            </div>

            <div className="relative py-1">
              <div className="absolute inset-0 flex items-center" aria-hidden="true">
                <div className="w-full border-t border-slate-200" />
              </div>
              <div className="relative flex justify-center">
                <span className="bg-white px-3 text-xs font-medium text-slate-500">
                  ou connectez-vous rapidement ici
                </span>
              </div>
            </div>

            {loginError && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
              >
                {loginError}
              </div>
            )}

            <form onSubmit={quickLoginForm.handleSubmit(handleQuickLogin)} className="space-y-4" noValidate>
              <Input
                label="E-mail ou téléphone ivoirien *"
                id="checkout-login-identifier"
                type="text"
                autoComplete="username"
                placeholder="Ex: aya@exemple.ci ou 07 01 02 03 04"
                {...quickLoginForm.register('identifier')}
                error={quickLoginForm.formState.errors.identifier?.message}
              />

              <div className="space-y-1.5">
                <label htmlFor="checkout-login-password" className="block text-sm font-medium text-slate-700">
                  Mot de passe *
                </label>
                <div className="relative">
                  <input
                    id="checkout-login-password"
                    type={showQuickPwd ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Votre mot de passe"
                    {...quickLoginForm.register('password')}
                    className={`w-full rounded-lg border bg-white px-3.5 py-2.5 pr-11 text-sm text-[#1E293B] placeholder:text-slate-400 focus:border-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#0F172A]/10 ${
                      quickLoginForm.formState.errors.password ? 'border-red-400' : 'border-slate-200'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowQuickPwd((v) => !v)}
                    aria-label={showQuickPwd ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showQuickPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {quickLoginForm.formState.errors.password && (
                  <p className="text-xs text-red-600">{quickLoginForm.formState.errors.password.message}</p>
                )}
              </div>

              <Button type="submit" variant="accent" size="md" disabled={loginSubmitting} className="w-full">
                <span>{loginSubmitting ? 'Connexion...' : 'Me connecter et accéder à la validation'}</span>
                <ArrowRight className="w-4 h-4" />
              </Button>
            </form>

            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3">
              <Banknote className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-bold text-[#0F172A]">PAIEMENT À LA LIVRAISON UNIQUEMENT</p>
                <p className="text-xs text-slate-700 mt-0.5">
                  Aucune carte bancaire requise à l’inscription ni à la commande. Vous vérifiez le colis et payez en FCFA au livreur.
                </p>
              </div>
            </div>
          </motion.section>

          {orderSummaryAndFaq}
        </div>
      ) : (
        <form onSubmit={handleSubmit(onSubmit)} className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.42, ease: EASE_EDITORIAL }}
            className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-5 elevation-card"
          >
            {/* Bandeau compte authentifié */}
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs text-emerald-950">
                <UserCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                <div>
                  <span className="font-semibold">Connecté : {customer.full_name}</span>
                  <span className="text-emerald-800 block sm:inline sm:ml-2">
                    {customer.email} · {customer.phone}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={handleSwitchAccount}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 hover:text-[#0F172A] underline underline-offset-2 cursor-pointer"
              >
                <LogOut className="w-3 h-3" />
                <span>Changer de compte</span>
              </button>
            </div>

            <h2 className="text-lg font-semibold text-[#0F172A]">Coordonnées & Livraison en Côte d’Ivoire</h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input label="Prénom *" id="first_name" placeholder="Ex: Konan" {...register('first_name')} error={errors.first_name?.message} />
              <Input label="Nom *" id="last_name" placeholder="Ex: Kouassi" {...register('last_name')} error={errors.last_name?.message} />
            </div>

            <Input
              label="Téléphone (appel & WhatsApp) *"
              id="customer_phone"
              type="tel"
              placeholder="Ex: 07 00 00 00 00"
              {...register('customer_phone')}
              error={errors.customer_phone?.message}
            />

            <Select
              label="Ville / Commune / Zone de livraison *"
              id="delivery_zone_id"
              {...zoneField}
              error={errors.delivery_zone_id?.message}
            >
              <option value="">Sélectionnez votre zone...</option>
              {zones.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.city} — {z.commune} ({z.neighborhood}) · {formatXOF(z.delivery_fee_xof)} ({z.estimated_delivery})
                </option>
              ))}
            </Select>

            <Input
              label="Quartier & Adresse précise *"
              id="delivery_address"
              placeholder="Ex: Angré 8e tranche, Rue des Jardins, Résidence Les Palmiers"
              {...register('delivery_address')}
              error={errors.delivery_address?.message}
            />

            <Input
              label="Point de repère *"
              id="delivery_landmark"
              placeholder="Ex: En face de la pharmacie ou carrefour principal"
              {...register('delivery_landmark')}
              error={errors.delivery_landmark?.message}
            />

            <div className="space-y-1.5">
              <label htmlFor="delivery_notes" className="block text-sm font-medium text-slate-700">
                Instructions facultatives pour le livreur
              </label>
              <textarea
                id="delivery_notes"
                rows={2}
                placeholder="Ex: Appeler 30 minutes avant l'arrivée, disponible après 14h..."
                {...register('delivery_notes')}
                className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm focus:border-[#0F172A] focus:outline-none"
              />
            </div>

            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3">
              <Banknote className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-bold text-[#0F172A]">PAIEMENT À LA LIVRAISON</p>
                <p className="text-xs text-slate-700 mt-0.5">
                  Vous réglez en espèces (FCFA) directement au livreur au moment de la remise du colis. Aucune carte bancaire requise.
                </p>
              </div>
            </div>
          </motion.div>

          {orderSummaryAndFaq}
        </form>
      )}
    </div>
  );
}
