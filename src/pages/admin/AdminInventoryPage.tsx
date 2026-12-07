import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest } from '../../services/api';
import { Button, Input, LoadingSkeleton, Modal, PageHeader, Select } from '../../components/ui';

interface InventoryResponse {
  items: Array<{
    id: string;
    product_id: string;
    product_name: string;
    sku: string;
    category_name: string;
    quantity_on_hand: number;
    quantity_reserved: number;
    available_stock: number;
    low_stock_threshold: number;
  }>;
  movements: Array<{
    id: string;
    product_name: string;
    sku: string;
    movement_type: string;
    quantity: number;
    reason: string;
    actor_name: string | null;
    created_at: string;
  }>;
}

export function AdminInventoryPage() {
  const qc = useQueryClient();
  const [modalOpen, setModalOpen] = useState(false);
  const [productId, setProductId] = useState('');
  const [movementType, setMovementType] = useState<'adjustment_in' | 'adjustment_out'>('adjustment_in');
  const [quantity, setQuantity] = useState('1');
  const [reason, setReason] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['admin-inventory'],
    queryFn: () => apiRequest<InventoryResponse>('/admin/inventory', { auth: true }),
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/admin/inventory/movements', {
        method: 'POST',
        auth: true,
        body: JSON.stringify({
          product_id: productId,
          movement_type: movementType,
          quantity: Number(quantity),
          reason,
        }),
      });
      toast.success('Mouvement de stock enregistré');
      setModalOpen(false);
      setReason('');
      qc.invalidateQueries({ queryKey: ['admin-inventory'] });
      qc.invalidateQueries({ queryKey: ['admin-products'] });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Erreur mouvement de stock');
    }
  };

  const items = data?.items || [];
  const movements = data?.movements || [];

  return (
    <div className="space-y-8">
      <PageHeader
        title="Gestion des stocks"
        subtitle="Stock disponible = Stock physique − Stock réservé. Toute correction génère une entrée traçable."
        action={
          <Button
            onClick={() => {
              setProductId(items[0]?.product_id || '');
              setModalOpen(true);
            }}
          >
            <Plus className="w-4 h-4" />
            <span>Enregistrer un ajustement</span>
          </Button>
        }
      />

      {isLoading ? (
        <LoadingSkeleton rows={6} />
      ) : (
        <>
          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Produit / SKU</th>
                  <th className="px-4 py-3 font-medium">Catégorie</th>
                  <th className="px-4 py-3 font-medium text-right">Physique</th>
                  <th className="px-4 py-3 font-medium text-right">Réservé</th>
                  <th className="px-4 py-3 font-medium text-right">Disponible</th>
                  <th className="px-4 py-3 font-medium text-right">Seuil alerte</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((it) => (
                  <tr key={it.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <p className="font-medium text-[#0F172A]">{it.product_name}</p>
                      <p className="text-xs font-mono text-slate-500">{it.sku}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{it.category_name}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{it.quantity_on_hand}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-700">{it.quantity_reserved}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-bold">
                      <span className={it.available_stock <= it.low_stock_threshold ? 'text-red-600' : 'text-emerald-700'}>
                        {it.available_stock}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500">{it.low_stock_threshold}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="text-base font-semibold text-[#0F172A]">Journal des mouvements de stock</h2>
            </div>
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 font-medium">Produit</th>
                  <th className="px-4 py-3 font-medium">Type</th>
                  <th className="px-4 py-3 font-medium text-right">Quantité</th>
                  <th className="px-4 py-3 font-medium">Motif</th>
                  <th className="px-4 py-3 font-medium">Auteur</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {movements.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500 text-xs">
                      Aucun mouvement enregistré pour le moment.
                    </td>
                  </tr>
                ) : (
                  movements.map((m) => (
                    <tr key={m.id}>
                      <td className="px-4 py-3 text-xs font-mono text-slate-500">{new Date(m.created_at).toLocaleString('fr-FR')}</td>
                      <td className="px-4 py-3 font-medium text-[#0F172A]">{m.product_name}</td>
                      <td className="px-4 py-3 font-mono text-xs">{m.movement_type}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold">
                        {m.quantity > 0 ? `+${m.quantity}` : m.quantity}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">{m.reason}</td>
                      <td className="px-4 py-3 text-xs text-slate-500">{m.actor_name || 'Système'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Ajustement de stock traçable">
        <form onSubmit={handleSubmit} className="space-y-4">
          <Select label="Produit" value={productId} onChange={(e) => setProductId(e.target.value)} required>
            {items.map((it) => (
              <option key={it.product_id} value={it.product_id}>
                {it.product_name} (Dispo: {it.available_stock})
              </option>
            ))}
          </Select>
          <Select
            label="Type d'opération"
            value={movementType}
            onChange={(e) => setMovementType(e.target.value as 'adjustment_in' | 'adjustment_out')}
          >
            <option value="adjustment_in">Entrée de stock (+)</option>
            <option value="adjustment_out">Sortie / Casse / Correction (−)</option>
          </Select>
          <Input label="Quantité *" type="number" min={1} value={quantity} onChange={(e) => setQuantity(e.target.value)} required />
          <Input label="Motif obligatoire *" placeholder="Ex: Inventaire physique Abidjan" value={reason} onChange={(e) => setReason(e.target.value)} required />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Annuler</Button>
            <Button type="submit">Enregistrer</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
