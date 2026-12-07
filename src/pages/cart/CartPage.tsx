import { Link } from 'react-router-dom';
import { Minus, Plus, Trash2, ArrowRight } from 'lucide-react';
import { useCartStore } from '../../stores/cartStore';
import { formatXOF } from '../../utils/format';
import { Button, EmptyState, PageHeader } from '../../components/ui';

export function CartPage() {
  const { items, updateQuantity, removeItem } = useCartStore();
  const subtotal = items.reduce((sum, i) => sum + i.indicativePriceXof * i.quantity, 0);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <PageHeader
        title="Mon panier"
        subtitle="Vérifiez vos articles avant de renseigner votre zone de livraison en Côte d'Ivoire."
      />

      {items.length === 0 ? (
        <EmptyState
          title="Votre panier est vide"
          description="Ajoutez des articles depuis le catalogue pour passer commande sans création de compte."
          action={
            <Link to="/boutique">
              <Button>Parcourir la boutique</Button>
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
            {items.map((item) => (
              <div key={`${item.productId}-${item.variantId || 'default'}`} className="p-5 flex gap-4 items-center">
                <div className="w-24 h-20 rounded-lg bg-slate-100 overflow-hidden shrink-0">
                  {item.imageUrl ? (
                    <img src={item.imageUrl} alt={item.name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  ) : null}
                </div>
                <div className="flex-1 min-w-0">
                  <Link to={`/produit/${item.slug}`} className="text-base font-semibold text-[#0F172A] hover:underline">
                    {item.name}
                  </Link>
                  <p className="text-xs text-slate-500 font-mono mt-0.5">Réf. {item.sku}</p>
                  <p className="text-sm font-mono font-medium text-slate-700 mt-1 tabular-nums">
                    {formatXOF(item.indicativePriceXof)} / unité
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <div className="inline-flex items-center border border-slate-200 rounded-lg">
                    <button
                      type="button"
                      onClick={() => updateQuantity(item.productId, item.variantId, item.quantity - 1)}
                      className="p-2 text-slate-600 hover:bg-slate-50 cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="px-3 text-sm font-mono tabular-nums">{item.quantity}</span>
                    <button
                      type="button"
                      onClick={() => updateQuantity(item.productId, item.variantId, item.quantity + 1)}
                      className="p-2 text-slate-600 hover:bg-slate-50 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeItem(item.productId, item.variantId)}
                    className="p-2 text-slate-400 hover:text-red-600 cursor-pointer"
                    aria-label="Supprimer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-semibold text-[#0F172A]">Récapitulatif</h2>
            <div className="flex justify-between text-sm">
              <span className="text-slate-600">Sous-total indicatif</span>
              <span className="font-mono font-semibold tabular-nums">{formatXOF(subtotal)}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-600">Livraison</span>
              <span className="text-slate-500">Calculée à l’étape suivante</span>
            </div>
            <div className="pt-3 border-t border-slate-200 text-xs text-slate-500">
              Le total définitif est vérifié et validé par notre serveur au moment de la confirmation. Paiement à la livraison uniquement.
            </div>
            <Link to="/commande" className="block">
              <Button variant="accent" size="lg" className="w-full">
                <span>Passer la commande</span>
                <ArrowRight className="w-4 h-4" />
              </Button>
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
