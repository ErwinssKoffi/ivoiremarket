import { Link } from 'react-router-dom';
import { Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import { useCartStore } from '../../stores/cartStore';
import { formatXOF } from '../../utils/format';
import { Button } from '../ui';

export function CartDrawer() {
  const { items, drawerOpen, setDrawerOpen, updateQuantity, removeItem } = useCartStore();
  if (!drawerOpen) return null;

  const subtotal = items.reduce((sum, item) => sum + item.indicativePriceXof * item.quantity, 0);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/45 backdrop-blur-[1px]">
      <div className="bg-white w-full max-w-md h-full flex flex-col border-l border-slate-200 shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-[#0F172A]" />
            <h2 className="text-base font-semibold text-[#0F172A]">Votre panier ({items.reduce((s, i) => s + i.quantity, 0)})</h2>
          </div>
          <button
            onClick={() => setDrawerOpen(false)}
            aria-label="Fermer le panier"
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {items.length === 0 ? (
            <div className="py-16 text-center">
              <ShoppingBag className="w-10 h-10 text-slate-300 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-700">Votre panier est vide</p>
              <p className="mt-1 text-xs text-slate-500">Ajoutez des articles depuis le catalogue pour commander.</p>
              <Link to="/boutique" onClick={() => setDrawerOpen(false)}>
                <Button variant="primary" size="sm" className="mt-4">
                  Parcourir la boutique
                </Button>
              </Link>
            </div>
          ) : (
            items.map((item) => (
              <div
                key={`${item.productId}-${item.variantId || 'default'}`}
                className="flex gap-3.5 pb-4 border-b border-slate-100"
              >
                <div className="w-20 h-16 rounded-lg bg-slate-100 overflow-hidden shrink-0">
                  {item.imageUrl ? (
                    <img src={item.imageUrl} alt={item.name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-slate-400 text-xs">Image</div>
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
                  <p className="mt-0.5 text-xs font-mono tabular-nums text-slate-600">{formatXOF(item.indicativePriceXof)}</p>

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
              </div>
            ))
          )}
        </div>

        {items.length > 0 && (
          <div className="p-5 border-t border-slate-200 bg-slate-50 space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-600">Sous-total indicatif</span>
              <span className="font-mono font-bold text-[#0F172A] tabular-nums">{formatXOF(subtotal)}</span>
            </div>
            <p className="text-xs text-slate-500">Paiement en espèces à la livraison. Frais calculés selon votre commune.</p>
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
      </div>
    </div>
  );
}
