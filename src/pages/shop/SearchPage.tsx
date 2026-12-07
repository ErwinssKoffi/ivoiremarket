import { useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { apiRequest } from '../../services/api';
import type { ProductPublic } from '../../types';
import { ProductCard } from '../../components/products/ProductCard';
import { Button, EmptyState, LoadingSkeleton, PageHeader } from '../../components/ui';

export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const initialQ = params.get('q') || '';
  const [input, setInput] = useState(initialQ);

  const q = params.get('q') || '';
  const { data, isLoading } = useQuery({
    queryKey: ['public-search', q],
    queryFn: () => apiRequest<ProductPublic[]>(`/search?q=${encodeURIComponent(q)}`),
    enabled: q.trim().length > 0,
  });

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setParams(input.trim() ? { q: input.trim() } : {});
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <PageHeader title="Recherche" subtitle="Recherchez par nom, catégorie, mot-clé ou référence SKU." />

      <form onSubmit={onSubmit} className="max-w-2xl flex gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ex : Lampe LED, Trépied, IVM-MC-001..."
            className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-slate-200 bg-white text-sm focus:border-[#0F172A] focus:outline-none"
          />
        </div>
        <Button type="submit">Rechercher</Button>
      </form>

      {!q.trim() ? (
        <EmptyState
          title="Saisissez un terme de recherche"
          description="Tapez un mot-clé ou une référence produit pour consulter les articles disponibles."
        />
      ) : isLoading ? (
        <LoadingSkeleton rows={4} />
      ) : !data || data.length === 0 ? (
        <EmptyState
          title={`Aucun résultat pour "${q}"`}
          description="Essayez un autre mot-clé ou parcourez l'ensemble de la boutique."
          action={
            <Link to="/boutique">
              <Button variant="secondary">Voir la boutique</Button>
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {data.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      )}
    </div>
  );
}
