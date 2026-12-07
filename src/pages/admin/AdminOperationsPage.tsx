import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Edit2, Eye, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest } from '../../services/api';
import type { AdminProduct, Banner, Category, DeliveryZone, OrderStatus, PaymentStatus } from '../../types';
import { formatDate, formatXOF, ORDER_STATUS_META, PAYMENT_STATUS_META } from '../../utils/format';
import { Button, Input, LoadingSkeleton, Modal, PageHeader, Select, StatCard, StatusTag } from '../../components/ui';
import { ImageUploadField } from '../../components/ui/ImageUploadField';

export function AdminDeliveriesPage() {
  const qc = useQueryClient();
  const [assignModal, setAssignModal] = useState<{ orderId: string; orderNumber: string } | null>(null);
  const [courierName, setCourierName] = useState('');
  const [courierPhone, setCourierPhone] = useState('');

  const [zoneModal, setZoneModal] = useState<Partial<DeliveryZone> | null>(null);

  const deliveriesQuery = useQuery({
    queryKey: ['admin-deliveries'],
    queryFn: () =>
      apiRequest<
        Array<{
          id: string;
          order_number: string;
          customer_name: string;
          delivery_city: string;
          delivery_commune: string;
          total_xof: number;
          status: OrderStatus;
          payment_status: PaymentStatus;
          courier_name: string;
          courier_phone: string;
          collected_by: string | null;
        }>
      >('/admin/deliveries', { auth: true }),
  });

  const zonesQuery = useQuery({
    queryKey: ['admin-zones'],
    queryFn: () => apiRequest<DeliveryZone[]>('/admin/delivery-zones', { auth: true }),
  });

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignModal) return;
    try {
      await apiRequest('/admin/deliveries/assign', {
        method: 'POST',
        auth: true,
        body: JSON.stringify({ order_id: assignModal.orderId, courier_name: courierName, courier_phone: courierPhone }),
      });
      toast.success('Livreur affecté');
      setAssignModal(null);
      setCourierName('');
      setCourierPhone('');
      qc.invalidateQueries({ queryKey: ['admin-deliveries'] });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Erreur affectation');
    }
  };

  const handleSaveZone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!zoneModal) return;
    try {
      const payload = {
        city: zoneModal.city || '',
        commune: zoneModal.commune || '',
        neighborhood: zoneModal.neighborhood || '',
        delivery_fee_xof: Number(zoneModal.delivery_fee_xof) || 0,
        estimated_delivery: zoneModal.estimated_delivery || '24h - 48h',
        instructions: zoneModal.instructions || '',
        is_active: zoneModal.is_active !== 0,
      };
      if (zoneModal.id) {
        await apiRequest(`/admin/delivery-zones/${zoneModal.id}`, {
          method: 'PUT',
          auth: true,
          body: JSON.stringify(payload),
        });
        toast.success('Zone mise à jour');
      } else {
        await apiRequest('/admin/delivery-zones', {
          method: 'POST',
          auth: true,
          body: JSON.stringify(payload),
        });
        toast.success('Zone créée');
      }
      setZoneModal(null);
      qc.invalidateQueries({ queryKey: ['admin-zones'] });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Erreur zone');
    }
  };

  return (
    <div className="space-y-8">
      <PageHeader
        title="Livraisons & Zones Côte d'Ivoire"
        subtitle="Affectation des livreurs partenaires et gestion des tarifs par commune."
        action={
          <Button
            onClick={() =>
              setZoneModal({
                city: 'Abidjan',
                commune: '',
                neighborhood: '',
                delivery_fee_xof: 1500,
                estimated_delivery: '24h ouvrées',
                instructions: '',
                is_active: 1,
              })
            }
          >
            <Plus className="w-4 h-4" />
            <span>Nouvelle zone</span>
          </Button>
        }
      />

      {deliveriesQuery.isLoading ? (
        <LoadingSkeleton rows={4} />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Commande</th>
                <th className="px-4 py-3 font-medium">Zone</th>
                <th className="px-4 py-3 font-medium">Livreur</th>
                <th className="px-4 py-3 font-medium text-right">Montant</th>
                <th className="px-4 py-3 font-medium">Statut</th>
                <th className="px-4 py-3 font-medium">Encaissement</th>
                <th className="px-4 py-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(deliveriesQuery.data || []).length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500 text-xs">
                    Aucune expédition active. Confirmez d’abord une commande.
                  </td>
                </tr>
              ) : (
                (deliveriesQuery.data || []).map((d) => (
                  <tr key={d.id}>
                    <td className="px-4 py-3 font-mono font-semibold">{d.order_number}</td>
                    <td className="px-4 py-3 text-xs">{d.delivery_city} · {d.delivery_commune}</td>
                    <td className="px-4 py-3 text-xs">
                      {d.courier_name ? `${d.courier_name} (${d.courier_phone})` : 'Non affecté'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{formatXOF(d.total_xof)}</td>
                    <td className="px-4 py-3">
                      <StatusTag label={ORDER_STATUS_META[d.status].label} tone={ORDER_STATUS_META[d.status].tone} />
                    </td>
                    <td className="px-4 py-3">
                      <StatusTag label={PAYMENT_STATUS_META[d.payment_status].label} tone={PAYMENT_STATUS_META[d.payment_status].tone} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button size="sm" variant="secondary" onClick={() => setAssignModal({ orderId: d.id, orderNumber: d.order_number })}>
                        Affecter livreur
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-[#0F172A]">Zones tarifaires configurées ({zonesQuery.data?.length || 0})</h2>
        </div>
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
            <tr>
              <th className="px-4 py-3 font-medium">Ville</th>
              <th className="px-4 py-3 font-medium">Commune</th>
              <th className="px-4 py-3 font-medium">Quartiers</th>
              <th className="px-4 py-3 font-medium">Délai</th>
              <th className="px-4 py-3 font-medium text-right">Tarif</th>
              <th className="px-4 py-3 font-medium text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {(zonesQuery.data || []).map((z) => (
              <tr key={z.id}>
                <td className="px-4 py-2.5 font-medium">{z.city}</td>
                <td className="px-4 py-2.5">{z.commune}</td>
                <td className="px-4 py-2.5 text-xs text-slate-600">{z.neighborhood}</td>
                <td className="px-4 py-2.5 text-xs text-slate-600">{z.estimated_delivery}</td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">{formatXOF(z.delivery_fee_xof)}</td>
                <td className="px-4 py-2.5 text-right">
                  <Button size="sm" variant="ghost" onClick={() => setZoneModal(z)}>
                    <Edit2 className="w-3.5 h-3.5" />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={Boolean(assignModal)} onClose={() => setAssignModal(null)} title={`Affecter un livreur — ${assignModal?.orderNumber}`}>
        <form onSubmit={handleAssign} className="space-y-4">
          <Input label="Nom du livreur *" value={courierName} onChange={(e) => setCourierName(e.target.value)} required />
          <Input label="Téléphone du livreur *" value={courierPhone} onChange={(e) => setCourierPhone(e.target.value)} required />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setAssignModal(null)}>Annuler</Button>
            <Button type="submit">Enregistrer</Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(zoneModal)} onClose={() => setZoneModal(null)} title={zoneModal?.id ? 'Modifier la zone de livraison' : 'Nouvelle zone de livraison'}>
        {zoneModal && (
          <form onSubmit={handleSaveZone} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <Input label="Ville *" value={zoneModal.city || ''} onChange={(e) => setZoneModal({ ...zoneModal, city: e.target.value })} required />
              <Input label="Commune" value={zoneModal.commune || ''} onChange={(e) => setZoneModal({ ...zoneModal, commune: e.target.value })} />
            </div>
            <Input label="Quartiers couverts" value={zoneModal.neighborhood || ''} onChange={(e) => setZoneModal({ ...zoneModal, neighborhood: e.target.value })} />
            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Tarif livraison (FCFA) *"
                type="number"
                min={0}
                value={zoneModal.delivery_fee_xof ?? 0}
                onChange={(e) => setZoneModal({ ...zoneModal, delivery_fee_xof: Number(e.target.value) })}
                required
              />
              <Input label="Délai estimé" value={zoneModal.estimated_delivery || ''} onChange={(e) => setZoneModal({ ...zoneModal, estimated_delivery: e.target.value })} />
            </div>
            <Input label="Instructions" value={zoneModal.instructions || ''} onChange={(e) => setZoneModal({ ...zoneModal, instructions: e.target.value })} />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setZoneModal(null)}>Annuler</Button>
              <Button type="submit">Enregistrer</Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

export function AdminReportsPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['admin-profitability'],
    queryFn: () =>
      apiRequest<{
        revenue_stages: { ordered_xof: number; confirmed_xof: number; delivered_xof: number; collected_xof: number };
        products: Array<{
          id: string;
          sku: string;
          name: string;
          sale_price_xof: number;
          landed_cost_xof: number;
          estimated_unit_margin_xof: number;
          paid_units: number;
          paid_revenue_xof: number;
          paid_cogs_xof: number;
        }>;
      }>('/admin/reports/profitability', { auth: true }),
  });

  if (isLoading || !data) return <LoadingSkeleton rows={5} />;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Rapports & Rentabilité réelle"
        subtitle="Distinction stricte entre chiffre d'affaires commandé, confirmé, livré et encaissé."
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="CA Commandé" value={formatXOF(data.revenue_stages.ordered_xof)} />
        <StatCard label="CA Confirmé" value={formatXOF(data.revenue_stages.confirmed_xof)} />
        <StatCard label="CA Livré" value={formatXOF(data.revenue_stages.delivered_xof)} />
        <StatCard label="CA Encaissé réel" value={formatXOF(data.revenue_stages.collected_xof)} />
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
            <tr>
              <th className="px-4 py-3 font-medium">Produit</th>
              <th className="px-4 py-3 font-medium text-right">Prix vente</th>
              <th className="px-4 py-3 font-medium text-right">Coût rendu</th>
              <th className="px-4 py-3 font-medium text-right">Marge unitaire est.</th>
              <th className="px-4 py-3 font-medium text-right">Unités encaissées</th>
              <th className="px-4 py-3 font-medium text-right">Marge brute réalisée</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.products.map((p) => {
              const realizedMargin = p.paid_revenue_xof - p.paid_cogs_xof;
              return (
                <tr key={p.id}>
                  <td className="px-4 py-3">
                    <p className="font-medium text-[#0F172A]">{p.name}</p>
                    <p className="text-xs font-mono text-slate-500">{p.sku}</p>
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{p.sale_price_xof > 0 ? formatXOF(p.sale_price_xof) : '—'}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{p.landed_cost_xof > 0 ? formatXOF(p.landed_cost_xof) : '—'}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{p.sale_price_xof > 0 ? formatXOF(p.estimated_unit_margin_xof) : '—'}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{p.paid_units}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-[#0F172A]">{formatXOF(realizedMargin)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AdminCustomersPage() {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ['admin-customers'],
    queryFn: () =>
      apiRequest<Array<{ id: string; full_name: string; phone_normalized: string; city: string; neighborhood: string; orders_count: number; total_paid_xof: number }>>(
        '/admin/customers',
        { auth: true }
      ),
  });

  const detailQuery = useQuery({
    queryKey: ['admin-customer-detail', selectedId],
    enabled: Boolean(selectedId),
    queryFn: () =>
      apiRequest<{
        id: string;
        full_name: string;
        phone_normalized: string;
        city: string;
        neighborhood: string;
        orders: Array<{ id: string; order_number: string; total_xof: number; status: OrderStatus; payment_status: PaymentStatus; created_at: string }>;
      }>(`/admin/customers/${selectedId}`, { auth: true }),
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Clients" subtitle="Base clients constituée automatiquement à partir des commandes." />
      {isLoading ? (
        <LoadingSkeleton rows={4} />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Nom</th>
                <th className="px-4 py-3 font-medium">Téléphone</th>
                <th className="px-4 py-3 font-medium">Ville / Quartier</th>
                <th className="px-4 py-3 font-medium text-right">Commandes</th>
                <th className="px-4 py-3 font-medium text-right">Total encaissé</th>
                <th className="px-4 py-3 font-medium text-right">Historique</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data || []).length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-xs text-slate-500">Aucun client enregistré pour le moment.</td></tr>
              ) : (
                (data || []).map((c) => (
                  <tr key={c.id}>
                    <td className="px-4 py-3 font-medium">{c.full_name}</td>
                    <td className="px-4 py-3 font-mono text-xs">{c.phone_normalized}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{c.city} {c.neighborhood}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{c.orders_count}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold">{formatXOF(c.total_paid_xof)}</td>
                    <td className="px-4 py-3 text-right">
                      <Button size="sm" variant="secondary" onClick={() => setSelectedId(c.id)}>
                        <Eye className="w-3.5 h-3.5" />
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={Boolean(selectedId)} onClose={() => setSelectedId(null)} title={detailQuery.data?.full_name || 'Historique client'} maxWidth="max-w-xl">
        {detailQuery.data && (
          <div className="space-y-4">
            <p className="text-xs text-slate-600">
              {detailQuery.data.phone_normalized} · {detailQuery.data.city} {detailQuery.data.neighborhood}
            </p>
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {detailQuery.data.orders.map((o) => (
                <div key={o.id} className="px-3 py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-mono font-semibold text-[#0F172A]">{o.order_number}</span>
                    <span className="text-slate-400 mx-1.5">·</span>
                    <span className="text-slate-500">{formatDate(o.created_at)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusTag label={ORDER_STATUS_META[o.status].label} tone={ORDER_STATUS_META[o.status].tone} />
                    <span className="font-mono font-semibold tabular-nums">{formatXOF(o.total_xof)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export function AdminCategoriesPage() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Partial<Category> | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['admin-categories'],
    queryFn: () => apiRequest<Category[]>('/admin/categories', { auth: true }),
  });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    try {
      const payload = {
        name: editing.name,
        slug: editing.slug,
        description: editing.description || '',
        image_url: editing.image_url || '',
        display_order: Number(editing.display_order) || 0,
        is_active: editing.is_active !== 0,
      };
      if (editing.id) {
        await apiRequest(`/admin/categories/${editing.id}`, { method: 'PUT', auth: true, body: JSON.stringify(payload) });
        toast.success('Catégorie mise à jour');
      } else {
        await apiRequest('/admin/categories', { method: 'POST', auth: true, body: JSON.stringify(payload) });
        toast.success('Catégorie créée');
      }
      setEditing(null);
      qc.invalidateQueries({ queryKey: ['admin-categories'] });
      qc.invalidateQueries({ queryKey: ['public-categories'] });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Erreur catégorie');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiRequest(`/admin/categories/${id}`, { method: 'DELETE', auth: true });
      toast.success('Catégorie supprimée');
      qc.invalidateQueries({ queryKey: ['admin-categories'] });
      qc.invalidateQueries({ queryKey: ['public-categories'] });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Suppression impossible');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Catégories"
        subtitle="Organisation du catalogue par familles de produits."
        action={
          <Button onClick={() => setEditing({ name: '', slug: '', description: '', image_url: '', display_order: 6, is_active: 1 })}>
            <Plus className="w-4 h-4" />
            <span>Nouvelle catégorie</span>
          </Button>
        }
      />
      {isLoading ? (
        <LoadingSkeleton rows={4} />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Nom</th>
                <th className="px-4 py-3 font-medium">Slug</th>
                <th className="px-4 py-3 font-medium text-right">Ordre</th>
                <th className="px-4 py-3 font-medium text-right">Références</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data || []).map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-3 font-semibold text-[#0F172A]">{c.name}</td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-500">{c.slug}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{c.display_order}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{c.product_count ?? 0}</td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex gap-1.5">
                      <Button size="sm" variant="secondary" onClick={() => setEditing(c)}>
                        <Edit2 className="w-3.5 h-3.5" />
                      </Button>
                      {(c.product_count ?? 0) === 0 && (
                        <Button size="sm" variant="ghost" onClick={() => handleDelete(c.id)}>
                          <Trash2 className="w-3.5 h-3.5 text-red-600" />
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={editing?.id ? 'Modifier la catégorie' : 'Nouvelle catégorie'}>
        {editing && (
          <form onSubmit={handleSave} className="space-y-4">
            <Input label="Nom *" value={editing.name || ''} onChange={(e) => setEditing({ ...editing, name: e.target.value })} required />
            <Input label="Slug *" value={editing.slug || ''} onChange={(e) => setEditing({ ...editing, slug: e.target.value })} required />
            <Input label="Description" value={editing.description || ''} onChange={(e) => setEditing({ ...editing, description: e.target.value })} />
            <ImageUploadField
              label="Image catégorie"
              bucket="category-images"
              prefix="categories"
              value={editing.image_url || ''}
              onChange={(url) => setEditing({ ...editing, image_url: url })}
            />
            <Input label="Ordre d'affichage" type="number" value={editing.display_order ?? 0} onChange={(e) => setEditing({ ...editing, display_order: Number(e.target.value) })} />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setEditing(null)}>Annuler</Button>
              <Button type="submit">Enregistrer</Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

export function AdminPromotionsPage() {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [productId, setProductId] = useState('');
  const [discountType, setDiscountType] = useState<'fixed_xof' | 'percent'>('percent');
  const [discountValue, setDiscountValue] = useState('10');

  const promos = useQuery({
    queryKey: ['admin-promotions'],
    queryFn: () => apiRequest<Array<{ id: string; name: string; product_name: string; discount_type: string; discount_value: number }>>('/admin/promotions', { auth: true }),
  });
  const products = useQuery({
    queryKey: ['admin-products'],
    queryFn: () => apiRequest<AdminProduct[]>('/admin/products', { auth: true }),
  });

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/admin/promotions', {
        method: 'POST',
        auth: true,
        body: JSON.stringify({
          name,
          product_id: productId || products.data?.[0]?.id,
          discount_type: discountType,
          discount_value: Number(discountValue),
        }),
      });
      toast.success('Promotion créée');
      setName('');
      qc.invalidateQueries({ queryKey: ['admin-promotions'] });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Erreur');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiRequest(`/admin/promotions/${id}`, { method: 'DELETE', auth: true });
      toast.success('Promotion supprimée');
      qc.invalidateQueries({ queryKey: ['admin-promotions'] });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Erreur suppression');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Promotions" subtitle="Remises calculées et vérifiées côté serveur." />
      <form onSubmit={handleAdd} className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
        <Input label="Libellé" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex: Offre lancement" required />
        <Select label="Produit" value={productId} onChange={(e) => setProductId(e.target.value)}>
          {(products.data || []).map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </Select>
        <Select label="Type" value={discountType} onChange={(e) => setDiscountType(e.target.value as 'fixed_xof' | 'percent')}>
          <option value="percent">Pourcentage (%)</option>
          <option value="fixed_xof">Montant fixe (FCFA)</option>
        </Select>
        <Input label="Valeur" type="number" min={1} value={discountValue} onChange={(e) => setDiscountValue(e.target.value)} required />
        <Button type="submit">Ajouter</Button>
      </form>

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
            <tr>
              <th className="px-4 py-3 font-medium">Libellé</th>
              <th className="px-4 py-3 font-medium">Produit</th>
              <th className="px-4 py-3 font-medium">Remise</th>
              <th className="px-4 py-3 font-medium text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {(promos.data || []).map((pr) => (
              <tr key={pr.id}>
                <td className="px-4 py-3 font-medium">{pr.name}</td>
                <td className="px-4 py-3">{pr.product_name}</td>
                <td className="px-4 py-3 font-mono">
                  {pr.discount_type === 'percent' ? `-${pr.discount_value}%` : `-${formatXOF(pr.discount_value)}`}
                </td>
                <td className="px-4 py-3 text-right">
                  <Button size="sm" variant="ghost" onClick={() => handleDelete(pr.id)}>
                    <Trash2 className="w-3.5 h-3.5 text-red-600" />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AdminBannersPage() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Partial<Banner> | null>(null);

  const { data } = useQuery({
    queryKey: ['admin-banners'],
    queryFn: () => apiRequest<Banner[]>('/admin/banners', { auth: true }),
  });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    try {
      const payload = {
        title: editing.title,
        subtitle: editing.subtitle || '',
        image_url: editing.image_url,
        target_url: editing.target_url || '/boutique',
        display_order: Number(editing.display_order) || 1,
        is_active: editing.is_active !== 0,
      };
      if (editing.id) {
        await apiRequest(`/admin/banners/${editing.id}`, { method: 'PUT', auth: true, body: JSON.stringify(payload) });
        toast.success('Bannière mise à jour');
      } else {
        await apiRequest('/admin/banners', { method: 'POST', auth: true, body: JSON.stringify(payload) });
        toast.success('Bannière créée');
      }
      setEditing(null);
      qc.invalidateQueries({ queryKey: ['admin-banners'] });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Erreur bannière');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiRequest(`/admin/banners/${id}`, { method: 'DELETE', auth: true });
      toast.success('Bannière supprimée');
      qc.invalidateQueries({ queryKey: ['admin-banners'] });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Erreur suppression');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Bannières"
        subtitle="Bannières d'accueil affichées sur la boutique publique."
        action={
          <Button
            onClick={() =>
              setEditing({
                title: '',
                subtitle: '',
                image_url: '/src/assets/images/hero_abidjan_marketplace_1796663550558.jpg',
                target_url: '/boutique',
                display_order: 2,
                is_active: 1,
              })
            }
          >
            <Plus className="w-4 h-4" />
            <span>Nouvelle bannière</span>
          </Button>
        }
      />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {(data || []).map((b) => (
          <div key={b.id} className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
            <img src={b.image_url} alt={b.title} referrerPolicy="no-referrer" className="w-full h-44 object-cover" />
            <div className="p-4 flex-1 flex flex-col justify-between gap-3">
              <div>
                <h3 className="font-semibold text-[#0F172A]">{b.title}</h3>
                <p className="text-xs text-slate-600 mt-1">{b.subtitle}</p>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <Button size="sm" variant="secondary" onClick={() => setEditing(b)}>Modifier</Button>
                <Button size="sm" variant="ghost" onClick={() => handleDelete(b.id)}>
                  <Trash2 className="w-3.5 h-3.5 text-red-600" />
                </Button>
              </div>
            </div>
          </div>
        ))}
      </div>

      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={editing?.id ? 'Modifier la bannière' : 'Nouvelle bannière'}>
        {editing && (
          <form onSubmit={handleSave} className="space-y-4">
            <Input label="Titre *" value={editing.title || ''} onChange={(e) => setEditing({ ...editing, title: e.target.value })} required />
            <Input label="Sous-titre" value={editing.subtitle || ''} onChange={(e) => setEditing({ ...editing, subtitle: e.target.value })} />
            <ImageUploadField
              label="Image bannière"
              bucket="banner-images"
              prefix="banners"
              required
              value={editing.image_url || ''}
              onChange={(url) => setEditing({ ...editing, image_url: url })}
            />
            <div className="grid grid-cols-2 gap-3">
              <Input label="Lien cible" value={editing.target_url || ''} onChange={(e) => setEditing({ ...editing, target_url: e.target.value })} />
              <Input label="Ordre" type="number" value={editing.display_order ?? 1} onChange={(e) => setEditing({ ...editing, display_order: Number(e.target.value) })} />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setEditing(null)}>Annuler</Button>
              <Button type="submit">Enregistrer</Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

export function AdminUsersPage() {
  const qc = useQueryClient();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('manager');

  const users = useQuery({
    queryKey: ['admin-users'],
    queryFn: () => apiRequest<Array<{ id: string; full_name: string; email: string; roles: string[] }>>('/admin/users', { auth: true }),
  });

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/admin/users', {
        method: 'POST',
        auth: true,
        body: JSON.stringify({ full_name: fullName, email, password, role }),
      });
      toast.success('Collaborateur ajouté');
      setFullName('');
      setEmail('');
      setPassword('');
      qc.invalidateQueries({ queryKey: ['admin-users'] });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Accès refusé (rôle owner requis)');
    }
  };

  const handleRoleChange = async (userId: string, nextRole: string) => {
    try {
      await apiRequest(`/admin/users/${userId}/role`, {
        method: 'PATCH',
        auth: true,
        body: JSON.stringify({ role: nextRole }),
      });
      toast.success('Rôle mis à jour');
      qc.invalidateQueries({ queryKey: ['admin-users'] });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Modification refusée');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Utilisateurs & Permissions RBAC" subtitle="Gestion des accès administratifs contrôlée côté serveur." />
      <form onSubmit={handleAdd} className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
        <Input label="Nom complet" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
        <Input label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <Input label="Mot de passe fort (12+ car.)" type="password" minLength={12} value={password} onChange={(e) => setPassword(e.target.value)} required />
        <Select label="Rôle" value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="admin">Admin</option>
          <option value="manager">Manager</option>
          <option value="order_manager">Gestionnaire Commandes</option>
          <option value="inventory_manager">Gestionnaire Stocks</option>
          <option value="delivery_manager">Gestionnaire Livraisons</option>
        </Select>
        <Button type="submit">Ajouter</Button>
      </form>
      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
            <tr>
              <th className="px-4 py-3 font-medium">Nom</th>
              <th className="px-4 py-3 font-medium">Email</th>
              <th className="px-4 py-3 font-medium">Rôle actif</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {(users.data || []).map((u) => (
              <tr key={u.id}>
                <td className="px-4 py-3 font-medium">{u.full_name}</td>
                <td className="px-4 py-3 font-mono text-xs">{u.email}</td>
                <td className="px-4 py-3">
                  <select
                    value={u.roles[0] || 'manager'}
                    onChange={(e) => handleRoleChange(u.id, e.target.value)}
                    className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-mono bg-white"
                  >
                    <option value="owner">owner</option>
                    <option value="admin">admin</option>
                    <option value="manager">manager</option>
                    <option value="order_manager">order_manager</option>
                    <option value="inventory_manager">inventory_manager</option>
                    <option value="delivery_manager">delivery_manager</option>
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AdminSettingsPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['admin-settings'],
    queryFn: () => apiRequest<Record<string, string>>('/admin/settings', { auth: true }),
  });
  const [form, setForm] = useState<Record<string, string> | null>(null);
  const current = form || data || {};

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/admin/settings', { method: 'PUT', auth: true, body: JSON.stringify(current) });
      toast.success('Paramètres enregistrés');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Erreur enregistrement');
    }
  };

  if (isLoading) return <LoadingSkeleton rows={4} />;

  return (
    <div className="space-y-6">
      <PageHeader title="Paramètres de la boutique" subtitle="Coordonnées commerciales, politique de livraison et seuils." />
      <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 max-w-2xl">
        <Input label="Nom de la boutique" value={current.store_name || ''} onChange={(e) => setForm({ ...current, store_name: e.target.value })} />
        <Input label="Téléphone" value={current.phone || ''} onChange={(e) => setForm({ ...current, phone: e.target.value })} />
        <Input label="WhatsApp" value={current.whatsapp || ''} onChange={(e) => setForm({ ...current, whatsapp: e.target.value })} />
        <Input label="Email" value={current.email || ''} onChange={(e) => setForm({ ...current, email: e.target.value })} />
        <Input label="Adresse" value={current.address || ''} onChange={(e) => setForm({ ...current, address: e.target.value })} />
        <Input label="Politique de livraison" value={current.delivery_policy || ''} onChange={(e) => setForm({ ...current, delivery_policy: e.target.value })} />
        <Button type="submit">Enregistrer les paramètres</Button>
      </form>
    </div>
  );
}

export function AdminAuditLogsPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['admin-audit-logs'],
    queryFn: () =>
      apiRequest<
        Array<{
          id: string;
          actor_name: string | null;
          action: string;
          entity_type: string;
          entity_id: string;
          ip_address: string;
          created_at: string;
        }>
      >('/admin/audit-logs', { auth: true }),
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Journal d'audit sécurité" subtitle="Traçabilité des actions sensibles (produits, commandes, encaissements, RBAC)." />
      {isLoading ? (
        <LoadingSkeleton rows={5} />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 font-medium">Acteur</th>
                <th className="px-4 py-3 font-medium">Action</th>
                <th className="px-4 py-3 font-medium">Entité</th>
                <th className="px-4 py-3 font-medium">Référence</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data || []).length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-xs text-slate-500">Aucune entrée d’audit enregistrée.</td>
                </tr>
              ) : (
                (data || []).map((row) => (
                  <tr key={row.id}>
                    <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">{formatDate(row.created_at)}</td>
                    <td className="px-4 py-3 text-xs font-medium">{row.actor_name || 'Système'}</td>
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-[#0F172A]">{row.action}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{row.entity_type}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">{row.entity_id.slice(0, 12)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
