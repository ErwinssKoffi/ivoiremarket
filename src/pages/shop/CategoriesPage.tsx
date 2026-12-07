import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '../../services/api';
import type { Category } from '../../types';
import { resolveAbsoluteUrl, usePageSEO } from '../../utils/seo';
import { CategoryCard } from '../../components/products/CategoryCard';
import { LoadingSkeleton, PageHeader } from '../../components/ui';

export function CategoriesPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['public-categories'],
    queryFn: () => apiRequest<Category[]>('/categories'),
  });

  const categories = data || [];

  const jsonLd = useMemo(
    () => ({
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: 'Catégories — IvoireMarché',
      description: "Toutes les catégories de produits disponibles avec paiement à la livraison en Côte d'Ivoire.",
      url: resolveAbsoluteUrl('/categories'),
      mainEntity: {
        '@type': 'ItemList',
        numberOfItems: categories.length,
        itemListElement: categories.map((cat, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: cat.name,
          url: resolveAbsoluteUrl(`/categorie/${cat.slug}`),
        })),
      },
    }),
    [categories]
  );

  usePageSEO({
    title: "Catégories — Maison, Tech, Éclairage, Beauté & Auto | IvoireMarché",
    description:
      "Explorez nos familles de produits sélectionnées pour la Côte d'Ivoire. Livraison rapide à Abidjan et paiement en espèces à la livraison.",
    canonicalPath: '/categories',
    jsonLd,
  });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <PageHeader
        title="Catégories"
        subtitle="Explorez les familles de produits sélectionnées pour la Côte d'Ivoire."
      />
      {isLoading ? (
        <LoadingSkeleton rows={4} />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {categories.map((cat) => (
            <CategoryCard key={cat.id} category={cat} />
          ))}
        </div>
      )}
    </div>
  );
}
