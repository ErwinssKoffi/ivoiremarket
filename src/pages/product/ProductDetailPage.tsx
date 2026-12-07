import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion, type PanInfo } from 'motion/react';
import {
  Banknote,
  Check,
  ChevronLeft,
  ChevronRight,
  Heart,
  History,
  MessageCircle,
  Minus,
  Plus,
  RefreshCcw,
  ShieldCheck,
  ShoppingBag,
  Tag,
  Truck,
  ZoomIn,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest } from '../../services/api';
import type { ProductPublic } from '../../types';
import { useCartStore } from '../../stores/cartStore';
import { formatXOF } from '../../utils/format';
import { buildWhatsAppUrl, computeSavings } from '../../utils/whatsapp';
import { DEFAULT_SEO_DESCRIPTION, resolveAbsoluteUrl, usePageSEO } from '../../utils/seo';
import { Button, ErrorState, LoadingSkeleton, Modal, PriceDisplay } from '../../components/ui';
import { ProductCard } from '../../components/products/ProductCard';
import { DeliveryEstimator } from '../../components/storefront/DeliveryEstimator';
import { MotionCarousel } from '../../components/motion/MotionCarousel';
import { EASE_EDITORIAL, ScrollReveal } from '../../components/motion/MotionPrimitives';

const galleryVariants = {
  enter: (dir: number) => ({ opacity: 0, x: dir > 0 ? 44 : -44, scale: 1.02 }),
  center: {
    opacity: 1,
    x: 0,
    scale: 1,
    transition: { duration: 0.34, ease: EASE_EDITORIAL },
  },
  exit: (dir: number) => ({
    opacity: 0,
    x: dir > 0 ? -36 : 36,
    transition: { duration: 0.24, ease: EASE_EDITORIAL },
  }),
};

