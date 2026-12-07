import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowRight, Banknote, CheckCircle2, ShieldCheck, Truck } from 'lucide-react';
import { apiRequest } from '../../services/api';
import type { Banner, Category, ProductPublic } from '../../types';
import { DEFAULT_SEO_DESCRIPTION, DEFAULT_SEO_TITLE, resolveAbsoluteUrl, usePageSEO } from '../../utils/seo';
import { CategoryCard } from '../../components/products/CategoryCard';
import { ProductCard } from '../../components/products/ProductCard';
import { Button, EmptyState, LoadingSkeleton } from '../../components/ui';

export function HomePage() {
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
    queryFn: () => apiRequest<{ items: ProductPublic[] }>('/products?limit=8'),
  });

  const heroBanner = bannersQuery.data?.[0];
  const categories = categoriesQuery.data || [];
  const products = productsQuery.data?.items || [];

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
    <div className="space-y-16">
      {/* 1. Hero Section — Split 2-col balanced with 16:9 imagery */}
      <section className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            <div className="lg:col-span-5 flex flex-col justify-center space-y-6">
              <p className="text-xs font-medium text-amber-700 tracking-wide">
                Abidjan & Côte d’Ivoire · Paiement à la livraison
              </p>
              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-[#0F172A] leading-[1.12] [text-wrap:balance]">
                {heroBanner?.title || 'Équipements essentiels livrés chez vous en Côte d’Ivoire'}
              </h1>
              <p className="text-base text-slate-600 leading-relaxed max-w-lg">
                {heroBanner?.subtitle ||
                  'Commandez sans création de compte. Vérifiez votre article à la réception et réglez en espèces directement au livreur.'}
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Link to={heroBanner?.target_url || '/boutique'}>
                  <Button variant="accent" size="lg">
                    <span>Explorer le catalogue</span>
                    <ArrowRight className="w-4 h-4" />
                  </Button>
                </Link>
                <Link to="/suivi-commande">
                  <Button variant="secondary" size="lg">
                    Suivre une commande
                  </Button>
                </Link>
              </div>
            </div>

            <div className="lg:col-span-7">
              <div className="relative h-full min-h-[260px] lg:min-h-[420px] rounded-xl overflow-hidden bg-slate-100 border border-slate-200">
                <img
                  src={heroBanner?.image_url || '/src/assets/images/hero_abidjan_marketplace_1796663550558.jpg'}
                  alt="Sélection IvoireMarché"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>

          {/* 4-column trust strip below hero split */}
          <div className="mt-10 pt-8 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="flex items-start gap-3">
              <Banknote className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-[#0F172A]">Paiement à la livraison</p>
                <p className="text-xs text-slate-500 mt-0.5">Réglez en FCFA uniquement à la réception.</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Truck className="w-5 h-5 text-[#1E3A5F] shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-[#0F172A]">Abidjan 24h · National 48-72h</p>
                <p className="text-xs text-slate-500 mt-0.5">20 communes et villes desservies.</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-[#1E3A5F] shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-[#0F172A]">Commande sans inscription</p>
                <p className="text-xs text-slate-500 mt-0.5">Nom, téléphone et commune suffisent.</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-[#1E3A5F] shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-[#0F172A]">Contrôle qualité vérifié</p>
                <p className="text-xs text-slate-500 mt-0.5">Chaque référence est testée avant publication.</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Categories Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-end justify-between gap-4 mb-6">
          <div>
            <h2 className="text-2xl font-bold text-[#0F172A]">Nos cinq univers produits</h2>
            <p className="mt-1 text-sm text-slate-600">Des équipements sélectionnés pour le quotidien en Côte d’Ivoire.</p>
          </div>
          <Link to="/categories" className="text-sm font-medium text-amber-700 hover:text-amber-800 whitespace-nowrap">
            Tout voir →
          </Link>
        </div>
        {categoriesQuery.isLoading ? (
          <LoadingSkeleton rows={3} />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-5">
            {categories.map((cat) => (
              <CategoryCard key={cat.id} category={cat} />
            ))}
          </div>
        )}
      </section>

      {/* 3. Published Products Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-end justify-between gap-4 mb-6">
          <div>
            <h2 className="text-2xl font-bold text-[#0F172A]">Catalogue disponible</h2>
            <p className="mt-1 text-sm text-slate-600">
              Produits vérifiés, en stock à Abidjan et prêts pour expédition immédiate.
            </p>
          </div>
          <Link to="/boutique" className="text-sm font-medium text-amber-700 hover:text-amber-800 whitespace-nowrap">
            Voir la boutique →
          </Link>
        </div>

        {productsQuery.isLoading ? (
          <LoadingSkeleton rows={4} />
        ) : products.length === 0 ? (
          <EmptyState
            title="Catalogue en cours de validation qualité"
            description="Nos produits sont en cours de contrôle qualité et de mise en stock à Abidjan avant leur ouverture à la vente."
            action={
              <Link to="/livraison">
                <Button variant="secondary">Consulter nos zones de livraison</Button>
              </Link>
            }
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
