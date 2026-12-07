import { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { ArrowRight, Layers } from 'lucide-react';
import type { Category } from '../../types';
import { EASE_EDITORIAL, MOTION_DURATION } from '../motion/MotionPrimitives';

export function CategoryCard({ category }: { category: Category }) {
  const [imgError, setImgError] = useState(false);

  return (
    <motion.div
      whileHover={{
        y: -6,
        scale: 1.022,
        transition: { duration: MOTION_DURATION.hover, ease: EASE_EDITORIAL },
      }}
      whileTap={{
        scale: 0.985,
        transition: { duration: 0.14 },
      }}
      className="h-full"
    >
      <Link
        to={`/categorie/${category.slug}`}
        className="group h-full bg-white border border-slate-200 hover:border-amber-300 rounded-xl overflow-hidden flex flex-col elevation-card"
      >
        <div className="relative aspect-[4/3] bg-slate-100 overflow-hidden">
          {category.image_url && !imgError ? (
            <img
              src={category.image_url}
              alt={category.name}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.08]"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-slate-100 text-slate-400">
              <Layers className="w-8 h-8" />
            </div>
          )}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-slate-950/25 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300"
          />
        </div>
        <div className="p-4 flex-1 flex flex-col justify-between">
          <div>
            <p className="text-xs text-slate-500 tabular-nums">
              {category.product_count || 0} produit{(category.product_count || 0) > 1 ? 's' : ''} publié
              {(category.product_count || 0) > 1 ? 's' : ''}
            </p>
            <h3 className="mt-1 text-base font-semibold text-[#0F172A] group-hover:text-[#1E3A5F] transition-colors">
              {category.name}
            </h3>
            <p className="mt-1 text-xs text-slate-600 line-clamp-2 leading-relaxed">{category.description}</p>
          </div>
          <div className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
            <span>Découvrir</span>
            <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-1" />
          </div>
        </div>
      </Link>
    </motion.div>
  );
}