export function ProductDetailPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const [qty, setQty] = useState(1);
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);
  const [[activeImageIdx, slideDir], setImageSlide] = useState<[number, number]>([0, 1]);
  const [zoomOpen, setZoomOpen] = useState(false);

  const { addItem, favorites, toggleFavorite, setDrawerOpen, recentlyViewed, recordViewedProduct } =
    useCartStore();

  useEffect(() => {
    setQty(1);
    setSelectedVariantId(null);
    setImageSlide([0, 1]);
  }, [slug]);

  const { data: product, isLoading, isError, refetch } = useQuery({
    queryKey: ['public-product', slug],
    queryFn: () => apiRequest<ProductPublic>(`/products/${slug}`),
    enabled: Boolean(slug),
  });

  const settingsQuery = useQuery({
    queryKey: ['public-store-settings'],
    queryFn: () => apiRequest<Record<string, string>>('/store/settings'),
    staleTime: 5 * 60 * 1000,
  });

  useEffect(() => {
    if (!product) return;
    const primaryImg = product.images?.[0]?.image_url || product.image_url || null;
    recordViewedProduct({
      id: product.id,
      slug: product.slug,
      sku: product.sku,
      name: product.name,
      category_name: product.category_name,
      category_slug: product.category_slug,
      sale_price_xof: product.sale_price_xof,
      compare_at_price_xof: product.compare_at_price_xof,
      promo_label: product.promo_label,
      available_stock: product.available_stock,
      image_url: primaryImg,
    });
  }, [product, recordViewedProduct]);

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

  const otherRecentlyViewed = useMemo<ProductPublic[]>(() => {
    if (!product) return [];
    return recentlyViewed
      .filter((r) => r.id !== product.id)
      .map((r) => ({
        id: r.id,
        category_id: '',
        category_name: r.category_name,
        category_slug: r.category_slug,
        sku: r.sku,
        slug: r.slug,
        name: r.name,
        short_description: '',
        sale_price_xof: r.sale_price_xof,
        compare_at_price_xof: r.compare_at_price_xof,
        promo_label: r.promo_label,
        is_featured: 0,
        available_stock: r.available_stock,
        image_url: r.image_url,
      }));
  }, [recentlyViewed, product]);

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

  const safeImgIdx = images.length > 0 ? activeImageIdx % images.length : 0;
  const activeImage = images[safeImgIdx]?.image_url || null;
  const selectedVariant = product.variants?.find((v) => v.id === selectedVariantId) || null;
  const effectivePrice =
    selectedVariant?.sale_price_xof && selectedVariant.sale_price_xof > 0
      ? selectedVariant.sale_price_xof
      : product.sale_price_xof;
  const lineSubtotal = effectivePrice * qty;
  const savings = computeSavings(effectivePrice, product.compare_at_price_xof);
  const inStock = product.available_stock > 0;
  const isFav = favorites.includes(product.id);
  const activeSku = selectedVariant?.sku || product.sku;

  const whatsappUrl = buildWhatsAppUrl(
    settingsQuery.data?.whatsapp || settingsQuery.data?.phone,
    `Bonjour IvoireMarché, j’ai une question sur « ${product.name} »${
      selectedVariant ? ` (${selectedVariant.name})` : ''
    } — Réf. ${activeSku} (${formatXOF(effectivePrice)}).`
  );

  const stepImage = (delta: number) => {
    if (images.length <= 1) return;
    setImageSlide(([prev]) => [(prev + delta + images.length) % images.length, delta >= 0 ? 1 : -1]);
  };

  const handleGalleryDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (images.length <= 1) return;
    if (info.offset.x < -50 || info.velocity.x < -350) stepImage(1);
    else if (info.offset.x > 50 || info.velocity.x > 350) stepImage(-1);
  };

  const addToCart = (redirectCheckout: boolean) => {
    if (!inStock) return;
    addItem(
      {
        productId: product.id,
        variantId: selectedVariant?.id || null,
        variantName: selectedVariant?.name || null,
        slug: product.slug,
        name: product.name,
        sku: activeSku,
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
    <>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-28 lg:py-10 space-y-16">
        <nav aria-label="Fil d'Ariane" className="text-xs text-slate-500 flex items-center gap-2">
          <Link to="/" className="hover:text-[#0F172A] transition-colors">Accueil</Link>
          <span>/</span>
          <Link to={`/categorie/${product.category_slug}`} className="hover:text-[#0F172A] transition-colors">
            {product.category_name}
          </Link>
          <span>/</span>
          <span className="text-[#0F172A] font-medium truncate">{product.name}</span>
        </nav>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
          {/* Galerie slider animée à gauche */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.48, ease: EASE_EDITORIAL }}
            className="lg:col-span-6 space-y-3 lg:sticky lg:top-24"
          >
            <motion.div
              drag={images.length > 1 ? 'x' : false}
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.16}
              onDragEnd={handleGalleryDragEnd}
              className="relative aspect-[4/3] rounded-2xl bg-white border border-slate-200 overflow-hidden elevation-card"
            >
              {activeImage ? (
                <AnimatePresence mode="wait" custom={slideDir}>
                  <motion.img
                    key={images[safeImgIdx].id}
                    src={activeImage}
                    alt={images[safeImgIdx].alt_text || product.name}
                    referrerPolicy="no-referrer"
                    custom={slideDir}
                    variants={galleryVariants}
                    initial="enter"
                    animate="center"
                    exit="exit"
                    draggable={false}
                    className="w-full h-full object-cover select-none"
                  />
                </AnimatePresence>
              ) : (
                <div className="w-full h-full flex items-center justify-center text-slate-400">
                  Image indisponible
                </div>
              )}

              {savings && (
                <span className="absolute top-3 left-3 inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-amber-600 text-white text-xs font-bold shadow-md tabular-nums">
                  <Tag className="w-3.5 h-3.5" />
                  <span>−{savings.percent}%</span>
                </span>
              )}

              {images.length > 1 && (
                <>
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.08 }}
                    whileTap={{ scale: 0.92 }}
                    onClick={() => stepImage(-1)}
                    aria-label="Image précédente"
                    className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/90 backdrop-blur border border-slate-200 elevation-floating flex items-center justify-center text-[#0F172A] cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </motion.button>
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.08 }}
                    whileTap={{ scale: 0.92 }}
                    onClick={() => stepImage(1)}
                    aria-label="Image suivante"
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/90 backdrop-blur border border-slate-200 elevation-floating flex items-center justify-center text-[#0F172A] cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </motion.button>
                  <span className="absolute bottom-3 left-3 px-2.5 py-1 rounded-md bg-slate-950/70 backdrop-blur text-white text-[11px] font-mono tabular-nums">
                    {safeImgIdx + 1} / {images.length}
                  </span>
                </>
              )}

              {activeImage && (
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.08 }}
                  whileTap={{ scale: 0.92 }}
                  onClick={() => setZoomOpen(true)}
                  aria-label="Agrandir l'image"
                  className="absolute bottom-3 right-3 p-2.5 rounded-lg bg-white/92 backdrop-blur border border-slate-200 text-slate-700 hover:text-[#0F172A] shadow-sm cursor-pointer"
                >
                  <ZoomIn className="w-4 h-4" />
                </motion.button>
              )}
            </motion.div>

            {images.length > 1 && (
              <div className="flex gap-2.5 overflow-x-auto no-scrollbar py-1">
                {images.map((img, i) => (
                  <motion.button
                    key={img.id}
                    type="button"
                    whileHover={{ y: -2, scale: 1.04 }}
                    whileTap={{ scale: 0.96 }}
                    onClick={() => setImageSlide([i, i >= safeImgIdx ? 1 : -1])}
                    className={`w-20 h-16 rounded-lg overflow-hidden border shrink-0 cursor-pointer transition-all ${
                      i === safeImgIdx
                        ? 'border-amber-600 ring-2 ring-amber-500/30 shadow-sm'
                        : 'border-slate-200 opacity-80 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={img.image_url}
                      alt={img.alt_text}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </motion.button>
                ))}
              </div>
            )}
          </motion.div>

          {/* Module d'achat contigu droite */}
          <motion.div
            initial={{ opacity: 0, y: 22 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.52, delay: 0.06, ease: EASE_EDITORIAL }}
            className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6 elevation-card"
          >
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span>{product.category_name}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">Réf. {activeSku}</span>
                {product.promo_label && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 font-semibold">
                    {product.promo_label}
                  </span>
                )}
              </div>
              <h1 className="mt-2 text-2xl sm:text-3xl font-bold text-[#0F172A] leading-tight">
                {product.name}
              </h1>
              <div className="mt-4">
                <PriceDisplay
                  price={effectivePrice}
                  compareAt={product.compare_at_price_xof}
                  size="lg"
                  showSavings
                />
              </div>
            </div>

            <p className="text-sm text-slate-600 leading-relaxed">
              {product.description || product.short_description}
            </p>

            {product.variants && product.variants.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-700">Variante</p>
                <div className="flex flex-wrap gap-2">
                  {product.variants.map((v) => (
                    <motion.button
                      key={v.id}
                      type="button"
                      whileHover={{ y: -1, scale: 1.02 }}
                      whileTap={{ scale: 0.96 }}
                      onClick={() => setSelectedVariantId(v.id)}
                      className={`px-3.5 py-2 text-xs font-medium rounded-lg border cursor-pointer transition-colors ${
                        selectedVariantId === v.id
                          ? 'border-[#0F172A] bg-[#0F172A] text-white shadow-xs'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:border-slate-300'
                      }`}
                    >
                      {v.name}
                    </motion.button>
                  ))}
                </div>
              </div>
            )}

            <div className="text-sm font-medium">
              {inStock ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full text-xs font-semibold">
                  <Check className="w-3.5 h-3.5" />
                  En stock ({product.available_stock} unité{product.available_stock > 1 ? 's' : ''} disponible
                  {product.available_stock > 1 ? 's' : ''})
                </span>
              ) : (
                <span className="inline-flex items-center text-red-700 bg-red-50 border border-red-200 px-3 py-1 rounded-full text-xs font-semibold">
                  Rupture de stock momentanée
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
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

              <Button
                variant="primary"
                size="lg"
                disabled={!inStock}
                onClick={() => addToCart(false)}
                className="flex-1"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>Ajouter au panier</span>
              </Button>

              <Button
                variant="accent"
                size="lg"
                disabled={!inStock}
                onClick={() => addToCart(true)}
                className="flex-1 shadow-sm hover:shadow-md hover:shadow-amber-600/20"
              >
                <span>Commander maintenant</span>
              </Button>

              <motion.button
                type="button"
                whileHover={{ scale: 1.07 }}
                whileTap={{ scale: 0.85 }}
                onClick={() => toggleFavorite(product.id)}
                aria-label="Favori"
                className="p-3 rounded-lg border border-slate-200 text-slate-600 hover:text-amber-600 hover:border-amber-200 cursor-pointer"
              >
                <Heart className={`w-5 h-5 ${isFav ? 'fill-amber-600 text-amber-600' : ''}`} />
              </motion.button>
            </div>

            {/* Accès direct WhatsApp pour question produit */}
            <motion.a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              whileHover={{ y: -2, scale: 1.01 }}
              whileTap={{ scale: 0.985 }}
              transition={{ duration: 0.2 }}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50/80 hover:bg-emerald-100/80 text-emerald-900 text-sm font-semibold transition-colors"
            >
              <MessageCircle className="w-4 h-4 text-emerald-700" />
              <span>Question sur WhatsApp</span>
            </motion.a>

            {/* Estimateur de livraison intégré directement sur la fiche produit */}
            <DeliveryEstimator
              variant="card"
              subtotalXof={lineSubtotal}
              idPrefix="product"
            />

            <div className="pt-5 border-t border-slate-200 space-y-3 text-xs text-slate-600">
              <div className="flex items-center gap-2.5">
                <Banknote className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  <strong>Paiement à la livraison uniquement</strong> : aucune carte bancaire demandée en ligne.
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                <Truck className="w-4 h-4 text-[#1E3A5F] shrink-0" />
                <span>
                  Livraison rapide sous 24h à Abidjan et 48h–72h vers Bouaké, Yamoussoukro, San Pedro, Daloa, Korhogo et Gagnoa.
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#1E3A5F] shrink-0" />
                <span>Vérification du produit autorisée devant le livreur avant paiement.</span>
              </div>
              <div className="flex items-center gap-2.5">
                <RefreshCcw className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>Échange ou retour sous 48h en cas de défaut ou de non-conformité.</span>
              </div>
            </div>
          </motion.div>
        </div>

        {/* Carrousel produits similaires */}
        {product.similar && product.similar.length > 0 && (
          <ScrollReveal className="pt-8 border-t border-slate-200">
            <MotionCarousel
              items={product.similar}
              getKey={(sim) => sim.id}
              ariaLabel="Produits similaires"
              itemClassName="w-[82%] sm:w-[47%] lg:w-[calc(25%-1rem)]"
              headerLeft={
                <div>
                  <h2 className="text-xl sm:text-2xl font-bold text-[#0F172A]">Produits similaires</h2>
                  <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                    Dans le même univers {product.category_name}.
                  </p>
                </div>
              }
              renderItem={(sim) => <ProductCard product={sim} />}
            />
          </ScrollReveal>
        )}

        {/* Carrousel produits récemment consultés */}
        {otherRecentlyViewed.length > 0 && (
          <ScrollReveal className="pt-8 border-t border-slate-200">
            <MotionCarousel
              items={otherRecentlyViewed}
              getKey={(item) => `recent-${item.id}`}
              ariaLabel="Produits récemment consultés"
              itemClassName="w-[82%] sm:w-[47%] lg:w-[calc(25%-1rem)]"
              headerLeft={
                <div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <History className="w-3.5 h-3.5 text-amber-600" />
                    <span>Historique de navigation</span>
                  </span>
                  <h2 className="mt-1 text-xl sm:text-2xl font-bold text-[#0F172A]">
                    Récemment consultés
                  </h2>
                </div>
              }
              renderItem={(item) => <ProductCard product={item} />}
            />
          </ScrollReveal>
        )}

        <Modal open={zoomOpen} onClose={() => setZoomOpen(false)} title={product.name} maxWidth="max-w-3xl">
          {activeImage && (
            <img
              src={activeImage}
              alt={product.name}
              referrerPolicy="no-referrer"
              className="w-full rounded-lg object-contain max-h-[75vh]"
            />
          )}
        </Modal>
      </div>

      {/* Barre d'achat collante (sticky) mobile-first */}
      <motion.div
        data-testid="mobile-sticky-buy-bar"
        initial={{ y: 96, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.36, delay: 0.15, ease: EASE_EDITORIAL }}
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-[0_-10px_30px_-8px_rgba(15,23,42,0.18)] px-3.5 pt-2.5 pb-safe"
      >
        <div className="max-w-xl mx-auto flex items-center gap-2.5">
          <div className="min-w-0 pr-1">
            <p className="font-mono text-base font-bold text-[#0F172A] tabular-nums leading-tight truncate">
              {formatXOF(lineSubtotal)}
            </p>
            <p className="text-[10px] text-slate-500 truncate">
              {savings
                ? `−${formatXOF(savings.amountXof * qty)} · COD`
                : qty > 1
                ? `${qty} articles · COD`
                : 'Paiement à la livraison'}
            </p>
          </div>

          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Question sur WhatsApp"
            className="inline-flex items-center justify-center gap-1.5 px-3 min-h-[44px] rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-800 text-xs font-semibold shrink-0 active:scale-95 transition-transform"
          >
            <MessageCircle className="w-4 h-4" />
            <span className="hidden xs:inline">WhatsApp</span>
          </a>

          <Button
            variant="accent"
            size="md"
            disabled={!inStock}
            onClick={() => addToCart(true)}
            className="flex-1 min-h-[44px] rounded-xl text-xs sm:text-sm font-semibold shadow-sm"
          >
            <span>{inStock ? 'Commander maintenant' : 'Rupture'}</span>
          </Button>
        </div>
      </motion.div>
    </>
  );
}
