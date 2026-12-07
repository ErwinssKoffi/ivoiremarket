import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Minus, Plus, Trash2 } from 'lucide-react';
import { useCartStore } from '../../stores/cartStore';
import { useCustomerAuthStore } from '../../stores/customerAuthStore';
import { formatXOF } from '../../utils/format';
import { Button, EmptyState, PageHeader } from '../../components/ui';
import { DeliveryEstimator } from '../../components/storefront/DeliveryEstimator';
import { EASE_EDITORIAL } from '../../components/motion/MotionPrimitives';

export function CartPage() {
  const { items, updateQuantity, removeItem } = useCartStore();
  const customer = useCustomerAuthStore((s) => s.customer);
  const subtotal = items.reduce((sum, i) => sum + i.indicativePriceXof * i.quantity, 0);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <PageHeader
        title="Mon panier"
        subtitle="Vérifiez vos articles et estimez vos frais de livraison en Côte d'Ivoire."
      />

      {items.length === 0 ? (
        <EmptyState
          title="Votre panier est vide"
          description="Ajoutez des articles depuis le catalogue puis connectez-vous pour valider votre commande."
          action={
            <Link to="/boutique">
              <Button>Parcourir la boutique</Button>
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl divide-y divide-slate-100 elevation-card">
            <AnimatePresence initial={false}>
              {items.map((item) => (
                <motion.div
                  key={`${item.productId}-${item.variantId || 'default'}`}
                  layout
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, x: -30 }}
                  transition={{ duration: 0.24, ease: EASE_EDITORIAL }}
                  className="p-5 flex gap-4 items-center"
                >
                  <div className="w-24 h-20 rounded-lg bg-slate-100 overflow-hidden shrink-0 border border-slate-200/70">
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
                        aria-label="Diminuer la quantité"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="px-3 text-sm font-mono tabular-nums">{item.quantity}</span>
                      <button
                        type="button"
                        onClick={() => updateQuantity(item.productId, item.variantId, item.quantity + 1)}
                        className="p-2 text-slate-600 hover:bg-slate-50 cursor-pointer"
                        aria-label="Augmenter la quantité"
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
                </motion.div>
              ))}
            </AnimatePresence>
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4 elevation-card lg:sticky lg:top-24">
            <h2 className="text-base font-semibold text-[#0F172A]">Récapitulatif</h2>
            <div className="flex justify-between text-sm">
              <span className="text-slate-600">Sous-total indicatif</span>
              <span className="font-mono font-semibold tabular-nums">{formatXOF(subtotal)}</span>
            </div>

            <DeliveryEstimator variant="compact" subtotalXof={subtotal} idPrefix="cart-page" />

            <div className="pt-2 border-t border-slate-200 text-xs text-slate-500">
              Le total définitif est vérifié et validé par notre serveur au moment de la confirmation. Paiement en espèces à la livraison uniquement.
              {!customer && ' Une connexion ou inscription rapide vous sera demandée avant validation.'}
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
