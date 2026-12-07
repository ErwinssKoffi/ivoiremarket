import type { OrderStatus, PaymentStatus } from '../types';

export function formatXOF(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `${safe.toLocaleString('fr-FR')} FCFA`;
}

export function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const ORDER_STATUS_META: Record<OrderStatus, { label: string; tone: string }> = {
  pending_confirmation: { label: 'En attente de confirmation', tone: 'text-amber-700 bg-amber-50 border-amber-200' },
  confirmed: { label: 'Confirmée (stock réservé)', tone: 'text-blue-700 bg-blue-50 border-blue-200' },
  preparing: { label: 'En préparation', tone: 'text-indigo-700 bg-indigo-50 border-indigo-200' },
  ready_for_delivery: { label: 'Prête pour livraison', tone: 'text-cyan-700 bg-cyan-50 border-cyan-200' },
  out_for_delivery: { label: 'En cours de livraison', tone: 'text-orange-700 bg-orange-50 border-orange-200' },
  delivered: { label: 'Livrée', tone: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
  cancelled: { label: 'Annulée', tone: 'text-slate-600 bg-slate-100 border-slate-200' },
  refused: { label: 'Refusée à la livraison', tone: 'text-red-700 bg-red-50 border-red-200' },
  returned: { label: 'Retournée', tone: 'text-rose-700 bg-rose-50 border-rose-200' },
};

export const PAYMENT_STATUS_META: Record<PaymentStatus, { label: string; tone: string }> = {
  unpaid: { label: 'Non encaissée', tone: 'text-amber-700 bg-amber-50 border-amber-200' },
  paid: { label: 'Encaissée', tone: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
  refunded: { label: 'Remboursée', tone: 'text-slate-700 bg-slate-100 border-slate-200' },
};

export const PRODUCT_STATUS_META: Record<'draft' | 'published' | 'archived', { label: string; tone: string }> = {
  draft: { label: 'Brouillon', tone: 'text-amber-700 bg-amber-50 border-amber-200' },
  published: { label: 'Publié', tone: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
  archived: { label: 'Archivé', tone: 'text-slate-600 bg-slate-100 border-slate-200' },
};
