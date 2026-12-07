import { useMemo, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Banknote, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest } from '../../services/api';
import { useCartStore } from '../../stores/cartStore';
import type { DeliveryZone, OrderSummary } from '../../types';
import { formatXOF } from '../../utils/format';
import { isValidCIPhone } from '../../utils/phone';
import { Button, EmptyState, Input, PageHeader, Select } from '../../components/ui';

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

export function CheckoutPage() {
  const navigate = useNavigate();
  const { items, clearCart } = useCartStore();
  const [submitting, setSubmitting] = useState(false);
  const [idempotencyKey] = useState(() => crypto.randomUUID());

  const zonesQuery = useQuery({
    queryKey: ['public-delivery-zones'],
    queryFn: () => apiRequest<DeliveryZone[]>('/delivery/zones'),
  });

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<CheckoutForm>({
    resolver: zodResolver(checkoutSchema),
    defaultValues: {
      first_name: '',
      last_name: '',
      customer_phone: '',
      delivery_zone_id: '',
      delivery_address: '',
      delivery_landmark: '',
      delivery_notes: '',
    },
  });

  const selectedZoneId = watch('delivery_zone_id');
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

  const onSubmit = async (data: CheckoutForm) => {
    setSubmitting(true);
    try {
      const order = await apiRequest<OrderSummary>('/orders', {
        method: 'POST',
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
      const msg = err instanceof Error ? err.message : 'Erreur lors de la validation de la commande';
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <PageHeader
        title="Finaliser ma commande"
        subtitle="Commande rapide sans création de compte. Paiement exclusivement à la livraison."
      />

      <form onSubmit={handleSubmit(onSubmit)} className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-5">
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
            {...register('delivery_zone_id')}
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
        </div>

        {/* Résumé droite */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5 lg:sticky lg:top-24">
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
            <div className="flex justify-between pt-3 border-t border-slate-200 text-base font-bold text-[#0F172A]">
              <span>Total à payer à la livraison</span>
              <span className="font-mono tabular-nums">{formatXOF(total)}</span>
            </div>
          </div>

          <Button type="submit" variant="accent" size="lg" disabled={submitting} className="w-full">
            {submitting ? 'Validation en cours...' : 'CONFIRMER MA COMMANDE'}
          </Button>

          <p className="flex items-center gap-2 text-xs text-slate-500">
            <ShieldCheck className="w-4 h-4 text-[#1E3A5F] shrink-0" />
            <span>Calcul sécurisé côté serveur · Numéro de suivi généré immédiatement.</span>
          </p>
        </div>
      </form>
    </div>
  );
}
