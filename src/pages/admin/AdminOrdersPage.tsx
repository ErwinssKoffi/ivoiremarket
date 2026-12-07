import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Banknote, CheckCircle2, Eye, Printer } from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest } from '../../services/api';
import type { OrderStatus, OrderSummary } from '../../types';
import { formatDate, formatXOF, ORDER_STATUS_META, PAYMENT_STATUS_META } from '../../utils/format';
import { Button, EmptyState, Input, LoadingSkeleton, Modal, PageHeader, StatusTag } from '../../components/ui';

export interface OrderDetail extends OrderSummary {
  delivery_notes: string;
  discount_xof?: number;
  items: Array<{
    id: string;
    product_name_snapshot: string;
    product_sku_snapshot: string;
    unit_price_xof: number;
    quantity: number;
    total_xof: number;
  }>;
  history: Array<{ previous_status: string | null; new_status: OrderStatus; reason: string; created_at: string }>;
  payments: Array<{ status: string; amount_xof: number; collected_by: string; collected_at: string | null; notes: string }>;
}

/**
 * Vue dédiée au bon de préparation imprimable (masquée à l'écran, isolée seule sur A4 via @media print).
 */
export function PickingSlipPrintView({ detail }: { detail: OrderDetail }) {
  useEffect(() => {
    document.body.classList.add('has-picking-slip');
    return () => {
      document.body.classList.remove('has-picking-slip');
    };
  }, []);

  const totalUnits = detail.items.reduce((sum, it) => sum + it.quantity, 0);
  const amountDue = detail.payment_status === 'paid' ? 0 : detail.total_xof;

  const content = (
    <section
      id="picking-slip-print"
      aria-label={`Bon de préparation ${detail.order_number}`}
      className="picking-slip-print-root text-[#0F172A] text-sm"
    >
      <div className="border-2 border-[#0F172A] rounded-lg p-6 space-y-6">
        {/* En-tête */}
        <header className="flex items-start justify-between gap-4 border-b-2 border-[#0F172A] pb-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-slate-500">
              IvoireMarché · Côte d’Ivoire
            </p>
            <h1 className="text-2xl font-extrabold tracking-tight mt-1">BON DE PRÉPARATION</h1>
            <p className="text-xs text-slate-600 mt-1">
              Logistique Abidjan &amp; Intérieur · Paiement en espèces à la livraison (COD)
            </p>
          </div>
          <div className="text-right space-y-1">
            <p className="text-xs uppercase text-slate-500">Référence commande</p>
            <p className="text-xl font-mono font-extrabold tracking-tight">{detail.order_number}</p>
            <p className="text-xs text-slate-600">Créée le {formatDate(detail.created_at)}</p>
            <p className="inline-block text-xs font-semibold border border-[#0F172A] px-2 py-0.5 rounded">
              {ORDER_STATUS_META[detail.status].label}
            </p>
          </div>
        </header>

        {/* Client & Adresse de livraison */}
        <div className="grid grid-cols-2 gap-4">
          <div className="border border-slate-300 rounded-md p-3.5 space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Destinataire</p>
            <p className="text-base font-bold">{detail.customer_name}</p>
            <p className="font-mono text-sm font-semibold">{detail.customer_phone}</p>
            {detail.courier_name && (
              <p className="text-xs text-slate-700 pt-1.5 border-t border-slate-200 mt-1.5">
                <strong>Livreur affecté :</strong> {detail.courier_name}
                {detail.courier_phone ? ` (${detail.courier_phone})` : ''}
              </p>
            )}
          </div>
          <div className="border border-slate-300 rounded-md p-3.5 space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Adresse de livraison</p>
            <p className="font-semibold">
              {detail.delivery_city}
              {detail.delivery_commune ? ` · ${detail.delivery_commune}` : ''}
              {detail.delivery_neighborhood ? ` (${detail.delivery_neighborhood})` : ''}
            </p>
            <p className="text-xs text-slate-800">{detail.delivery_address}</p>
            <p className="text-xs font-bold bg-slate-100 border border-slate-300 rounded px-2 py-1 mt-1">
              Repère : {detail.delivery_landmark || 'Non précisé'}
            </p>
            {detail.delivery_notes && (
              <p className="text-xs text-slate-700 italic pt-1">Note : {detail.delivery_notes}</p>
            )}
          </div>
        </div>

        {/* Liste des articles à prélever */}
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
            Articles à prélever ({detail.items.length} réf. · {totalUnits} unité{totalUnits > 1 ? 's' : ''})
          </p>
          <table className="w-full border-collapse border border-slate-400 text-xs">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-400 px-2 py-2 text-center w-10">OK</th>
                <th className="border border-slate-400 px-2.5 py-2 text-left font-bold">SKU</th>
                <th className="border border-slate-400 px-2.5 py-2 text-left font-bold">Désignation</th>
                <th className="border border-slate-400 px-2.5 py-2 text-center font-bold w-14">Qté</th>
                <th className="border border-slate-400 px-2.5 py-2 text-right font-bold">PU (FCFA)</th>
                <th className="border border-slate-400 px-2.5 py-2 text-right font-bold">Total</th>
              </tr>
            </thead>
            <tbody>
              {detail.items.map((it) => (
                <tr key={it.id}>
                  <td className="border border-slate-400 px-2 py-2.5 text-center font-mono">☐</td>
                  <td className="border border-slate-400 px-2.5 py-2.5 font-mono font-semibold">
                    {it.product_sku_snapshot}
                  </td>
                  <td className="border border-slate-400 px-2.5 py-2.5 font-medium">{it.product_name_snapshot}</td>
                  <td className="border border-slate-400 px-2.5 py-2.5 text-center font-mono font-bold text-sm">
                    {it.quantity}
                  </td>
                  <td className="border border-slate-400 px-2.5 py-2.5 text-right font-mono tabular-nums">
                    {formatXOF(it.unit_price_xof)}
                  </td>
                  <td className="border border-slate-400 px-2.5 py-2.5 text-right font-mono font-semibold tabular-nums">
                    {formatXOF(it.total_xof)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Récapitulatif financier & Montant COD */}
        <div className="grid grid-cols-2 gap-4 items-stretch">
          <div className="border-2 border-[#0F172A] rounded-md p-4 bg-slate-50 flex flex-col justify-between">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
              Mode de règlement : Espèces à la livraison (COD)
            </p>
            <div className="mt-2">
              <p className="text-xs text-slate-600">
                Statut encaissement : <strong>{PAYMENT_STATUS_META[detail.payment_status].label}</strong>
              </p>
              <p className="text-xs uppercase font-bold text-slate-700 mt-2">
                Montant COD à encaisser à la remise
              </p>
              <p className="text-2xl font-mono font-extrabold tabular-nums mt-0.5">
                {formatXOF(amountDue)}
              </p>
            </div>
          </div>

          <div className="border border-slate-300 rounded-md p-4 space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-600">Sous-total articles</span>
              <span className="font-mono tabular-nums">{formatXOF(detail.subtotal_xof)}</span>
            </div>
            {(detail.discount_xof ?? 0) > 0 && (
              <div className="flex justify-between">
                <span className="text-slate-600">Remise promotionnelle</span>
                <span className="font-mono tabular-nums">-{formatXOF(detail.discount_xof ?? 0)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-slate-600">Frais de livraison</span>
              <span className="font-mono tabular-nums">{formatXOF(detail.delivery_fee_xof)}</span>
            </div>
            <div className="flex justify-between pt-2 mt-2 border-t-2 border-[#0F172A] text-sm font-extrabold">
              <span>Total commande</span>
              <span className="font-mono tabular-nums">{formatXOF(detail.total_xof)}</span>
            </div>
          </div>
        </div>

        {/* Signatures & contrôle colis */}
        <div className="grid grid-cols-3 gap-4 pt-2 text-[11px]">
          <div className="border border-slate-300 rounded-md p-3 h-20 flex flex-col justify-between">
            <span className="font-bold uppercase text-slate-500">Préparateur (nom &amp; visa)</span>
            <span className="text-slate-400">Date / heure : ____/____  ____:____</span>
          </div>
          <div className="border border-slate-300 rounded-md p-3 h-20 flex flex-col justify-between">
            <span className="font-bold uppercase text-slate-500">Livreur (prise en charge)</span>
            <span className="text-slate-400">Signature :</span>
          </div>
          <div className="border border-slate-300 rounded-md p-3 h-20 flex flex-col justify-between">
            <span className="font-bold uppercase text-slate-500">Client (colis vérifié)</span>
            <span className="text-slate-400">Signature :</span>
          </div>
        </div>

        <footer className="text-[10px] text-slate-500 flex justify-between border-t border-slate-200 pt-2">
          <span>Vérification du colis autorisée devant le livreur avant règlement en espèces (FCFA).</span>
          <span>Imprimé le {formatDate(new Date().toISOString())}</span>
        </footer>
      </div>
    </section>
  );

  if (typeof document === 'undefined') return content;
  return createPortal(content, document.body);
}

export function AdminOrdersPage() {
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [collectModalOpen, setCollectModalOpen] = useState(false);
  const [collectedBy, setCollectedBy] = useState('');
  const [collectNotes, setCollectNotes] = useState('');

  const ordersQuery = useQuery({
    queryKey: ['admin-orders', statusFilter],
    queryFn: () => apiRequest<OrderSummary[]>(`/admin/orders${statusFilter ? `?status=${statusFilter}` : ''}`, { auth: true }),
  });

  const detailQuery = useQuery({
    queryKey: ['admin-order-detail', selectedId],
    queryFn: () => apiRequest<OrderDetail>(`/admin/orders/${selectedId}`, { auth: true }),
    enabled: Boolean(selectedId),
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['admin-orders'] });
    qc.invalidateQueries({ queryKey: ['admin-order-detail'] });
    qc.invalidateQueries({ queryKey: ['admin-dashboard'] });
    qc.invalidateQueries({ queryKey: ['admin-inventory'] });
  };

  const confirmOrder = async (id: string) => {
    try {
      await apiRequest(`/admin/orders/${id}/confirm`, { method: 'POST', auth: true });
      toast.success('Commande confirmée et stock réservé');
      refresh();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Erreur confirmation');
    }
  };

  const transitionStatus = async (id: string, status: OrderStatus, restock = false) => {
    try {
      await apiRequest(`/admin/orders/${id}/status`, {
        method: 'PATCH',
        auth: true,
        body: JSON.stringify({ status, restock }),
      });
      toast.success(`Commande passée à : ${ORDER_STATUS_META[status].label}`);
      refresh();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Transition non autorisée');
    }
  };

  const submitCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId) return;
    try {
      await apiRequest(`/admin/orders/${selectedId}/collect-payment`, {
        method: 'POST',
        auth: true,
        body: JSON.stringify({ collected_by: collectedBy, notes: collectNotes }),
      });
      toast.success('Encaissement confirmé et enregistré');
      setCollectModalOpen(false);
      setCollectedBy('');
      setCollectNotes('');
      refresh();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Erreur encaissement');
    }
  };

  const orders = ordersQuery.data || [];
  const detail = detailQuery.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Commandes (Paiement à la livraison)"
        subtitle="Confirmez la disponibilité pour réserver le stock. L'encaissement est validé séparément après remise des fonds."
      />

      <div className="flex flex-wrap gap-1.5 bg-white border border-slate-200 rounded-xl p-2 no-print">
        {[
          { k: '', l: 'Toutes' },
          { k: 'pending_confirmation', l: 'En attente' },
          { k: 'confirmed', l: 'Confirmées' },
          { k: 'preparing', l: 'Préparation' },
          { k: 'out_for_delivery', l: 'En livraison' },
          { k: 'delivered', l: 'Livrées' },
          { k: 'cancelled', l: 'Annulées' },
          { k: 'refused', l: 'Refusées' },
        ].map((f) => (
          <button
            key={f.k}
            type="button"
            onClick={() => setStatusFilter(f.k)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
              statusFilter === f.k ? 'bg-[#0F172A] text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {f.l}
          </button>
        ))}
      </div>

      {ordersQuery.isLoading ? (
        <LoadingSkeleton rows={5} />
      ) : orders.length === 0 ? (
        <EmptyState
          title="Aucune commande enregistrée"
          description="Les commandes passées depuis la boutique apparaîtront ici pour confirmation, préparation, livraison et encaissement."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto no-print">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">N° Commande</th>
                <th className="px-4 py-3 font-medium">Client</th>
                <th className="px-4 py-3 font-medium">Zone</th>
                <th className="px-4 py-3 font-medium text-right">Total</th>
                <th className="px-4 py-3 font-medium">Statut commande</th>
                <th className="px-4 py-3 font-medium">Encaissement</th>
                <th className="px-4 py-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {orders.map((o) => (
                <tr key={o.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono font-semibold text-[#0F172A]">{o.order_number}</td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-[#0F172A]">{o.customer_name}</p>
                    <p className="text-xs font-mono text-slate-500">{o.customer_phone}</p>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {o.delivery_city} · {o.delivery_commune}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold">{formatXOF(o.total_xof)}</td>
                  <td className="px-4 py-3">
                    <StatusTag label={ORDER_STATUS_META[o.status].label} tone={ORDER_STATUS_META[o.status].tone} />
                  </td>
                  <td className="px-4 py-3">
                    <StatusTag label={PAYMENT_STATUS_META[o.payment_status].label} tone={PAYMENT_STATUS_META[o.payment_status].tone} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button size="sm" variant="secondary" onClick={() => setSelectedId(o.id)}>
                      <Eye className="w-3.5 h-3.5" />
                      <span>Gérer</span>
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={Boolean(selectedId)} onClose={() => setSelectedId(null)} title={detail ? `Commande ${detail.order_number}` : 'Détail commande'} maxWidth="max-w-3xl">
        {detailQuery.isLoading || !detail ? (
          <LoadingSkeleton rows={4} />
        ) : (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
              <div className="flex flex-wrap gap-2">
                <StatusTag label={ORDER_STATUS_META[detail.status].label} tone={ORDER_STATUS_META[detail.status].tone} />
                <StatusTag label={PAYMENT_STATUS_META[detail.payment_status].label} tone={PAYMENT_STATUS_META[detail.payment_status].tone} />
              </div>
              <Button size="sm" variant="secondary" onClick={() => window.print()} className="no-print">
                <Printer className="w-4 h-4" />
                <span>Bon de préparation</span>
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm bg-slate-50 border border-slate-200 rounded-lg p-4">
              <div>
                <p className="text-xs text-slate-500">Client</p>
                <p className="font-semibold text-[#0F172A]">{detail.customer_name}</p>
                <p className="font-mono text-xs text-slate-600">{detail.customer_phone}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Livraison</p>
                <p className="font-medium text-[#0F172A]">
                  {detail.delivery_city} · {detail.delivery_commune}
                  {detail.delivery_neighborhood ? ` (${detail.delivery_neighborhood})` : ''}
                </p>
                <p className="text-xs text-slate-600">
                  {detail.delivery_address} — Repère : {detail.delivery_landmark || 'Non précisé'}
                </p>
                {detail.delivery_notes && (
                  <p className="text-xs text-slate-500 italic mt-1">Note : {detail.delivery_notes}</p>
                )}
              </div>
            </div>

            <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 text-sm">
              {detail.items.map((it) => (
                <div key={it.id} className="px-4 py-3 flex justify-between">
                  <div>
                    <p className="font-medium text-[#0F172A]">{it.product_name_snapshot}</p>
                    <p className="text-xs font-mono text-slate-500">{it.product_sku_snapshot} · {it.quantity} × {formatXOF(it.unit_price_xof)}</p>
                  </div>
                  <span className="font-mono font-semibold tabular-nums">{formatXOF(it.total_xof)}</span>
                </div>
              ))}
              <div className="px-4 py-3 bg-slate-50 flex justify-between font-bold text-[#0F172A]">
                <span>Total à encaisser (livraison {formatXOF(detail.delivery_fee_xof)})</span>
                <span className="font-mono tabular-nums">{formatXOF(detail.total_xof)}</span>
              </div>
            </div>

            {/* Workflow transitions strictes */}
            <div className="flex flex-wrap gap-2 pt-2 no-print">
              {detail.status === 'pending_confirmation' && (
                <>
                  <Button variant="primary" onClick={() => confirmOrder(detail.id)}>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Confirmer & Réserver le stock</span>
                  </Button>
                  <Button variant="danger" onClick={() => transitionStatus(detail.id, 'cancelled')}>
                    Annuler
                  </Button>
                </>
              )}
              {detail.status === 'confirmed' && (
                <Button onClick={() => transitionStatus(detail.id, 'preparing')}>Passer en préparation</Button>
              )}
              {detail.status === 'preparing' && (
                <Button onClick={() => transitionStatus(detail.id, 'ready_for_delivery')}>Marquer prête pour livraison</Button>
              )}
              {detail.status === 'ready_for_delivery' && (
                <Button onClick={() => transitionStatus(detail.id, 'out_for_delivery')}>Confier au livreur</Button>
              )}
              {detail.status === 'out_for_delivery' && (
                <>
                  <Button variant="primary" onClick={() => transitionStatus(detail.id, 'delivered')}>
                    Marquer comme Livrée (non encaissée)
                  </Button>
                  <Button variant="danger" onClick={() => transitionStatus(detail.id, 'refused')}>
                    Marquer Refusée
                  </Button>
                </>
              )}
              {detail.status === 'delivered' && detail.payment_status === 'unpaid' && (
                <Button variant="accent" onClick={() => setCollectModalOpen(true)}>
                  <Banknote className="w-4 h-4" />
                  <span>Confirmer l’encaissement réel</span>
                </Button>
              )}
              {detail.status === 'delivered' && (
                <Button variant="secondary" onClick={() => transitionStatus(detail.id, 'returned', true)}>
                  Enregistrer un retour (remise en stock)
                </Button>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Bon de préparation dédié monté dans document.body pour @media print */}
      {selectedId && detail && <PickingSlipPrintView detail={detail} />}

      <Modal open={collectModalOpen} onClose={() => setCollectModalOpen(false)} title="Confirmation d’encaissement espèces">
        <form onSubmit={submitCollection} className="space-y-4">
          <p className="text-xs text-slate-600">
            Confirmez uniquement lorsque le montant en espèces a été effectivement remis par le livreur ou encaissé.
          </p>
          <Input
            label="Fonds remis / encaissés par *"
            placeholder="Ex: Moussa Koné (Livreur Cocody)"
            value={collectedBy}
            onChange={(e) => setCollectedBy(e.target.value)}
            required
          />
          <Input
            label="Notes comptables"
            placeholder="Ex: Reçu caisse #42"
            value={collectNotes}
            onChange={(e) => setCollectNotes(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setCollectModalOpen(false)}>Annuler</Button>
            <Button type="submit" variant="accent">Valider l’encaissement</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
