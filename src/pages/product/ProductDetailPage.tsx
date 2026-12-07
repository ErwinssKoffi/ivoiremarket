import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Banknote, Check, Heart, Minus, Plus, ShieldCheck, ShoppingBag, Truck, ZoomIn } from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest } from '../../services/api';
import type { ProductPublic } from '../../types';
import { useCartStore } from '../../stores/cartStore';
import { DEFAULT_SEO_DESCRIPTION, resolveAbsoluteUrl, usePageSEO } from '../../utils/seo';
import { Button, ErrorState, LoadingSkeleton, Modal, PriceDisplay } from '../../components/ui';
import { ProductCard } from '../../components/products/ProductCard';

export function ProductDetailPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const [qty, setQty] = useState(1);
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [zoomOpen, setZoomOpen] = useState(false);

  const { addItem, favorites, toggleFavorite, setDrawerOpen } = useCartStore();

  const { data: product, isLoading, isError, refetch } = useQuery({
    queryKey: ['public-product', slug],
    queryFn: () => apiRequest<ProductPublic>(`/products/${slug}`),
    enabled: Boolean(slug),
  });

  const seoPayload = useMemo(() => {
    if (!product) {
      return {
        title: isError ? 'Produit introuvable — IvoireMarché' : 'Chargement produit — IvoireMarché',
        description: DEFAULT_SEO_DESCRIPTION,
        canonicalPath: slug ? `/produit/${slug}` : '/boutique',
        ogType: 'website' as const,
        ogImage: null,
        jsonLd: null,
      };
    }
    const variant = product.variants?.find((v) => v.id === selectedVariantId) || null;
    const price =
      variant?.sale_price_xof && variant.sale_price_xof > 0
        ? variant.sale_price_xof
        : product.sale_price_xof;
    const imgList =
      product.images && product.images.length > 0
        ? product.images.map((i) => resolveAbsoluteUrl(i.image_url))
        : product.image_url
        ? [resolveAbsoluteUrl(product.image_url)]
        : [];
    const pageUrl = resolveAbsoluteUrl(`/produit/${product.slug}`);
    const desc =
      product.seo_description?.trim() ||
      product.short_description?.trim() ||
      product.description?.trim() ||
      `${product.name} livré en Côte d'Ivoire avec paiement en espèces à la livraison (FCFA).`;

    const productLd: Record<string, unknown> = {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: product.name,
      sku: variant?.sku || product.sku,
      description: desc,
      category: product.category_name,
      url: pageUrl,
      brand: {
        '@type': 'Brand',
        name: 'IvoireMarché',
      },
      offers: {
        '@type': 'Offer',
        url: pageUrl,
        priceCurrency: 'XOF',
        price: Math.round(price),
        availability:
          product.available_stock > 0
            ? 'https://schema.org/InStock'
            : 'https://schema.org/OutOfStock',
        itemCondition: 'https://schema.org/NewCondition',
        acceptedPaymentMethod: 'http://purl.org/goodrelations/v1#Cash',
        areaServed: {
          '@type': 'Country',
          name: "Côte d'Ivoire",
        },
        seller: {
          '@type': 'Organization',
          name: 'IvoireMarché',
        },
      },
    };
    if (imgList.length > 0) {
      productLd.image = imgList;
    }

    const breadcrumbLd: Record<string, unknown> = {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Accueil', item: resolveAbsoluteUrl('/') },
        {
          '@type': 'ListItem',
          position: 2,
          name: product.category_name,
          item: resolveAbsoluteUrl(`/categorie/${product.category_slug}`),
        },
        { '@type': 'ListItem', position: 3, name: product.name, item: pageUrl },
      ],
    };

    return {
      title: product.seo_title?.trim()
        ? `${product.seo_title.trim()} — IvoireMarché`
        : `${product.name} (${product.category_name}) — IvoireMarché`,
      description: desc,
      canonicalPath: `/produit/${product.slug}`,
      ogType: 'product' as const,
      ogImage: imgList[0] || null,
      jsonLd: [productLd, breadcrumbLd],
    };
  }, [product, isError, slug, selectedVariantId]);

  usePageSEO(seoPayload);

  if (isLoading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <LoadingSkeleton rows={6} />
      </div>
    );
  }

  if (isError || !product) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <ErrorState message="Ce produit est introuvable ou n'est pas encore publié." onRetry={() => refetch()} />
      </div>
    );
  }

  const images =
    product.images && product.images.length > 0
      ? product.images
      : product.image_url
      ? [{ id: 'main', image_url: product.image_url, alt_text: product.name, display_order: 0 }]
      : [];

  const activeImage = images[activeImageIdx]?.image_url || null;
  const selectedVariant = product.variants?.find((v) => v.id === selectedVariantId) || null;
  const effectivePrice =
    selectedVariant?.sale_price_xof && selectedVariant.sale_price_xof > 0
      ? selectedVariant.sale_price_xof
      : product.sale_price_xof;
  const inStock = product.available_stock > 0;
  const isFav = favorites.includes(product.id);

  const addToCart = (redirectCheckout: boolean) => {
    if (!inStock) return;
    addItem(
      {
        productId: product.id,
        variantId: selectedVariant?.id || null,
        variantName: selectedVariant?.name || null,
        slug: product.slug,
        name: product.name,
        sku: selectedVariant?.sku || product.sku,
        indicativePriceXof: effectivePrice,
        imageUrl: activeImage,
        maxStock: product.available_stock,
      },
      qty
    );
    if (redirectCheckout) {
      setDrawerOpen(false);
      navigate('/commande');
    } else {
      toast.success(`${product.name} ajouté au panier`);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-14">
      <nav aria-label="Fil d'Ariane" className="text-xs text-slate-500 flex items-center gap-2">
        <Link to="/" className="hover:text-[#0F172A]">Accueil</Link>
        <span>/</span>
        <Link to={`/categorie/${product.category_slug}`} className="hover:text-[#0F172A]">{product.category_name}</Link>
        <span>/</span>
        <span className="text-[#0F172A] font-medium truncate">{product.name}</span>
      </nav>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        {/* Galerie gauche */}
        <div className="lg:col-span-6 space-y-3 lg:sticky lg:top-24">
          <div className="relative aspect-[4/3] rounded-xl bg-white border border-slate-200 overflow-hidden">
            {activeImage ? (
              <img
                src={activeImage}
                alt={product.name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-slate-400">Image indisponible</div>
            )}
            {activeImage && (
              <button
                type="button"
                onClick={() => setZoomOpen(true)}
                aria-label="Agrandir l'image"
                className="absolute bottom-3 right-3 p-2.5 rounded-lg bg-white/90 border border-slate-200 text-slate-700 hover:text-[#0F172A] cursor-pointer"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
            )}
          </div>
          {images.length > 1 && (
            <div className="flex gap-2.5 overflow-x-auto">
              {images.map((img, i) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => setActiveImageIdx(i)}
                  className={`w-20 h-16 rounded-lg overflow-hidden border shrink-0 cursor-pointer ${
                    i === activeImageIdx ? 'border-[#0F172A] ring-2 ring-[#0F172A]/20' : 'border-slate-200'
                  }`}
                >
                  <img src={img.image_url} alt={img.alt_text} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Module d'achat contigu droite */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span>{product.category_name}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">Réf. {selectedVariant?.sku || product.sku}</span>
            </div>
            <h1 className="mt-2 text-2xl sm:text-3xl font-bold text-[#0F172A]">{product.name}</h1>
            <div className="mt-4">
              <PriceDisplay price={effectivePrice} compareAt={product.compare_at_price_xof} size="lg" />
            </div>
          </div>

          <p className="text-sm text-slate-600 leading-relaxed">{product.description || product.short_description}</p>

          {product.variants && product.variants.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-700">Variante</p>
              <div className="flex flex-wrap gap-2">
                {product.variants.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setSelectedVariantId(v.id)}
                    className={`px-3.5 py-2 text-xs font-medium rounded-lg border cursor-pointer ${
                      selectedVariantId === v.id
                        ? 'border-[#0F172A] bg-[#0F172A] text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {v.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="text-sm font-medium">
            {inStock ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-700">
                <Check className="w-4 h-4" />
                En stock ({product.available_stock} unité{product.available_stock > 1 ? 's' : ''} disponible{product.available_stock > 1 ? 's' : ''})
              </span>
            ) : (
              <span className="text-red-700">Rupture de stock momentanée</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <div className="inline-flex items-center border border-slate-200 rounded-lg bg-slate-50">
              <button
                type="button"
                onClick={() => setQty((q) => Math.max(1, q - 1))}
                className="p-2.5 text-slate-700 hover:bg-slate-100 cursor-pointer"
                aria-label="Diminuer la quantité"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="px-4 text-sm font-mono font-semibold tabular-nums">{qty}</span>
              <button
                type="button"
                onClick={() => setQty((q) => Math.min(Math.max(1, product.available_stock), q + 1))}
                className="p-2.5 text-slate-700 hover:bg-slate-100 cursor-pointer"
                aria-label="Augmenter la quantité"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>

            <Button variant="primary" size="lg" disabled={!inStock} onClick={() => addToCart(false)} className="flex-1">
              <ShoppingBag className="w-4 h-4" />
              <span>Ajouter au panier</span>
            </Button>

            <Button variant="accent" size="lg" disabled={!inStock} onClick={() => addToCart(true)} className="flex-1">
              <span>Commander maintenant</span>
            </Button>

            <button
              type="button"
              onClick={() => toggleFavorite(product.id)}
              aria-label="Favori"
              className="p-3 rounded-lg border border-slate-200 text-slate-600 hover:text-amber-600 cursor-pointer"
            >
              <Heart className={`w-5 h-5 ${isFav ? 'fill-amber-600 text-amber-600' : ''}`} />
            </button>
          </div>

          <div className="pt-5 border-t border-slate-200 space-y-3 text-xs text-slate-600">
            <div className="flex items-center gap-2.5">
              <Banknote className="w-4 h-4 text-amber-600 shrink-0" />
              <span><strong>Paiement à la livraison uniquement</strong> : aucune carte bancaire demandée en ligne.</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Truck className="w-4 h-4 text-[#1E3A5F] shrink-0" />
              <span>Livraison rapide sous 24h à Abidjan et 48h–72h vers Bouaké, Yamoussoukro, San Pedro, Daloa, Korhogo et Gagnoa.</span>
            </div>
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-4 h-4 text-[#1E3A5F] shrink-0" />
              <span>Vérification du produit autorisée devant le livreur avant paiement.</span>
            </div>
          </div>
        </div>
      </div>

      {product.similar && product.similar.length > 0 && (
        <section className="space-y-6 pt-6 border-t border-slate-200">
          <h2 className="text-xl font-bold text-[#0F172A]">Produits similaires</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {product.similar.map((sim) => (
              <ProductCard key={sim.id} product={sim} />
            ))}
          </div>
        </section>
      )}

      <Modal open={zoomOpen} onClose={() => setZoomOpen(false)} title={product.name} maxWidth="max-w-3xl">
        {activeImage && (
          <img src={activeImage} alt={product.name} referrerPolicy="no-referrer" className="w-full rounded-lg object-contain max-h-[75vh]" />
        )}
      </Modal>
    </div>
  );
}
