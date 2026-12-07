import { useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { apiRequest } from '../../services/api';
import type { Category, ProductPublic } from '../../types';
import { resolveAbsoluteUrl, usePageSEO } from '../../utils/seo';
import { ProductCard } from '../../components/products/ProductCard';
import { Button, EmptyState, ErrorState, LoadingSkeleton, PageHeader } from '../../components/ui';

export function ShopPage() {
  const { slug: routeCategory } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const [q, setQ] = useState(searchParams.get('q') || '');
  const [selectedCat, setSelectedCat] = useState(routeCategory || searchParams.get('category') || '');
  const [sort, setSort] = useState(searchParams.get('sort') || 'newest');
  const [inStockOnly, setInStockOnly] = useState(searchParams.get('in_stock') === 'true');
  const [page, setPage] = useState(1);

  const activeCategorySlug = routeCategory || selectedCat;

  const categoriesQuery = useQuery({
    queryKey: ['public-categories'],
    queryFn: () => apiRequest<Category[]>('/categories'),
  });

  const productsQuery = useQuery({
    queryKey: ['public-products', activeCategorySlug, q, sort, inStockOnly, page],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (activeCategorySlug) qs.set('category', activeCategorySlug);
      if (q.trim()) qs.set('q', q.trim());
      if (sort) qs.set('sort', sort);
      if (inStockOnly) qs.set('in_stock', 'true');
      qs.set('page', String(page));
      qs.set('limit', '12');
      return apiRequest<{
        items: ProductPublic[];
        pagination: { page: number; total: number; total_pages: number };
      }>(`/products?${qs.toString()}`);
    },
  });

  const categories = categoriesQuery.data || [];
  const currentCatObj = categories.find((c) => c.slug === activeCategorySlug);
  const items = productsQuery.data?.items || [];
  const pagination = productsQuery.data?.pagination;

  const seoConfig = useMemo(() => {
    const isCatPage = Boolean(currentCatObj);
    const title = isCatPage
      ? `${currentCatObj!.name} — Livraison Côte d'Ivoire | IvoireMarché`
      : q.trim()
      ? `Recherche "${q.trim()}" — Boutique IvoireMarché`
      : "Boutique — Tous nos produits livrés en Côte d'Ivoire | IvoireMarché";
    const description = isCatPage
      ? currentCatObj!.description ||
        `Découvrez notre sélection ${currentCatObj!.name} livrée à Abidjan et en Côte d'Ivoire avec paiement à la livraison.`
      : "Parcourez tous les articles disponibles sur IvoireMarché. Prix en FCFA, livraison rapide à Abidjan et paiement en espèces à la livraison.";
    const canonicalPath = routeCategory ? `/categorie/${routeCategory}` : '/boutique';

    const collectionLd: Record<string, unknown> = {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: isCatPage ? currentCatObj!.name : 'Boutique IvoireMarché',
      description,
      url: resolveAbsoluteUrl(canonicalPath),
      mainEntity: {
        '@type': 'ItemList',
        numberOfItems: items.length,
        itemListElement: items.map((p, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          item: {
            '@type': 'Product',
            name: p.name,
            sku: p.sku,
            url: resolveAbsoluteUrl(`/produit/${p.slug}`),
            ...(p.image_url ? { image: resolveAbsoluteUrl(p.image_url) } : {}),
            offers: {
              '@type': 'Offer',
              priceCurrency: 'XOF',
              price: Math.round(p.sale_price_xof),
              availability:
                p.available_stock > 0
                  ? 'https://schema.org/InStock'
                  : 'https://schema.org/OutOfStock',
            },
          },
        })),
      },
    };

    return {
      title,
      description,
      canonicalPath,
      ogImage: currentCatObj?.image_url || null,
      jsonLd: collectionLd,
    };
  }, [currentCatObj, q, routeCategory, items]);

  usePageSEO(seoConfig);

  const applyFilter = (catSlug: string) => {
    setSelectedCat(catSlug);
    setPage(1);
    const next = new URLSearchParams(searchParams);
    if (catSlug) next.set('category', catSlug);
    else next.delete('category');
    setSearchParams(next, { replace: true });
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <PageHeader
        title={currentCatObj ? currentCatObj.name : 'Boutique'}
        subtitle={
          currentCatObj
            ? currentCatObj.description
            : 'Parcourez les articles disponibles et commandez avec paiement à la livraison.'
        }
      />

      {/* Filtres & Tri */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              placeholder="Rechercher par nom, SKU ou mot-clé..."
              className="w-full pl-10 pr-3.5 py-2 rounded-lg border border-slate-200 text-sm focus:border-[#0F172A] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={inStockOnly}
                onChange={(e) => {
                  setInStockOnly(e.target.checked);
                  setPage(1);
                }}
                className="rounded border-slate-300 text-[#0F172A]"
              />
              <span>En stock uniquement</span>
            </label>

            <select
              value={sort}
              onChange={(e) => {
                setSort(e.target.value);
                setPage(1);
              }}
              aria-label="Trier les produits"
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white focus:border-[#0F172A] focus:outline-none"
            >
              <option value="newest">Nouveautés</option>
              <option value="popular">Popularité réelle</option>
              <option value="price_asc">Prix croissant</option>
              <option value="price_desc">Prix décroissant</option>
            </select>
          </div>
        </div>

        {!routeCategory && (
          <div className="flex items-center gap-1.5 flex-wrap pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => applyFilter('')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                !activeCategorySlug ? 'bg-[#0F172A] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Toutes les catégories
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => applyFilter(cat.slug)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                  activeCategorySlug === cat.slug
                    ? 'bg-[#0F172A] text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {productsQuery.isLoading ? (
        <LoadingSkeleton rows={6} />
      ) : productsQuery.isError ? (
        <ErrorState message="Impossible de charger le catalogue." onRetry={() => productsQuery.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState
          title="Aucun produit publié ne correspond"
          description="Aucun article publié ne correspond à vos critères actuels. Les références en cours d'approvisionnement restent en brouillon tant que leur qualité et leur stock ne sont pas validés."
          action={
            <Button
              variant="secondary"
              onClick={() => {
                setQ('');
                setInStockOnly(false);
                applyFilter('');
              }}
            >
              Réinitialiser les filtres
            </Button>
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {items.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>

          {pagination && pagination.total_pages > 1 && (
            <div className="flex items-center justify-center gap-3 pt-4">
              <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Précédent
              </Button>
              <span className="text-sm text-slate-600 tabular-nums font-mono">
                Page {pagination.page} / {pagination.total_pages}
              </span>
              <Button
                variant="secondary"
                size="sm"
                disabled={page >= pagination.total_pages}
                onClick={() => setPage((p) => p + 1)}
              >
                Suivant
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
