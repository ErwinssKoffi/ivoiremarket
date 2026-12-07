import { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { Heart, Package, ShoppingBag, Sparkles, Tag } from 'lucide-react';
import { toast } from 'sonner';
import type { ProductPublic } from '../../types';
import { useCartStore } from '../../stores/cartStore';
import { formatXOF } from '../../utils/format';
import { computeSavings } from '../../utils/whatsapp';
import { Button, PriceDisplay } from '../ui';
import { EASE_EDITORIAL, MOTION_DURATION } from '../motion/MotionPrimitives';

export function ProductCard({
  product,
  highlightPromo = false,
}: {
  product: ProductPublic;
  highlightPromo?: boolean;
}) {
  const [imgError, setImgError] = useState(false);
  const { addItem, favorites, toggleFavorite } = useCartStore();
  const isFav = favorites.includes(product.id);
  const inStock = product.available_stock > 0;
  const savings = computeSavings(product.sale_price_xof, product.compare_at_price_xof);
  const isFeatured = Boolean(product.is_featured);

  const handleAdd = () => {
    if (!inStock) return;
    addItem({
      productId: product.id,
      slug: product.slug,
      name: product.name,
      sku: product.sku,
      indicativePriceXof: product.sale_price_xof,
      imageUrl: product.image_url,
      maxStock: product.available_stock,
    });
    toast.success(`${product.name} ajouté au panier`);
  };

  return (
    <motion.article
      whileHover={{
        y: -6,
        scale: 1.018,
        transition: { duration: MOTION_DURATION.hover, ease: EASE_EDITORIAL },
      }}
      whileTap={{
        scale: 0.99,
        transition: { duration: 0.14 },
      }}
      className={`group h-full bg-white border rounded-xl overflow-hidden flex flex-col elevation-card ${
        highlightPromo || savings
          ? 'border-amber-200/90 elevation-amber hover:border-amber-400'
          : 'border-slate-200 hover:border-slate-300'
      }`}
    >
      <div className="relative aspect-[4/3] bg-slate-100 overflow-hidden">
        <Link to={`/produit/${product.slug}`} className="block w-full h-full">
          {product.image_url && !imgError ? (
            <img
              src={product.image_url}
              alt={product.name}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.07]"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 bg-gradient-to-br from-slate-100 to-slate-200 p-4 text-center">
              <Package className="w-8 h-8 mb-2" />
              <span className="text-xs font-medium text-slate-500">{product.name}</span>
            </div>
          )}
        </Link>

        {/* Badges promo / vedette en haut à gauche */}
        <div className="absolute top-3 left-3 flex flex-col items-start gap-1.5 pointer-events-none">
          {savings && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-600 text-white text-[11px] font-bold shadow-sm tabular-nums">
              <Tag className="w-3 h-3" />
              <span>−{savings.percent}%</span>
            </span>
          )}
          {!savings && isFeatured && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0F172A]/90 backdrop-blur text-amber-300 text-[10px] font-semibold shadow-sm">
              <Sparkles className="w-3 h-3" />
              <span>Vedette</span>
            </span>
          )}
        </div>

        <motion.button
          type="button"
          onClick={() => toggleFavorite(product.id)}
          whileHover={{ scale: 1.1 }}
          whileTap={{ scale: 0.82 }}
          transition={{ duration: 0.16 }}
          aria-label={isFav ? 'Retirer des favoris' : 'Ajouter aux favoris'}
          className={`absolute top-3 right-3 w-9 h-9 rounded-lg flex items-center justify-center bg-white/92 backdrop-blur border border-slate-200 shadow-xs transition-colors cursor-pointer ${
            isFav ? 'text-amber-600 border-amber-200' : 'text-slate-500 hover:text-[#0F172A]'
          }`}
        >
          <Heart className={`w-4 h-4 ${isFav ? 'fill-amber-600' : ''}`} />
        </motion.button>
      </div>

      <div className="p-4 flex-1 flex flex-col justify-between gap-3">
        <div>
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <span className="truncate">{product.category_name}</span>
            {product.promo_label && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-amber-700 truncate">{product.promo_label}</span>
              </>
            )}
          </div>
          <Link to={`/produit/${product.slug}`} className="block mt-1">
            <h3 className="text-base font-semibold text-[#0F172A] line-clamp-2 group-hover:text-[#1E3A5F] transition-colors">
              {product.name}
            </h3>
          </Link>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            <span className={inStock ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
              {inStock
                ? `En stock (${product.available_stock} disponible${product.available_stock > 1 ? 's' : ''})`
                : 'Rupture temporaire'}
            </span>
          </div>
          {savings && (
            <p className="mt-1.5 inline-flex items-center text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200/80 px-2 py-0.5 rounded-md tabular-nums">
              Économisez {formatXOF(savings.amountXof)}
            </p>
          )}
        </div>

        <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
          <PriceDisplay price={product.sale_price_xof} compareAt={product.compare_at_price_xof} />
          <motion.span
            whileHover={inStock ? { scale: 1.04 } : undefined}
            transition={{ duration: 0.16 }}
            className="inline-block"
          >
            <Button
              size="sm"
              variant={inStock ? (highlightPromo ? 'accent' : 'primary') : 'secondary'}
              disabled={!inStock}
              onClick={handleAdd}
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>{inStock ? 'Ajouter' : 'Épuisé'}</span>
            </Button>
          </motion.span>
        </div>
      </div>
    </motion.article>
  );
}
