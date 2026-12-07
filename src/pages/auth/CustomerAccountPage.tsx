import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { motion } from 'motion/react';
import {
  ArrowRight,
  LogOut,
  MapPin,
  Package,
  Phone,
  Save,
  ShoppingBag,
  User,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest } from '../../services/api';
import { useCustomerAuthStore } from '../../stores/customerAuthStore';
import { useCartStore } from '../../stores/cartStore';
import type { CustomerAccount, DeliveryZone, OrderSummary } from '../../types';
import { formatDate, formatXOF, ORDER_STATUS_META } from '../../utils/format';
import { Button, Input, LoadingSkeleton, PageHeader, Select } from '../../components/ui';
import { EASE_EDITORIAL } from '../../components/motion/MotionPrimitives';

const profileSchema = z.object({
  first_name: z.string().trim().min(2, 'Prénom requis (2 caractères min.)'),
  last_name: z.string().trim().min(2, 'Nom requis (2 caractères min.)'),
  default_zone_id: z.string().optional(),
  default_address: z.string().trim().max(240).optional(),
  default_landmark: z.string().trim().max(240).optional(),
});

type ProfileFormValues = z.infer<typeof profileSchema>;

export function CustomerAccountPage() {
  const navigate = useNavigate();
  const { customer, hydrated, updateCustomer, clearSession } = useCustomerAuthStore();
  const { items, setSelectedZoneId } = useCartStore();
  const cartCount = items.reduce((sum, i) => sum + i.quantity, 0);
  const [saving, setSaving] = useState(false);
  const loggingOutRef = useRef(false);

  useEffect(() => {
    document.title = 'Mon compte — IvoireMarché';
  }, []);

  const zonesQuery = useQuery({
    queryKey: ['public-delivery-zones'],
    queryFn: () => apiRequest<DeliveryZone[]>('/delivery/zones'),
    enabled: Boolean(customer),
  });

  const ordersQuery = useQuery({
    queryKey: ['customer-orders', customer?.id],
    queryFn: () => apiRequest<OrderSummary[]>('/auth/orders', { customerAuth: true }),
    enabled: Boolean(customer),
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      first_name: customer?.first_name || '',
      last_name: customer?.last_name || '',
      default_zone_id: customer?.default_zone_id || '',
      default_address: customer?.default_address || '',
      default_landmark: customer?.default_landmark || '',
    },
  });

  useEffect(() => {
    if (customer) {
      reset({
        first_name: customer.first_name,
        last_name: customer.last_name,
        default_zone_id: customer.default_zone_id || '',
        default_address: customer.default_address || '',
        default_landmark: customer.default_landmark || '',
      });
    }
  }, [customer, reset]);

  if (!hydrated) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-12">
        <LoadingSkeleton rows={4} />
      </div>
    );
  }

  if (!customer) {
    if (loggingOutRef.current) return null;
    return <Navigate to="/connexion?redirect=/mon-compte" replace />;
  }

  const onSaveProfile = async (values: ProfileFormValues) => {
    setSaving(true);
    try {
      const updated = await apiRequest<CustomerAccount>('/auth/me', {
        method: 'PATCH',
        customerAuth: true,
        body: JSON.stringify({
          first_name: values.first_name,
          last_name: values.last_name,
          default_zone_id: values.default_zone_id || null,
          default_address: values.default_address || '',
          default_landmark: values.default_landmark || '',
        }),
      });
      updateCustomer(updated);
      if (updated.default_zone_id) {
        setSelectedZoneId(updated.default_zone_id);
      }
      toast.success('Vos informations ont été enregistrées.');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Erreur lors de la mise à jour');
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    loggingOutRef.current = true;
    try {
      await apiRequest('/auth/logout', { method: 'POST', customerAuth: true });
    } catch {
      // Déconnexion locale garantie même en cas d'erreur réseau
    } finally {
      clearSession();
      toast.success('Vous êtes déconnecté.');
      navigate('/', { replace: true });
    }
  };

  const orders = ordersQuery.data || [];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeader
          title={`Bonjour, ${customer.first_name}`}
          subtitle={`${customer.email} · ${customer.phone}`}
        />
        <div className="flex items-center gap-2.5">
          {cartCount > 0 && (
            <Link to="/commande">
              <Button variant="accent" size="sm">
                <ShoppingBag className="w-4 h-4" />
                <span>Valider mon panier ({cartCount})</span>
              </Button>
            </Link>
          )}
          <Button type="button" variant="secondary" size="sm" onClick={handleLogout}>
            <LogOut className="w-4 h-4" />
            <span>Se déconnecter</span>
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Profil & Adresse de livraison */}
        <motion.section
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.38, ease: EASE_EDITORIAL }}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5 elevation-card"
        >
          <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
            <div className="w-9 h-9 rounded-lg bg-[#0F172A] text-white flex items-center justify-center">
              <User className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">Mes informations</h2>
              <p className="text-xs text-slate-500">Pré-remplies automatiquement lors de vos commandes</p>
            </div>
          </div>

          <form onSubmit={handleSubmit(onSaveProfile)} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <Input
                label="Prénom *"
                id="acc-first-name"
                {...register('first_name')}
                error={errors.first_name?.message}
              />
              <Input
                label="Nom *"
                id="acc-last-name"
                {...register('last_name')}
                error={errors.last_name?.message}
              />
            </div>

            <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-3.5 py-2.5 text-xs text-slate-600 flex items-center gap-2">
              <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>Téléphone vérifié :</span>
              <span className="font-mono font-semibold text-[#0F172A]">{customer.phone}</span>
            </div>

            <Select label="Zone de livraison par défaut" id="acc-zone" {...register('default_zone_id')}>
              <option value="">Aucune zone enregistrée</option>
              {(zonesQuery.data || []).map((z) => (
                <option key={z.id} value={z.id}>
                  {z.city} — {z.commune} ({formatXOF(z.delivery_fee_xof)})
                </option>
              ))}
            </Select>

            <Input
              label="Quartier & adresse habituelle"
              id="acc-address"
              placeholder="Ex: Angré 8e tranche, Résidence Les Palmiers"
              {...register('default_address')}
            />

            <Input
              label="Point de repère"
              id="acc-landmark"
              placeholder="Ex: En face de la pharmacie"
              {...register('default_landmark')}
            />

            <Button type="submit" variant="primary" disabled={saving} className="w-full">
              <Save className="w-4 h-4" />
              <span>{saving ? 'Enregistrement...' : 'Enregistrer mes préférences'}</span>
            </Button>
          </form>
        </motion.section>

        {/* Historique des commandes */}
        <motion.section
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.42, delay: 0.05, ease: EASE_EDITORIAL }}
          className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5 elevation-card"
        >
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center">
                <Package className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-[#0F172A]">Mes commandes</h2>
                <p className="text-xs text-slate-500">
                  {orders.length} commande{orders.length > 1 ? 's' : ''} associée{orders.length > 1 ? 's' : ''} à votre compte
                </p>
              </div>
            </div>
            <Link
              to="/suivi-commande"
              className="text-xs font-semibold text-[#1E3A5F] hover:underline"
            >
              Suivre un colis
            </Link>
          </div>

          {ordersQuery.isLoading ? (
            <LoadingSkeleton rows={3} />
          ) : orders.length === 0 ? (
            <div className="py-12 text-center space-y-3">
              <Package className="w-10 h-10 text-slate-300 mx-auto" />
              <p className="text-sm font-medium text-slate-700">Vous n’avez pas encore passé de commande</p>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Explorez nos 30 produits sélectionnés avec livraison rapide et paiement en FCFA à la réception.
              </p>
              <Link to="/boutique" className="inline-block pt-1">
                <Button size="sm">
                  <span>Découvrir le catalogue</span>
                  <ArrowRight className="w-4 h-4" />
                </Button>
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {orders.map((order) => {
                const statusMeta = ORDER_STATUS_META[order.status] || {
                  label: order.status,
                  tone: 'text-slate-700 bg-slate-100 border-slate-200',
                };
                return (
                  <div key={order.id} className="py-4 first:pt-1 last:pb-1 flex flex-wrap items-center justify-between gap-4">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold text-[#0F172A]">
                          {order.order_number}
                        </span>
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-medium ${statusMeta.tone}`}
                        >
                          {statusMeta.label}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          {order.delivery_city}
                          {order.delivery_commune ? ` · ${order.delivery_commune}` : ''} — {order.delivery_address}
                        </span>
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {formatDate(order.created_at)}
                        {typeof order.items_count === 'number' && order.items_count > 0
                          ? ` · ${order.items_count} article${order.items_count > 1 ? 's' : ''}`
                          : ''}
                      </p>
                    </div>
                    <div className="text-right space-y-1 shrink-0">
                      <p className="font-mono text-sm font-bold text-[#0F172A] tabular-nums">
                        {formatXOF(order.total_xof)}
                      </p>
                      <p className="text-[11px] text-slate-500">Paiement à la livraison</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </motion.section>
      </div>
    </div>
  );
}
