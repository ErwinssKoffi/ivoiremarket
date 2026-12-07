import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Layers } from 'lucide-react';
import type { Category } from '../../types';

export function CategoryCard({ category }: { category: Category }) {
  const [imgError, setImgError] = useState(false);

  return (
    <Link
      to={`/categorie/${category.slug}`}
      className="group bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col transition-transform duration-200 hover:-translate-y-0.5"
    >
      <div className="aspect-[4/3] bg-slate-100 overflow-hidden">
        {category.image_url && !imgError ? (
          <img
            src={category.image_url}
            alt={category.name}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-slate-100 text-slate-400">
            <Layers className="w-8 h-8" />
          </div>
        )}
      </div>
      <div className="p-4 flex-1 flex flex-col justify-between">
        <div>
          <p className="text-xs text-slate-500 tabular-nums">
            {category.product_count || 0} produit{(category.product_count || 0) > 1 ? 's' : ''} publié{(category.product_count || 0) > 1 ? 's' : ''}
          </p>
          <h3 className="mt-1 text-base font-semibold text-[#0F172A] group-hover:text-[#1E3A5F]">
            {category.name}
          </h3>
          <p className="mt-1 text-xs text-slate-600 line-clamp-2 leading-relaxed">{category.description}</p>
        </div>
        <div className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
          <span>Découvrir</span>
          <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
        </div>
      </div>
    </Link>
  );
}
