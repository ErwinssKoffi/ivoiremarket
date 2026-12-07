import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { motion } from 'motion/react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { EASE_EDITORIAL } from './MotionPrimitives';

export interface MotionCarouselProps<T> {
  items: T[];
  getKey: (item: T, index: number) => string;
  renderItem: (item: T, index: number) => ReactNode;
  ariaLabel: string;
  /** Largeur Tailwind de chaque slide (ex: "w-[82%] sm:w-[46%] lg:w-[24%]"). */
  itemClassName?: string;
  gapClassName?: string;
  autoplayMs?: number;
  showDots?: boolean;
  showProgress?: boolean;
  controlsPosition?: 'overlay' | 'header';
  headerLeft?: ReactNode;
  headerRightExtra?: ReactNode;
  className?: string;
}

/**
 * Carrousel / slider horizontal fluide animé avec Framer Motion :
 * - scroll-snap natif + glisser souris & swipe tactile
 * - boutons Précédent / Suivant avec scale hover, ombre et surélévation
 * - barre de progression et pilules de pagination animées
 * - navigation clavier (ArrowLeft / ArrowRight) et pause autoplay au survol
 */
export function MotionCarousel<T>({
  items,
  getKey,
  renderItem,
  ariaLabel,
  itemClassName = 'w-[84%] sm:w-[48%] lg:w-[calc(25%-1.125rem)]',
  gapClassName = 'gap-5',
  autoplayMs,
  showDots = true,
  showProgress = true,
  controlsPosition = 'header',
  headerLeft,
  headerRightExtra,
  className = '',
}: MotionCarouselProps<T>) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(items.length > 1);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);

  // Drag-to-scroll souris discret
  const dragState = useRef<{ down: boolean; startX: number; scrollLeft: number; moved: boolean }>({
    down: false,
    startX: 0,
    scrollLeft: 0,
    moved: false,
  });

  const syncMetrics = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    const left = el.scrollLeft;
    setCanPrev(left > 6);
    setCanNext(maxScroll > 6 && left < maxScroll - 6);
    setProgress(maxScroll > 0 ? Math.min(1, Math.max(0, left / maxScroll)) : items.length > 0 ? 1 : 0);

    const children = Array.from(el.children) as HTMLElement[];
    if (children.length === 0) return;
    let closestIdx = 0;
    let minDist = Infinity;
    for (let i = 0; i < children.length; i++) {
      const dist = Math.abs(children[i].offsetLeft - left);
      if (dist < minDist) {
        minDist = dist;
        closestIdx = i;
      }
    }
    setActiveIndex(closestIdx);
  }, [items.length]);

  useEffect(() => {
    syncMetrics();
    const el = trackRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => syncMetrics());
    ro.observe(el);
    return () => ro.disconnect();
  }, [syncMetrics, items.length]);

  const scrollToIndex = useCallback(
    (index: number) => {
      const el = trackRef.current;
      if (!el || items.length === 0) return;
      const clamped = ((index % items.length) + items.length) % items.length;
      const child = el.children[clamped] as HTMLElement | undefined;
      if (child) {
        el.scrollTo({ left: child.offsetLeft, behavior: 'smooth' });
      }
      setActiveIndex(clamped);
    },
    [items.length]
  );

  const stepBy = useCallback(
    (dir: -1 | 1) => {
      const el = trackRef.current;
      if (!el) return;
      const firstChild = el.children[0] as HTMLElement | undefined;
      const cardStep = firstChild ? firstChild.offsetWidth + 20 : el.clientWidth * 0.75;
      const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
      if (dir === 1 && el.scrollLeft >= maxScroll - 8) {
        el.scrollTo({ left: 0, behavior: 'smooth' });
        return;
      }
      if (dir === -1 && el.scrollLeft <= 8) {
        el.scrollTo({ left: maxScroll, behavior: 'smooth' });
        return;
      }
      el.scrollTo({ left: Math.max(0, Math.min(maxScroll, el.scrollLeft + dir * cardStep)), behavior: 'smooth' });
    },
    []
  );

  useEffect(() => {
    if (!autoplayMs || autoplayMs < 1500 || paused || items.length <= 1) return;
    const id = window.setInterval(() => {
      stepBy(1);
    }, autoplayMs);
    return () => window.clearInterval(id);
  }, [autoplayMs, paused, items.length, stepBy]);

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      stepBy(1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      stepBy(-1);
    }
  };

  const handleMouseDown = (e: MouseEvent<HTMLDivElement>) => {
    const el = trackRef.current;
    if (!el) return;
    dragState.current = {
      down: true,
      startX: e.pageX - el.offsetLeft,
      scrollLeft: el.scrollLeft,
      moved: false,
    };
  };

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    const el = trackRef.current;
    if (!el || !dragState.current.down) return;
    const x = e.pageX - el.offsetLeft;
    const delta = x - dragState.current.startX;
    if (Math.abs(delta) > 6) {
      dragState.current.moved = true;
      el.scrollLeft = dragState.current.scrollLeft - delta;
    }
  };

  const handleMouseUpOrLeave = () => {
    dragState.current.down = false;
  };

  const arrowButtons = items.length > 1 && (
    <div className="inline-flex items-center gap-2">
      <motion.button
        type="button"
        onClick={() => stepBy(-1)}
        whileHover={{ scale: 1.08, y: -1 }}
        whileTap={{ scale: 0.92 }}
        transition={{ duration: 0.18, ease: EASE_EDITORIAL }}
        aria-label={`Slide précédent — ${ariaLabel}`}
        className={`w-9 h-9 rounded-full border flex items-center justify-center bg-white transition-all cursor-pointer ${
          canPrev
            ? 'border-slate-200 text-[#0F172A] shadow-sm hover:border-[#0F172A] hover:shadow-md'
            : 'border-slate-200/80 text-slate-400 hover:text-[#0F172A] hover:border-slate-300'
        }`}
      >
        <ChevronLeft className="w-4 h-4" />
      </motion.button>
      <motion.button
        type="button"
        onClick={() => stepBy(1)}
        whileHover={{ scale: 1.08, y: -1 }}
        whileTap={{ scale: 0.92 }}
        transition={{ duration: 0.18, ease: EASE_EDITORIAL }}
        aria-label={`Slide suivant — ${ariaLabel}`}
        className={`w-9 h-9 rounded-full border flex items-center justify-center bg-white transition-all cursor-pointer ${
          canNext
            ? 'border-slate-200 text-[#0F172A] shadow-sm hover:border-[#0F172A] hover:shadow-md'
            : 'border-slate-200/80 text-slate-400 hover:text-[#0F172A] hover:border-slate-300'
        }`}
      >
        <ChevronRight className="w-4 h-4" />
      </motion.button>
    </div>
  );

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label={ariaLabel}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => {
        setPaused(false);
        handleMouseUpOrLeave();
      }}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={`focus:outline-none ${className}`}
    >
      {(headerLeft || headerRightExtra || controlsPosition === 'header') && (
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
          <div className="min-w-0">{headerLeft}</div>
          <div className="flex items-center gap-3 shrink-0 self-start sm:self-end">
            {headerRightExtra}
            {controlsPosition === 'header' && arrowButtons}
          </div>
        </div>
      )}

      <div className="relative">
        <div
          ref={trackRef}
          onScroll={syncMetrics}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUpOrLeave}
          onClickCapture={(e) => {
            if (dragState.current.moved) {
              e.preventDefault();
              e.stopPropagation();
              dragState.current.moved = false;
            }
          }}
          className={`flex ${gapClassName} overflow-x-auto snap-x snap-mandatory scroll-smooth no-scrollbar py-2 -my-2 px-0.5 cursor-grab active:cursor-grabbing`}
        >
          {items.map((item, idx) => (
            <motion.div
              key={getKey(item, idx)}
              role="group"
              aria-roledescription="slide"
              aria-label={`Élément ${idx + 1} sur ${items.length}`}
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.1 }}
              transition={{
                duration: 0.48,
                delay: Math.min(idx * 0.06, 0.3),
                ease: EASE_EDITORIAL,
              }}
              className={`snap-start shrink-0 ${itemClassName}`}
            >
              {renderItem(item, idx)}
            </motion.div>
          ))}
        </div>

        {controlsPosition === 'overlay' && items.length > 1 && (
          <>
            <motion.button
              type="button"
              onClick={() => stepBy(-1)}
              whileHover={{ scale: 1.08 }}
              whileTap={{ scale: 0.92 }}
              aria-label={`Slide précédent — ${ariaLabel}`}
              className="hidden md:flex absolute -left-4 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-white/95 border border-slate-200 elevation-floating items-center justify-center text-[#0F172A] cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" />
            </motion.button>
            <motion.button
              type="button"
              onClick={() => stepBy(1)}
              whileHover={{ scale: 1.08 }}
              whileTap={{ scale: 0.92 }}
              aria-label={`Slide suivant — ${ariaLabel}`}
              className="hidden md:flex absolute -right-4 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-white/95 border border-slate-200 elevation-floating items-center justify-center text-[#0F172A] cursor-pointer"
            >
              <ChevronRight className="w-5 h-5" />
            </motion.button>
          </>
        )}
      </div>

      {items.length > 1 && (showDots || showProgress) && (
        <div className="mt-5 flex items-center justify-between gap-4">
          {showDots && (
            <div className="flex items-center gap-1.5" role="tablist" aria-label={`Pagination ${ariaLabel}`}>
              {items.slice(0, 10).map((item, idx) => {
                const isActive = idx === activeIndex;
                return (
                  <motion.button
                    key={getKey(item, idx)}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    aria-label={`Aller à l'élément ${idx + 1}`}
                    onClick={() => scrollToIndex(idx)}
                    animate={{
                      width: isActive ? 24 : 7,
                      backgroundColor: isActive ? '#D97706' : '#CBD5E1',
                    }}
                    transition={{ duration: 0.28, ease: EASE_EDITORIAL }}
                    className="h-[7px] rounded-full cursor-pointer"
                  />
                );
              })}
            </div>
          )}

          {showProgress && (
            <div className="hidden sm:block flex-1 max-w-[160px] h-1 rounded-full bg-slate-200/80 overflow-hidden">
              <motion.div
                className="h-full rounded-full bg-gradient-to-r from-[#0F172A] to-amber-600"
                animate={{ width: `${Math.max(18, Math.round(progress * 100))}%` }}
                transition={{ duration: 0.25, ease: EASE_EDITORIAL }}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
