import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest } from '../../services/api';
import type { AdminProduct } from '../../types';
import { formatXOF } from '../../utils/format';
import { Button, EmptyState, Input, LoadingSkeleton, Modal, PageHeader, Select } from '../../components/ui';

interface Supplier {
  id: string;
  company_name: string;
  country: string;
  platform: string;
  website_url: string;
  contact_name: string;
  contact: string;
}

interface PurchaseOrder {
  id: string;
  reference: string;
  supplier_name: string;
  platform: string;
  status: string;
  allocation_method: string;
  purchase_amount: number;
  transport_cost_xof: number;
  insurance_cost_xof: number;
  customs_cost_xof: number;
  forwarder_cost_xof: number;
  other_costs_xof: number;
  total_cost_xof: number;
  created_at: string;
  items: Array<{
    id: string;
    product_name: string;
    sku: string;
    quantity_ordered: number;
    quantity_received: number;
    purchase_unit_price: number;
    landed_unit_cost_xof: number;
  }>;
}

export function AdminSuppliersPage() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({ company_name: '', country: 'Chine', platform: 'Alibaba', contact_name: '', contact: '', website_url: '', notes: '' });

  const { data, isLoading } = useQuery({
    queryKey: ['admin-suppliers'],
    queryFn: () => apiRequest<(Supplier & { notes?: string })[]>('/admin/suppliers', { auth: true }),
  });

  const openCreate = () => {
    setEditingId(null);
    setForm({ company_name: '', country: 'Chine', platform: 'Alibaba', contact_name: '', contact: '', website_url: '', notes: '' });
    setOpen(true);
  };

  const openEdit = (s: Supplier & { notes?: string }) => {
    setEditingId(s.id);
    setForm({
      company_name: s.company_name,
      country: s.country || 'Chine',
      platform: s.platform || 'Alibaba',
      contact_name: s.contact_name || '',
      contact: s.contact || '',
      website_url: s.website_url || '',
      notes: s.notes || '',
    });
    setOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingId) {
        await apiRequest(`/admin/suppliers/${editingId}`, { method: 'PUT', auth: true, body: JSON.stringify(form) });
        toast.success('Fournisseur mis à jour');
      } else {
        await apiRequest('/admin/suppliers', { method: 'POST', auth: true, body: JSON.stringify(form) });
        toast.success('Fournisseur enregistré');
      }
      setOpen(false);
      setEditingId(null);
      qc.invalidateQueries({ queryKey: ['admin-suppliers'] });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Erreur');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Fournisseurs (Chine & Partenaires)"
        subtitle="Centralisez vos sources Alibaba, AliExpress, 1688 et grossistes directs."
        action={
          <Button onClick={openCreate}>
            <Plus className="w-4 h-4" />
            <span>Ajouter un fournisseur</span>
          </Button>
        }
      />
      {isLoading ? (
        <LoadingSkeleton rows={4} />
      ) : !data || data.length === 0 ? (
        <EmptyState
          title="Aucun fournisseur enregistré"
          description="Ajoutez un premier fournisseur chinois (Alibaba, 1688, AliExpress) pour tracer vos commandes d'importation."
          action={<Button onClick={openCreate}>Ajouter un fournisseur</Button>}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Entreprise</th>
                <th className="px-4 py-3 font-medium">Plateforme</th>
                <th className="px-4 py-3 font-medium">Pays</th>
                <th className="px-4 py-3 font-medium">Contact</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.map((s) => (
                <tr key={s.id}>
                  <td className="px-4 py-3 font-semibold text-[#0F172A]">{s.company_name}</td>
                  <td className="px-4 py-3">{s.platform}</td>
                  <td className="px-4 py-3">{s.country}</td>
                  <td className="px-4 py-3 text-slate-600">{s.contact_name} · {s.contact}</td>
                  <td className="px-4 py-3 text-right">
                    <Button size="sm" variant="secondary" onClick={() => openEdit(s)}>Modifier</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title={editingId ? 'Modifier le fournisseur' : 'Nouveau fournisseur'}>
        <form onSubmit={handleSave} className="space-y-4">
          <Input label="Nom de l'entreprise *" value={form.company_name} onChange={(e) => setForm({ ...form, company_name: e.target.value })} required />
          <div className="grid grid-cols-2 gap-3">
            <Select label="Plateforme" value={form.platform} onChange={(e) => setForm({ ...form, platform: e.target.value })}>
              <option value="Alibaba">Alibaba</option>
              <option value="1688">1688</option>
              <option value="AliExpress">AliExpress</option>
              <option value="Autre">Autre</option>
            </Select>
            <Input label="Pays" value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} />
          </div>
          <Input label="Nom du contact" value={form.contact_name} onChange={(e) => setForm({ ...form, contact_name: e.target.value })} />
          <Input label="WeChat / WhatsApp / Email" value={form.contact} onChange={(e) => setForm({ ...form, contact: e.target.value })} />
          <Input label="URL Boutique" value={form.website_url} onChange={(e) => setForm({ ...form, website_url: e.target.value })} />
          <Input label="Notes internes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Annuler</Button>
            <Button type="submit">Enregistrer</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function AdminPurchasesPage() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [supplierId, setSupplierId] = useState('');
  const [productId, setProductId] = useState('');
  const [qty, setQty] = useState('20');
  const [unitPrice, setUnitPrice] = useState('4500');
  const [transport, setTransport] = useState('35000');
  const [customs, setCustoms] = useState('15000');
  const [forwarder, setForwarder] = useState('10000');
  const [method, setMethod] = useState<'value' | 'quantity' | 'weight'>('value');

  const purchasesQuery = useQuery({
    queryKey: ['admin-purchases'],
    queryFn: () => apiRequest<PurchaseOrder[]>('/admin/purchases', { auth: true }),
  });
  const suppliersQuery = useQuery({
    queryKey: ['admin-suppliers'],
    queryFn: () => apiRequest<Supplier[]>('/admin/suppliers', { auth: true }),
  });
  const productsQuery = useQuery({
    queryKey: ['admin-products'],
    queryFn: () => apiRequest<AdminProduct[]>('/admin/products', { auth: true }),
  });

  const suppliers = suppliersQuery.data || [];
  const products = productsQuery.data || [];

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/admin/purchases', {
        method: 'POST',
        auth: true,
        body: JSON.stringify({
          supplier_id: supplierId || suppliers[0]?.id,
          allocation_method: method,
          transport_cost_xof: Number(transport) || 0,
          customs_cost_xof: Number(customs) || 0,
          forwarder_cost_xof: Number(forwarder) || 0,
          items: [
            {
              product_id: productId || products[0]?.id,
              quantity_ordered: Number(qty),
              purchase_unit_price: Number(unitPrice),
              unit_weight_kg: 0.5,
            },
          ],
        }),
      });
      toast.success('Commande fournisseur créée');
      setOpen(false);
      qc.invalidateQueries({ queryKey: ['admin-purchases'] });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Erreur création approvisionnement');
    }
  };

  const handleReceive = async (poId: string) => {
    try {
      await apiRequest(`/admin/purchases/${poId}/receive`, { method: 'POST', auth: true, body: JSON.stringify({}) });
      toast.success('Réception validée : coût rendu calculé et stock crédité');
      qc.invalidateQueries({ queryKey: ['admin-purchases'] });
      qc.invalidateQueries({ queryKey: ['admin-inventory'] });
      qc.invalidateQueries({ queryKey: ['admin-products'] });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Erreur réception');
    }
  };

  const list = purchasesQuery.data || [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Approvisionnements & Coût rendu Abidjan"
        subtitle="Calculez le coût rendu réel (achat + transport + douane + transitaire) et alimentez vos stocks à réception."
        action={
          <Button
            disabled={suppliers.length === 0}
            onClick={() => {
              setSupplierId(suppliers[0]?.id || '');
              setProductId(products[0]?.id || '');
              setOpen(true);
            }}
          >
            <Plus className="w-4 h-4" />
            <span>Nouvel approvisionnement</span>
          </Button>
        }
      />

      {suppliers.length === 0 && (
        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3">
          Ajoutez d’abord un fournisseur dans l’onglet Fournisseurs avant de créer un approvisionnement.
        </p>
      )}

      {purchasesQuery.isLoading ? (
        <LoadingSkeleton rows={4} />
      ) : list.length === 0 ? (
        <EmptyState
          title="Aucun approvisionnement enregistré"
          description="Saisissez vos commandes fournisseurs Chine pour calculer automatiquement votre coût rendu unitaire à Abidjan."
        />
      ) : (
        <div className="space-y-4">
          {list.map((po) => (
            <div key={po.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-mono font-bold text-[#0F172A]">{po.reference}</p>
                  <p className="text-xs text-slate-500">
                    {po.supplier_name} ({po.platform}) · Méthode répartition : {po.allocation_method}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono font-bold text-sm tabular-nums">Total : {formatXOF(po.total_cost_xof)}</span>
                  {po.status !== 'received' ? (
                    <Button size="sm" variant="accent" onClick={() => handleReceive(po.id)}>
                      <Check className="w-3.5 h-3.5" />
                      <span>Réceptionner & Créditer stock</span>
                    </Button>
                  ) : (
                    <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded">
                      Réceptionné
                    </span>
                  )}
                </div>
              </div>
              <div className="border-t border-slate-100 pt-3 text-xs space-y-1.5">
                {po.items.map((it) => (
                  <div key={it.id} className="flex justify-between font-mono tabular-nums">
                    <span className="font-sans font-medium text-[#0F172A]">
                      {it.product_name} ({it.quantity_ordered} commandés / {it.quantity_received} reçus)
                    </span>
                    <span>
                      Achat {formatXOF(it.purchase_unit_price)} · Coût rendu unitaire :{' '}
                      <strong>{it.landed_unit_cost_xof > 0 ? formatXOF(it.landed_unit_cost_xof) : 'En attente réception'}</strong>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Nouvel approvisionnement Chine → Abidjan" maxWidth="max-w-xl">
        <form onSubmit={handleCreate} className="space-y-4">
          <Select label="Fournisseur" value={supplierId} onChange={(e) => setSupplierId(e.target.value)} required>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>{s.company_name} ({s.platform})</option>
            ))}
          </Select>
          <Select label="Produit" value={productId} onChange={(e) => setProductId(e.target.value)} required>
            {products.map((p) => (
              <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>
            ))}
          </Select>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Quantité commandée" type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} required />
            <Input label="Prix achat unitaire (FCFA)" type="number" min={0} value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} required />
            <Input label="Transport international (FCFA)" type="number" min={0} value={transport} onChange={(e) => setTransport(e.target.value)} />
            <Input label="Douane & taxes (FCFA)" type="number" min={0} value={customs} onChange={(e) => setCustoms(e.target.value)} />
            <Input label="Transitaire & dédouanement (FCFA)" type="number" min={0} value={forwarder} onChange={(e) => setForwarder(e.target.value)} />
            <Select label="Répartition des frais communs" value={method} onChange={(e) => setMethod(e.target.value as 'value' | 'quantity' | 'weight')}>
              <option value="value">Selon la valeur</option>
              <option value="quantity">Selon la quantité</option>
              <option value="weight">Selon le poids</option>
            </Select>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Annuler</Button>
            <Button type="submit">Créer l’approvisionnement</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
