import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Edit2, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest } from '../../services/api';
import type { AdminProduct, Category } from '../../types';
import { formatXOF, PRODUCT_STATUS_META } from '../../utils/format';
import { Button, Input, LoadingSkeleton, Modal, PageHeader, Select, StatusTag } from '../../components/ui';
import { ImageUploadField } from '../../components/ui/ImageUploadField';

interface ProductVariant {
  id: string;
  product_id: string;
  sku: string;
  name: string;
  attributes: string;
  sale_price_xof: number | null;
}

interface AdminProductDetail extends AdminProduct {
  variants?: ProductVariant[];
}

export function AdminProductsPage() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Partial<AdminProduct> | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<AdminProduct | null>(null);

  const [variantSku, setVariantSku] = useState('');
  const [variantName, setVariantName] = useState('');
  const [variantAttr, setVariantAttr] = useState('');
  const [variantPrice, setVariantPrice] = useState('');

  const productsQuery = useQuery({
    queryKey: ['admin-products'],
    queryFn: () => apiRequest<AdminProduct[]>('/admin/products', { auth: true }),
  });

  const categoriesQuery = useQuery({
    queryKey: ['admin-categories'],
    queryFn: () => apiRequest<Category[]>('/admin/categories', { auth: true }),
  });

  const detailQuery = useQuery({
    queryKey: ['admin-product-detail', editing?.id],
    enabled: Boolean(editing?.id),
    queryFn: () => apiRequest<AdminProductDetail>(`/admin/products/${editing!.id}`, { auth: true }),
  });

  const products = productsQuery.data || [];
  const categories = categoriesQuery.data || [];

  const openNew = () => {
    setEditing({
      category_id: categories[0]?.id || '',
      sku: '',
      slug: '',
      name: '',
      short_description: '',
      description: '',
      sale_price_xof: 0,
      suggested_sale_price_xof: 0,
      purchase_cost_xof: 0,
      landed_cost_xof: 0,
      compare_at_price_xof: null,
      is_featured: 0,
      image_url: '',
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      const payload = {
        category_id: editing.category_id,
        sku: editing.sku,
        slug: editing.slug,
        name: editing.name,
        short_description: editing.short_description || '',
        description: editing.description || '',
        sale_price_xof: Number(editing.sale_price_xof) || 0,
        suggested_sale_price_xof: Number(editing.suggested_sale_price_xof) || 0,
        purchase_cost_xof: Number(editing.purchase_cost_xof) || 0,
        landed_cost_xof: Number(editing.landed_cost_xof) || 0,
        compare_at_price_xof: editing.compare_at_price_xof ? Number(editing.compare_at_price_xof) : null,
        is_featured: Boolean(editing.is_featured),
        seo_title: editing.seo_title || '',
        seo_description: editing.seo_description || '',
        image_url: editing.image_url || '',
      };

      if (editing.id) {
        await apiRequest(`/admin/products/${editing.id}`, {
          method: 'PUT',
          auth: true,
          body: JSON.stringify(payload),
        });
        toast.success('Produit mis à jour');
      } else {
        await apiRequest('/admin/products', {
          method: 'POST',
          auth: true,
          body: JSON.stringify(payload),
        });
        toast.success('Produit créé en brouillon (stock 0)');
      }
      setEditing(null);
      qc.invalidateQueries({ queryKey: ['admin-products'] });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Erreur enregistrement');
    } finally {
      setSaving(false);
    }
  };

  const handleAddVariant = async () => {
    if (!editing?.id || !variantSku.trim() || !variantName.trim()) {
      toast.error('SKU et nom de variante requis');
      return;
    }
    try {
      await apiRequest(`/admin/products/${editing.id}/variants`, {
        method: 'POST',
        auth: true,
        body: JSON.stringify({
          sku: variantSku.trim(),
          name: variantName.trim(),
          attributes: variantAttr.trim() ? { option: variantAttr.trim() } : {},
          sale_price_xof: variantPrice.trim() ? Number(variantPrice) : null,
        }),
      });
      toast.success('Variante ajoutée');
      setVariantSku('');
      setVariantName('');
      setVariantAttr('');
      setVariantPrice('');
      qc.invalidateQueries({ queryKey: ['admin-product-detail', editing.id] });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Erreur ajout variante');
    }
  };

  const handleDeleteVariant = async (variantId: string) => {
    if (!editing?.id) return;
    try {
      await apiRequest(`/admin/products/${editing.id}/variants/${variantId}`, {
        method: 'DELETE',
        auth: true,
      });
      toast.success('Variante supprimée');
      qc.invalidateQueries({ queryKey: ['admin-product-detail', editing.id] });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Erreur suppression variante');
    }
  };

  const handleDeleteProduct = async () => {
    if (!confirmDelete) return;
    try {
      const res = await apiRequest<{ message?: string }>(`/admin/products/${confirmDelete.id}`, {
        method: 'DELETE',
        auth: true,
      });
      toast.success(res?.message || 'Produit supprimé ou archivé');
      setConfirmDelete(null);
      qc.invalidateQueries({ queryKey: ['admin-products'] });
      qc.invalidateQueries({ queryKey: ['public-products'] });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Erreur suppression');
    }
  };

  const changeStatus = async (p: AdminProduct, status: 'draft' | 'published' | 'archived') => {
    try {
      await apiRequest(`/admin/products/${p.id}/publish`, {
        method: 'PATCH',
        auth: true,
        body: JSON.stringify({ status }),
      });
      toast.success(`Statut mis à jour : ${PRODUCT_STATUS_META[status].label}`);
      qc.invalidateQueries({ queryKey: ['admin-products'] });
      qc.invalidateQueries({ queryKey: ['public-products'] });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Action refusée');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Catalogue produits"
        subtitle="Les 15 références initiales démarrent en brouillon (stock 0). Validez le coût rendu et le prix avant de publier."
        action={
          <Button onClick={openNew}>
            <Plus className="w-4 h-4" />
            <span>Nouveau produit</span>
          </Button>
        }
      />

      {productsQuery.isLoading ? (
        <LoadingSkeleton rows={6} />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Produit / SKU</th>
                <th className="px-4 py-3 font-medium">Catégorie</th>
                <th className="px-4 py-3 font-medium text-right">Prix suggéré</th>
                <th className="px-4 py-3 font-medium text-right">Prix publié</th>
                <th className="px-4 py-3 font-medium text-right">Coût rendu</th>
                <th className="px-4 py-3 font-medium text-right">Marge est.</th>
                <th className="px-4 py-3 font-medium text-right">Stock disp.</th>
                <th className="px-4 py-3 font-medium">Statut</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {products.map((p) => {
                const margin = p.sale_price_xof > 0 ? p.sale_price_xof - p.landed_cost_xof : 0;
                return (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#0F172A]">{p.name}</p>
                      <p className="text-xs font-mono text-slate-500">{p.sku}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-600 text-xs">{p.category_name}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500">
                      {formatXOF(p.suggested_sale_price_xof)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-[#0F172A]">
                      {p.sale_price_xof > 0 ? formatXOF(p.sale_price_xof) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600">
                      {p.landed_cost_xof > 0 ? formatXOF(p.landed_cost_xof) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">
                      {p.sale_price_xof > 0 ? formatXOF(margin) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">
                      <span className={p.available_stock === 0 ? 'text-red-600 font-semibold' : 'text-emerald-700 font-semibold'}>
                        {p.available_stock}
                      </span>
                      <span className="text-xs text-slate-400"> / {p.quantity_on_hand}</span>
                    </td>
                    <td className="px-4 py-3">
                      <StatusTag label={PRODUCT_STATUS_META[p.status].label} tone={PRODUCT_STATUS_META[p.status].tone} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button size="sm" variant="secondary" onClick={() => setEditing(p)}>
                          <Edit2 className="w-3.5 h-3.5" />
                          <span>Éditer</span>
                        </Button>
                        {p.status !== 'published' ? (
                          <Button size="sm" variant="accent" onClick={() => changeStatus(p, 'published')}>
                            Publier
                          </Button>
                        ) : (
                          <Button size="sm" variant="ghost" onClick={() => changeStatus(p, 'draft')}>
                            Dépublier
                          </Button>
                        )}
                        <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(p)} aria-label="Supprimer ou archiver">
                          <Trash2 className="w-3.5 h-3.5 text-red-600" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={editing?.id ? `Modifier : ${editing.name}` : 'Nouveau produit'} maxWidth="max-w-2xl">
        {editing && (
          <div className="space-y-6">
            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label="Nom du produit *"
                  value={editing.name || ''}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  required
                />
                <Select
                  label="Catégorie *"
                  value={editing.category_id || ''}
                  onChange={(e) => setEditing({ ...editing, category_id: e.target.value })}
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </Select>
                <Input
                  label="Référence SKU *"
                  value={editing.sku || ''}
                  onChange={(e) => setEditing({ ...editing, sku: e.target.value })}
                  required
                />
                <Input
                  label="Slug URL *"
                  value={editing.slug || ''}
                  onChange={(e) => setEditing({ ...editing, slug: e.target.value })}
                  required
                />
                <Input
                  label="Prix de vente validé (FCFA) *"
                  type="number"
                  min={0}
                  value={editing.sale_price_xof ?? 0}
                  onChange={(e) => setEditing({ ...editing, sale_price_xof: Number(e.target.value) })}
                  required
                />
                <Input
                  label="Prix suggéré étude (FCFA)"
                  type="number"
                  min={0}
                  value={editing.suggested_sale_price_xof ?? 0}
                  onChange={(e) => setEditing({ ...editing, suggested_sale_price_xof: Number(e.target.value) })}
                />
                <Input
                  label="Prix d'achat unitaire (FCFA)"
                  type="number"
                  min={0}
                  value={editing.purchase_cost_xof ?? 0}
                  onChange={(e) => setEditing({ ...editing, purchase_cost_xof: Number(e.target.value) })}
                />
                <Input
                  label="Coût rendu Abidjan (FCFA)"
                  type="number"
                  min={0}
                  value={editing.landed_cost_xof ?? 0}
                  onChange={(e) => setEditing({ ...editing, landed_cost_xof: Number(e.target.value) })}
                />
              </div>

              <ImageUploadField
                label="Image produit"
                bucket="product-images"
                prefix="products"
                value={editing.image_url || ''}
                onChange={(url) => setEditing({ ...editing, image_url: url })}
              />
              <Input
                label="Description courte"
                value={editing.short_description || ''}
                onChange={(e) => setEditing({ ...editing, short_description: e.target.value })}
              />
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-slate-700">Description complète</label>
                <textarea
                  rows={3}
                  value={editing.description || ''}
                  onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3.5 py-2 text-sm focus:border-[#0F172A] focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label="Titre SEO (balise <title>, optionnel)"
                  placeholder="Ex: Hachoir manuel inox — Livraison Abidjan"
                  value={editing.seo_title || ''}
                  onChange={(e) => setEditing({ ...editing, seo_title: e.target.value })}
                />
                <Input
                  label="Meta description SEO (optionnel)"
                  placeholder="Description affichée sur Google (155 car. max)"
                  value={editing.seo_description || ''}
                  onChange={(e) => setEditing({ ...editing, seo_description: e.target.value })}
                />
              </div>
              <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={Boolean(editing.is_featured)}
                  onChange={(e) => setEditing({ ...editing, is_featured: e.target.checked ? 1 : 0 })}
                />
                <span>Mettre en avant sur la boutique</span>
              </label>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <Button type="button" variant="secondary" onClick={() => setEditing(null)}>Annuler</Button>
                <Button type="submit" disabled={saving}>{saving ? 'Enregistrement...' : 'Enregistrer'}</Button>
              </div>
            </form>

            {editing.id && (
              <div className="border-t border-slate-200 pt-4 space-y-3">
                <h3 className="text-sm font-semibold text-[#0F172A]">Variantes (Couleur, taille, modèle)</h3>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
                  <Input label="Nom variante" placeholder="Noir / L" value={variantName} onChange={(e) => setVariantName(e.target.value)} />
                  <Input label="SKU variante" placeholder="SKU-VAR-1" value={variantSku} onChange={(e) => setVariantSku(e.target.value)} />
                  <Input label="Option" placeholder="Couleur: Noir" value={variantAttr} onChange={(e) => setVariantAttr(e.target.value)} />
                  <div className="flex gap-2 items-end">
                    <Input label="Prix (opt.)" type="number" min={0} placeholder="FCFA" value={variantPrice} onChange={(e) => setVariantPrice(e.target.value)} />
                    <Button type="button" size="sm" variant="secondary" onClick={handleAddVariant}>
                      <Plus className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
                {(detailQuery.data?.variants || []).length > 0 && (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                    {(detailQuery.data?.variants || []).map((v) => (
                      <div key={v.id} className="px-3 py-2 flex items-center justify-between text-xs">
                        <div>
                          <span className="font-semibold text-[#0F172A]">{v.name}</span>
                          <span className="text-slate-400 mx-1.5">·</span>
                          <span className="font-mono text-slate-500">{v.sku}</span>
                          {v.sale_price_xof !== null && (
                            <span className="text-slate-600 ml-2 font-mono">{formatXOF(v.sale_price_xof)}</span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteVariant(v.id)}
                          className="text-red-600 hover:underline cursor-pointer"
                        >
                          Retirer
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>

      <Modal open={Boolean(confirmDelete)} onClose={() => setConfirmDelete(null)} title="Confirmer la suppression / l'archivage">
        {confirmDelete && (
          <div className="space-y-4">
            <p className="text-sm text-slate-600">
              Voulez-vous supprimer <strong>{confirmDelete.name}</strong> ? S’il est déjà rattaché à des commandes historiques, il sera automatiquement archivé pour préserver l’historique comptable.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setConfirmDelete(null)}>Annuler</Button>
              <Button variant="danger" onClick={handleDeleteProduct}>Confirmer</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
