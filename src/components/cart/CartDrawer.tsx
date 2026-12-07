import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest } from '../../services/api';
import type { ProductPublic } from '../../types';
import { useCartStore } from '../../stores/cartStore';
import { useCustomerAuthStore } from '../../stores/customerAuthStore';
import { formatXOF } from '../../utils/format';
import { Button } from '../ui';
import { DeliveryEstimator } from '../storefront/DeliveryEstimator';
import { EASE_EDITORIAL } from '../motion/MotionPrimitives';

export function CartDrawer() {
  const { items, recentlyViewed, drawerOpen, setDrawerOpen, addItem, updateQuantity, removeItem } =
    useCartStore();
  const customer = useCustomerAuthStore((s) => s.customer);

  const suggestionsQuery = useQuery({
    queryKey: ['public-products-drawer-suggestions'],
    queryFn: () => apiRequest<{ items: ProductPublic[] }>('/products?limit=6&in_stock=true'),
    enabled: drawerOpen,
    staleTime: 2 * 60 * 1000,
  });

  const subtotal = items.reduce((sum, item) => sum + item.indicativePriceXof * item.quantity, 0);
  const inCartIds = useMemo(() => new Set(items.map((i) => i.productId)), [items]);

  const suggestions = useMemo(() => {
    const recent = recentlyViewed
      .filter((p) => !inCartIds.has(p.id) && p.available_stock > 0)
      .map((p) => ({
        id: p.id,
        slug: p.slug,
        sku: p.sku,
        name: p.name,
        price: p.sale_price_xof,
        imageUrl: p.image_url,
        maxStock: p.available_stock,
        tag: 'Vu récemment',
      }));

    const seen = new Set(recent.map((r) => r.id));
    const catalog = (suggestionsQuery.data?.items || [])
      .filter((p) => !inCartIds.has(p.id) && !seen.has(p.id) && p.available_stock > 0)
      .map((p) => ({
        id: p.id,
        slug: p.slug,
        sku: p.sku,
        name: p.name,
        price: p.sale_price_xof,
        imageUrl: p.image_url,
        maxStock: p.available_stock,
        tag: 'Complémentaire',
      }));

    return [...recent, ...catalog].slice(0, 6);
  }, [recentlyViewed, suggestionsQuery.data, inCartIds]);

  return (
    <AnimatePresence>
      {drawerOpen && (
        <motion.div
          key="cart-drawer-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
          className="fixed inset-0 z-50 flex justify-end bg-slate-950/45 backdrop-blur-[2px]"
        >
          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-label="Panier d'achat"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.34, ease: EASE_EDITORIAL }}
            className="bg-white w-full max-w-md h-full flex flex-col border-l border-slate-200 shadow-2xl"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <ShoppingBag className="w-5 h-5 text-[#0F172A]" />
                <h2 className="text-base font-semibold text-[#0F172A]">
                  Votre panier ({items.reduce((s, i) => s + i.quantity, 0)})
                </h2>
              </div>
              <motion.button
                type="button"
                whileHover={{ scale: 1.08 }}
                whileTap={{ scale: 0.92 }}
                onClick={() => setDrawerOpen(false)}
                aria-label="Fermer le panier"
                className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </motion.button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {items.length === 0 ? (
                <div className="py-14 text-center">
                  <ShoppingBag className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                  <p className="text-sm font-medium text-slate-700">Votre panier est vide</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Ajoutez des articles depuis le catalogue puis connectez-vous pour valider votre commande.
                  </p>
                  <Link to="/boutique" onClick={() => setDrawerOpen(false)}>
                    <Button variant="primary" size="sm" className="mt-4">
                      Parcourir la boutique
                    </Button>
                  </Link>
                </div>
              ) : (
                <AnimatePresence initial={false}>
                  {items.map((item) => (
                    <motion.div
                      key={`${item.productId}-${item.variantId || 'default'}`}
                      layout
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, x: 40, height: 0, marginBottom: 0, paddingBottom: 0 }}
                      transition={{ duration: 0.24, ease: EASE_EDITORIAL }}
                      className="flex gap-3.5 pb-4 border-b border-slate-100"
                    >
                      <div className="w-20 h-16 rounded-lg bg-slate-100 overflow-hidden shrink-0 border border-slate-200/70">
                        {item.imageUrl ? (
                          <img
                            src={item.imageUrl}
                            alt={item.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-slate-400 text-xs">
                            Image
                          </div>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <Link
                          to={`/produit/${item.slug}`}
                          onClick={() => setDrawerOpen(false)}
                          className="text-sm font-semibold text-[#0F172A] hover:underline line-clamp-1"
                        >
                          {item.name}
                        </Link>
                        {item.variantName && <p className="text-xs text-slate-500">{item.variantName}</p>}
                        <p className="mt-0.5 text-xs font-mono tabular-nums text-slate-600">
                          {formatXOF(item.indicativePriceXof)}
                        </p>

                        <div className="mt-2 flex items-center justify-between">
                          <div className="inline-flex items-center border border-slate-200 rounded-lg">
                            <button
                              type="button"
                              onClick={() => updateQuantity(item.productId, item.variantId, item.quantity - 1)}
                              className="p-1.5 text-slate-600 hover:bg-slate-50 cursor-pointer"
                              aria-label="Diminuer la quantité"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="px-2.5 text-xs font-mono tabular-nums">{item.quantity}</span>
                            <button
                              type="button"
                              onClick={() => updateQuantity(item.productId, item.variantId, item.quantity + 1)}
                              className="p-1.5 text-slate-600 hover:bg-slate-50 cursor-pointer"
                              aria-label="Augmenter la quantité"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeItem(item.productId, item.variantId)}
                            className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                            aria-label="Supprimer l'article"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </motion.div>
                  ))}
                </AnimatePresence>
              )}

              {/* Carrousel compact d'articles récemment consultés & complémentaires */}
              {suggestions.length > 0 && (
                <div className="pt-2 space-y-2.5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Complétez votre commande
                  </p>
                  <div className="flex gap-3 overflow-x-auto snap-x snap-mandatory no-scrollbar pb-1">
                    {suggestions.map((sug) => (
                      <motion.div
                        key={sug.id}
                        whileHover={{ y: -2, scale: 1.02 }}
                        transition={{ duration: 0.2 }}
                        className="snap-start shrink-0 w-44 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 flex flex-col justify-between gap-2 elevation-card"
                      >
                        <Link
                          to={`/produit/${sug.slug}`}
                          onClick={() => setDrawerOpen(false)}
                          className="block space-y-1.5"
                        >
                          <div className="aspect-[4/3] rounded-lg overflow-hidden bg-slate-200/70">
                            {sug.imageUrl ? (
                              <img
                                src={sug.imageUrl}
                                alt={sug.name}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-[10px] text-slate-400">
                                {sug.sku}
                              </div>
                            )}
                          </div>
                          <span className="text-[10px] font-medium text-amber-700">{sug.tag}</span>
                          <p className="text-xs font-semibold text-[#0F172A] line-clamp-1">{sug.name}</p>
                        </Link>
                        <div className="flex items-center justify-between gap-1 pt-1 border-t border-slate-200/60">
                          <span className="font-mono text-[11px] font-bold text-[#0F172A] tabular-nums">
                            {formatXOF(sug.price)}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              addItem({
                                productId: sug.id,
                                slug: sug.slug,
                                name: sug.name,
                                sku: sug.sku,
                                indicativePriceXof: sug.price,
                                imageUrl: sug.imageUrl,
                                maxStock: sug.maxStock,
                              });
                              toast.success(`${sug.name} ajouté au panier`);
                            }}
                            className="px-2 py-1 rounded-md bg-[#0F172A] text-white text-[10px] font-semibold hover:bg-[#1E3A5F] cursor-pointer"
                          >
                            + Ajouter
                          </button>
                        </div>
                      </motion.div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {items.length > 0 && (
              <div className="p-4 sm:p-5 border-t border-slate-200 bg-slate-50 space-y-3">
                <DeliveryEstimator variant="compact" subtotalXof={subtotal} idPrefix="drawer" />

                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-600">Sous-total articles</span>
                  <span className="font-mono font-bold text-[#0F172A] tabular-nums">{formatXOF(subtotal)}</span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Paiement en espèces (FCFA) à la réception après vérification du colis.
                  {!customer && ' Connexion client requise avant validation.'}
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  <Link to="/panier" onClick={() => setDrawerOpen(false)}>
                    <Button variant="secondary" className="w-full">Voir le panier</Button>
                  </Link>
                  <Link to="/commande" onClick={() => setDrawerOpen(false)}>
                    <Button variant="accent" className="w-full">Commander</Button>
                  </Link>
                </div>
              </div>
            )}
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
