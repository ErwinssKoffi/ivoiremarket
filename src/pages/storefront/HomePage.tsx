import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, LayoutGrid, SlidersHorizontal, Sparkles, Tag } from 'lucide-react';
import { apiRequest } from '../../services/api';
import type { Banner, Category, DeliveryZone, ProductPublic } from '../../types';
import { DEFAULT_SEO_DESCRIPTION, DEFAULT_SEO_TITLE, resolveAbsoluteUrl, usePageSEO } from '../../utils/seo';
import { CategoryCard } from '../../components/products/CategoryCard';
import { ProductCard } from '../../components/products/ProductCard';
import { Button, EmptyState, LoadingSkeleton } from '../../components/ui';
import { HeroBannerSlider } from '../../components/storefront/HeroBannerSlider';
import {
  DeliverySimulatorSection,
  GuaranteesWhatsAppSection,
  HowItWorksSection,
  VerifiedReviewsSection,
} from '../../components/storefront/HomeSections';
import { MotionCarousel } from '../../components/motion/MotionCarousel';
import {
  EASE_EDITORIAL,
  ScrollReveal,
  SPRING_SNAPPY,
  StaggerGrid,
  StaggerItem,
} from '../../components/motion/MotionPrimitives';

export function HomePage() {
  const [catalogView, setCatalogView] = useState<'carousel' | 'grid'>('carousel');

  const bannersQuery = useQuery({
    queryKey: ['public-banners'],
    queryFn: () => apiRequest<Banner[]>('/banners'),
  });
  const categoriesQuery = useQuery({
    queryKey: ['public-categories'],
    queryFn: () => apiRequest<Category[]>('/categories'),
  });
  const productsQuery = useQuery({
    queryKey: ['public-products-home'],
    queryFn: () => apiRequest<{ items: ProductPublic[] }>('/products?limit=12'),
  });
  const promoProductsQuery = useQuery({
    queryKey: ['public-products-promos'],
    queryFn: () => apiRequest<{ items: ProductPublic[] }>('/products?promo=true&limit=10'),
  });
  const featuredProductsQuery = useQuery({
    queryKey: ['public-products-featured'],
    queryFn: () => apiRequest<{ items: ProductPublic[] }>('/products?featured=true&limit=10'),
  });
  const zonesQuery = useQuery({
    queryKey: ['public-delivery-zones'],
    queryFn: () => apiRequest<DeliveryZone[]>('/delivery/zones'),
    staleTime: 5 * 60 * 1000,
  });
  const settingsQuery = useQuery({
    queryKey: ['public-store-settings'],
    queryFn: () => apiRequest<Record<string, string>>('/store/settings'),
    staleTime: 5 * 60 * 1000,
  });

  const banners = bannersQuery.data || [];
  const heroBanner = banners[0];
  const categories = categoriesQuery.data || [];
  const products = productsQuery.data?.items || [];
  const promoProducts = useMemo(() => {
    const raw = promoProductsQuery.data?.items || [];
    if (raw.length > 0) return raw;
    return products.filter(
      (p) => Boolean(p.promo_label) || (p.compare_at_price_xof !== null && p.compare_at_price_xof > p.sale_price_xof)
    );
  }, [promoProductsQuery.data, products]);

  const featuredProducts = useMemo(() => {
    const raw = featuredProductsQuery.data?.items || [];
    if (raw.length > 0) return raw;
    return products.filter((p) => Boolean(p.is_featured));
  }, [featuredProductsQuery.data, products]);

  const zones = zonesQuery.data || [];
  const settings = settingsQuery.data || {};

  const homeJsonLd = useMemo(
    () => ({
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: 'IvoireMarché',
      url: resolveAbsoluteUrl('/'),
      potentialAction: {
        '@type': 'SearchAction',
        target: `${resolveAbsoluteUrl('/recherche')}?q={search_term_string}`,
        'query-input': 'required name=search_term_string',
      },
    }),
    []
  );

  usePageSEO({
    title: DEFAULT_SEO_TITLE,
    description: DEFAULT_SEO_DESCRIPTION,
    canonicalPath: '/',
    ogImage: heroBanner?.image_url || null,
    jsonLd: homeJsonLd,
  });

  return (
    <div className="space-y-20">
      {/* 1. Hero Slider animé (slides, swipe, parallaxe Y, Ken Burns, barre de durée) */}
      <HeroBannerSlider banners={banners} />

      {/* 2. Comment ça marche (4 étapes COD claires) */}
      <HowItWorksSection />

      {/* 3. Nos cinq univers produits — Carrousel interactif */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <ScrollReveal>
          {categoriesQuery.isLoading ? (
            <LoadingSkeleton rows={3} />
          ) : (
            <MotionCarousel
              items={categories}
              getKey={(cat) => cat.id}
              ariaLabel="Nos cinq univers produits"
              itemClassName="w-[82%] sm:w-[46%] md:w-[31%] lg:w-[22.5%] xl:w-[calc(20%-1rem)]"
              headerLeft={
                <div>
                  <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0F172A]">
                    Nos cinq univers produits
                  </h2>
                  <p className="mt-1 text-sm text-slate-600">
                    Des équipements sélectionnés et contrôlés pour le quotidien en Côte d’Ivoire.
                  </p>
                </div>
              }
              headerRightExtra={
                <Link
                  to="/categories"
                  className="inline-flex items-center gap-1 text-sm font-semibold text-amber-700 hover:text-amber-800 whitespace-nowrap"
                >
                  <span>Tout voir</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              }
              renderItem={(cat) => <CategoryCard category={cat} />}
            />
          )}
        </ScrollReveal>
      </section>

      {/* 4. Offres du moment / Promotions actives (économie réelle en FCFA) */}
      <section
        aria-labelledby="promos-heading"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8"
      >
        <ScrollReveal>
          <div className="rounded-2xl bg-gradient-to-br from-amber-50/90 via-white to-orange-50/50 border border-amber-200/80 p-6 sm:p-8 elevation-card">
            {promoProductsQuery.isLoading ? (
              <LoadingSkeleton rows={3} />
            ) : promoProducts.length > 0 ? (
              <MotionCarousel
                items={promoProducts}
                getKey={(p) => `promo-${p.id}`}
                ariaLabel="Offres du moment et promotions"
                autoplayMs={5500}
                itemClassName="w-[84%] sm:w-[47%] lg:w-[calc(25%-1rem)]"
                headerLeft={
                  <div>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-600 text-white text-[11px] font-bold uppercase tracking-wide shadow-xs">
                      <Tag className="w-3 h-3" />
                      <span>Offres du moment</span>
                    </span>
                    <h2 id="promos-heading" className="mt-2.5 text-2xl sm:text-3xl font-bold tracking-tight text-[#0F172A]">
                      Promotions actives en FCFA
                    </h2>
                    <p className="mt-1 text-sm text-slate-600">
                      Remises vérifiées côté serveur — ancien prix barré et économie réelle affichés.
                    </p>
                  </div>
                }
                headerRightExtra={
                  <Link
                    to="/boutique"
                    className="inline-flex items-center gap-1 text-sm font-semibold text-amber-800 hover:text-amber-900 whitespace-nowrap"
                  >
                    <span>Toutes les offres</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                }
                renderItem={(product) => <ProductCard product={product} highlightPromo />}
              />
            ) : (
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div className="space-y-2 max-w-2xl">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-100 border border-amber-200 text-amber-800 text-[11px] font-bold uppercase tracking-wide">
                    <Tag className="w-3 h-3" />
                    <span>Offres du moment</span>
                  </span>
                  <h2 id="promos-heading" className="text-xl sm:text-2xl font-bold text-[#0F172A]">
                    Promotions actives en préparation
                  </h2>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Dès qu’une campagne promotionnelle est activée en base sur un produit publié en stock,
                    l’ancien prix barré et l’économie exacte en FCFA s’affichent automatiquement ici.
                  </p>
                </div>
                <Link to="/boutique" className="shrink-0">
                  <Button variant="accent">
                    <span>Voir la boutique</span>
                    <ArrowRight className="w-4 h-4" />
                  </Button>
                </Link>
              </div>
            )}
          </div>
        </ScrollReveal>
      </section>

      {/* 5. Produits vedettes — Carrousel dédié */}
      <section aria-labelledby="featured-heading" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <ScrollReveal>
          {featuredProductsQuery.isLoading ? (
            <LoadingSkeleton rows={3} />
          ) : featuredProducts.length > 0 ? (
            <MotionCarousel
              items={featuredProducts}
              getKey={(p) => `feat-${p.id}`}
              ariaLabel="Produits vedettes"
              itemClassName="w-[84%] sm:w-[47%] lg:w-[calc(25%-1rem)]"
              headerLeft={
                <div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#1E3A5F]">
                    <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                    <span>Sélection de l’équipe</span>
                  </span>
                  <h2 id="featured-heading" className="mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight text-[#0F172A]">
                    Produits vedettes
                  </h2>
                  <p className="mt-1 text-sm text-slate-600">
                    Nos références les plus demandées à Abidjan, prêtes pour livraison express.
                  </p>
                </div>
              }
              headerRightExtra={
                <Link
                  to="/boutique?sort=popular"
                  className="inline-flex items-center gap-1 text-sm font-semibold text-amber-700 hover:text-amber-800 whitespace-nowrap"
                >
                  <span>Explorer</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              }
              renderItem={(product) => <ProductCard product={product} />}
            />
          ) : (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6 elevation-card">
              <div className="space-y-1.5 max-w-2xl">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#1E3A5F]">
                  <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                  <span>Sélection de l’équipe</span>
                </span>
                <h2 id="featured-heading" className="text-xl sm:text-2xl font-bold text-[#0F172A]">
                  Produits vedettes bientôt disponibles
                </h2>
                <p className="text-sm text-slate-600">
                  Nos meilleures références sont sélectionnées après réception de stock et contrôle qualité à Abidjan.
                </p>
              </div>
              <Link to="/categories" className="shrink-0">
                <Button variant="secondary">Découvrir les 5 univers</Button>
              </Link>
            </div>
          )}
        </ScrollReveal>
      </section>

      {/* 6. Catalogue disponible — Bascule Carrousel ↔ Grille */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <ScrollReveal>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
            <div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0F172A]">
                Catalogue disponible
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Produits vérifiés, en stock à Abidjan et prêts pour expédition immédiate.
              </p>
            </div>

            <div className="flex items-center gap-3 self-start sm:self-end">
              {products.length > 0 && (
                <div className="inline-flex p-1 rounded-lg bg-slate-100 border border-slate-200">
                  {(
                    [
                      { id: 'carousel', label: 'Carrousel', icon: SlidersHorizontal },
                      { id: 'grid', label: 'Grille', icon: LayoutGrid },
                    ] as const
                  ).map((mode) => {
                    const Icon = mode.icon;
                    const active = catalogView === mode.id;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => setCatalogView(mode.id)}
                        className={`relative px-2.5 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                          active ? 'text-[#0F172A]' : 'text-slate-500 hover:text-[#0F172A]'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="catalog-view-pill"
                            transition={SPRING_SNAPPY}
                            className="absolute inset-0 rounded-md bg-white shadow-xs border border-slate-200/80"
                          />
                        )}
                        <Icon className="w-3.5 h-3.5 relative z-10" />
                        <span className="relative z-10">{mode.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              <Link
                to="/boutique"
                className="inline-flex items-center gap-1 text-sm font-semibold text-amber-700 hover:text-amber-800 whitespace-nowrap"
              >
                <span>Voir la boutique</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>

          {productsQuery.isLoading ? (
            <LoadingSkeleton rows={4} />
          ) : products.length === 0 ? (
            <EmptyState
              title="Catalogue en cours de validation qualité"
              description="Nos produits sont en cours de contrôle qualité et de mise en stock à Abidjan avant leur ouverture à la vente."
              action={
                <a href="#simulateur-livraison">
                  <Button variant="secondary">Simuler mon tarif de livraison</Button>
                </a>
              }
            />
          ) : (
            <AnimatePresence mode="wait">
              {catalogView === 'carousel' ? (
                <motion.div
                  key="view-carousel"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.28, ease: EASE_EDITORIAL }}
                >
                  <MotionCarousel
                    items={products}
                    getKey={(p) => p.id}
                    ariaLabel="Catalogue disponible"
                    controlsPosition="overlay"
                    itemClassName="w-[84%] sm:w-[47%] lg:w-[calc(25%-1rem)]"
                    renderItem={(product) => <ProductCard product={product} />}
                  />
                </motion.div>
              ) : (
                <motion.div
                  key="view-grid"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.28, ease: EASE_EDITORIAL }}
                >
                  <StaggerGrid className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6" stagger={0.05}>
                    {products.map((product) => (
                      <StaggerItem key={product.id}>
                        <ProductCard product={product} />
                      </StaggerItem>
                    ))}
                  </StaggerGrid>
                </motion.div>
              )}
            </AnimatePresence>
          )}
        </ScrollReveal>
      </section>

      {/* 7. Simulateur & aperçu des zones de livraison (Abidjan 24h vs Intérieur 48-72h) */}
      <DeliverySimulatorSection zones={zones} isLoading={zonesQuery.isLoading} />

      {/* 8. Garanties 48h & contact direct WhatsApp */}
      <GuaranteesWhatsAppSection
        whatsappPhone={settings.whatsapp}
        displayPhone={settings.phone}
        address={settings.address}
      />

      {/* 9. Avis clients vérifiés (post-livraison uniquement — zéro faux avis) */}
      <VerifiedReviewsSection reviews={[]} />
    </div>
  );
}
