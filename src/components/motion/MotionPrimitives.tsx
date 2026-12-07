import { useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { motion, useScroll, useSpring, useTransform } from 'motion/react';

/** Courbe d'accélération éditoriale fluide (ease-out prononcé, sans rebond excessif). */
export const EASE_EDITORIAL = [0.22, 1, 0.36, 1] as const;

export const MOTION_DURATION = {
  fast: 0.2,
  hover: 0.32,
  slide: 0.48,
  reveal: 0.62,
  kenBurns: 6.5,
} as const;

export const SPRING_SNAPPY = {
  type: 'spring' as const,
  stiffness: 380,
  damping: 30,
  mass: 0.85,
};

export const SPRING_ELEVATION = {
  type: 'spring' as const,
  stiffness: 310,
  damping: 26,
  mass: 0.9,
};

/**
 * Barre de progression de scroll vertical fixée tout en haut de l'écran.
 */
export function ScrollProgressBar() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 220,
    damping: 32,
    restDelta: 0.001,
  });

  return (
    <motion.div
      aria-hidden="true"
      style={{ scaleX, transformOrigin: '0% 50%' }}
      className="fixed top-0 left-0 right-0 h-[3px] z-50 bg-gradient-to-r from-amber-500 via-amber-600 to-[#1E3A5F] pointer-events-none"
    />
  );
}

/**
 * Révélation fluide sur l'axe Y lors de l'entrée dans le viewport au scroll.
 */
export function ScrollReveal({
  children,
  className = '',
  delay = 0,
  y = 28,
  duration = MOTION_DURATION.reveal,
  amount = 0.14,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  y?: number;
  duration?: number;
  amount?: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount }}
      transition={{ duration, delay, ease: EASE_EDITORIAL }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * Conteneur d'animations échelonnées (stagger) au scroll en Y.
 */
export function StaggerGrid({
  children,
  className = '',
  stagger = 0.08,
  delayChildren = 0.04,
}: {
  children: ReactNode;
  className?: string;
  stagger?: number;
  delayChildren?: number;
}) {
  return (
    <motion.div
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, amount: 0.12 }}
      variants={{
        hidden: {},
        visible: {
          transition: {
            staggerChildren: stagger,
            delayChildren,
          },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({
  children,
  className = '',
  y = 24,
  duration = 0.52,
}: {
  children: ReactNode;
  className?: string;
  y?: number;
  duration?: number;
}) {
  return (
    <motion.div
      variants={{
        hidden: { opacity: 0, y, scale: 0.98 },
        visible: {
          opacity: 1,
          y: 0,
          scale: 1,
          transition: { duration, ease: EASE_EDITORIAL },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * Carte tactile à surélévation au survol du curseur :
 * - translation verticale (-y) + léger scale au survol
 * - ombre de bordure multicouche dynamique
 * - reflet lumineux radial discret suivant la position du curseur
 */
export function ElevatedCard({
  children,
  className = '',
  lift = -6,
  hoverScale = 1.018,
  tone = 'slate',
  spotlight = true,
}: {
  children: ReactNode;
  className?: string;
  lift?: number;
  hoverScale?: number;
  tone?: 'slate' | 'amber';
  spotlight?: boolean;
}) {
  const [pointer, setPointer] = useState<{ x: number; y: number; active: boolean }>({
    x: 50,
    y: 50,
    active: false,
  });

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    if (!spotlight) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    setPointer({ x, y, active: true });
  };

  return (
    <motion.div
      whileHover={{
        y: lift,
        scale: hoverScale,
        transition: { duration: MOTION_DURATION.hover, ease: EASE_EDITORIAL },
      }}
      whileTap={{
        scale: 0.988,
        y: lift / 2,
        transition: { duration: 0.14 },
      }}
      onMouseMove={handleMouseMove}
      onMouseLeave={() => spotlight && setPointer((p) => ({ ...p, active: false }))}
      className={`relative elevation-card ${
        tone === 'amber' ? 'elevation-amber hover:border-amber-300' : 'hover:border-slate-300'
      } ${className}`}
    >
      {spotlight && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[inherit] transition-opacity duration-300 z-10"
          style={{
            opacity: pointer.active ? 1 : 0,
            background:
              tone === 'amber'
                ? `radial-gradient(280px circle at ${pointer.x}% ${pointer.y}%, rgba(217, 119, 6, 0.08), transparent 68%)`
                : `radial-gradient(280px circle at ${pointer.x}% ${pointer.y}%, rgba(30, 58, 95, 0.06), transparent 68%)`,
          }}
        />
      )}
      {children}
    </motion.div>
  );
}

/**
 * Parallaxe verticale légère liée au scroll (axe Y) pour les médias Hero / bannières.
 */
export function ParallaxY({
  children,
  className = '',
  offset = 24,
}: {
  children: ReactNode;
  className?: string;
  offset?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start end', 'end start'],
  });
  const y = useTransform(scrollYProgress, [0, 1], [-offset, offset]);

  return (
    <div ref={ref} className={`overflow-hidden ${className}`}>
      <motion.div style={{ y }} className="w-full h-full will-change-transform">
        {children}
      </motion.div>
    </div>
  );
}
