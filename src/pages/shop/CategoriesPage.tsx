import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '../../services/api';
import type { Category } from '../../types';
import { CategoryCard } from '../../components/products/CategoryCard';
import { LoadingSkeleton, PageHeader } from '../../components/ui';

export function CategoriesPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['public-categories'],
    queryFn: () => apiRequest<Category[]>('/categories'),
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
          {(data || []).map((cat) => (
            <CategoryCard key={cat.id} category={cat} />
          ))}
        </div>
      )}
    </div>
  );
}
