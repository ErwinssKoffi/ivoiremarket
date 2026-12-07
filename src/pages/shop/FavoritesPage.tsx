import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { apiRequest } from '../../services/api';
import { useCartStore } from '../../stores/cartStore';
import type { ProductPublic } from '../../types';
import { ProductCard } from '../../components/products/ProductCard';
import { Button, EmptyState, LoadingSkeleton, PageHeader } from '../../components/ui';

export function FavoritesPage() {
  const { favorites } = useCartStore();
  const { data, isLoading } = useQuery({
    queryKey: ['public-products-all-favs'],
    queryFn: () => apiRequest<{ items: ProductPublic[] }>('/products?limit=48'),
    enabled: favorites.length > 0,
  });

  const favProducts = (data?.items || []).filter((p) => favorites.includes(p.id));

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <PageHeader
        title="Mes favoris"
        subtitle="Vos articles enregistrés localement sur cet appareil sans création de compte."
      />
      {favorites.length === 0 ? (
        <EmptyState
          title="Aucun produit en favori"
          description="Cliquez sur l'icône cœur d'un article dans la boutique pour le retrouver ici facilement."
          action={
            <Link to="/boutique">
              <Button>Découvrir la boutique</Button>
            </Link>
          }
        />
      ) : isLoading ? (
        <LoadingSkeleton rows={4} />
      ) : favProducts.length === 0 ? (
        <EmptyState
          title="Articles indisponibles"
          description="Les articles enregistrés ne sont plus publiés actuellement."
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {favProducts.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      )}
    </div>
  );
}
