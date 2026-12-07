import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, ShoppingBag, Package } from 'lucide-react';
import type { ProductPublic } from '../../types';
import { useCartStore } from '../../stores/cartStore';
import { PriceDisplay, Button } from '../ui';
import { toast } from 'sonner';

export function ProductCard({ product }: { product: ProductPublic }) {
  const [imgError, setImgError] = useState(false);
  const { addItem, favorites, toggleFavorite } = useCartStore();
  const isFav = favorites.includes(product.id);
  const inStock = product.available_stock > 0;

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
    <article className="group bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col transition-transform duration-200 hover:-translate-y-0.5">
      <div className="relative aspect-[4/3] bg-slate-100 overflow-hidden">
        <Link to={`/produit/${product.slug}`} className="block w-full h-full">
          {product.image_url && !imgError ? (
            <img
              src={product.image_url}
              alt={product.name}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 bg-gradient-to-br from-slate-100 to-slate-200 p-4 text-center">
              <Package className="w-8 h-8 mb-2" />
              <span className="text-xs font-medium text-slate-500">{product.name}</span>
            </div>
          )}
        </Link>
        <button
          type="button"
          onClick={() => toggleFavorite(product.id)}
          aria-label={isFav ? 'Retirer des favoris' : 'Ajouter aux favoris'}
          className={`absolute top-3 right-3 w-9 h-9 rounded-lg flex items-center justify-center bg-white/90 border border-slate-200 transition-colors cursor-pointer ${
            isFav ? 'text-amber-600' : 'text-slate-500 hover:text-[#0F172A]'
          }`}
        >
          <Heart className={`w-4 h-4 ${isFav ? 'fill-amber-600' : ''}`} />
        </button>
      </div>

      <div className="p-4 flex-1 flex flex-col justify-between gap-3">
        <div>
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <span className="truncate">{product.category_name}</span>
            {product.promo_label && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-amber-700">{product.promo_label}</span>
              </>
            )}
          </div>
          <Link to={`/produit/${product.slug}`} className="block mt-1">
            <h3 className="text-base font-semibold text-[#0F172A] line-clamp-2 group-hover:text-[#1E3A5F] transition-colors">
              {product.name}
            </h3>
          </Link>
          <div className="mt-1.5 text-xs text-slate-500">
            {inStock ? `En stock (${product.available_stock} disponible${product.available_stock > 1 ? 's' : ''})` : 'Rupture temporaire'}
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
          <PriceDisplay price={product.sale_price_xof} compareAt={product.compare_at_price_xof} />
          <Button
            size="sm"
            variant={inStock ? 'primary' : 'secondary'}
            disabled={!inStock}
            onClick={handleAdd}
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>{inStock ? 'Ajouter' : 'Épuisé'}</span>
          </Button>
        </div>
      </div>
    </article>
  );
}
