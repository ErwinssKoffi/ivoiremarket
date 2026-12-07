import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, type PanInfo } from 'motion/react';
import {
  ArrowRight,
  Banknote,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import type { Banner } from '../../types';
import { Button } from '../ui';
import { EASE_EDITORIAL, MOTION_DURATION, ParallaxY } from '../motion/MotionPrimitives';

interface HeroSlide {
  id: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  targetUrl: string;
  secondaryLabel: string;
  secondaryUrl: string;
  imageUrl: string;
  imageAlt: string;
  highlight: string;
}

const DEFAULT_EDITORIAL_SLIDES: HeroSlide[] = [
  {
    id: 'slide-cod-abidjan',
    eyebrow: 'Abidjan & Côte d’Ivoire · Paiement à la livraison',
    title: 'Équipements essentiels livrés chez vous en Côte d’Ivoire',
    subtitle:
      'Créez votre compte en 30 secondes pour commander et suivre vos colis. Vérifiez votre article devant le livreur et réglez en espèces (FCFA) uniquement à la réception.',
    ctaLabel: 'Explorer le catalogue',
    targetUrl: '/boutique',
    secondaryLabel: 'Simuler ma livraison',
    secondaryUrl: '#simulateur-livraison',
    imageUrl: '/src/assets/images/hero_abidjan_marketplace_1796663550558.jpg',
    imageAlt: 'Sélection maison et lifestyle IvoireMarché à Abidjan',
    highlight: '0 FCFA payé en ligne · Vérification au colis',
  },
  {
    id: 'slide-maison-cuisine',
    eyebrow: 'Univers Maison, Éclairage & Confort',
    title: 'Des solutions pratiques testées avant chaque expédition',
    subtitle:
      'Cuisine moderne, éclairage solaire IP65, lampes LED rechargeables et rangements durables disponibles depuis notre stock d’Abidjan.',
    ctaLabel: 'Voir Maison & cuisine',
    targetUrl: '/categorie/maison-et-cuisine',
    secondaryLabel: 'Comment ça marche',
    secondaryUrl: '#comment-ca-marche',
    imageUrl: '/src/assets/images/cat_maison_cuisine_1796663550695.jpg',
    imageAlt: 'Accessoires maison et cuisine sélectionnés par IvoireMarché',
    highlight: 'Contrôle qualité vérifié · Échange sous 48h',
  },
  {
    id: 'slide-tech-livraison',
    eyebrow: '20 communes & villes desservies',
    title: 'Livraison 24h à Abidjan et 48–72h à l’intérieur du pays',
    subtitle:
      'Cocody, Plateau, Marcory, Yopougon, Grand-Bassam, Bouaké, Yamoussoukro, San Pedro, Daloa, Korhogo et Gagnoa avec suivi instantané.',
    ctaLabel: 'Téléphonie & contenu',
    targetUrl: '/categorie/telephonie-et-creation-de-contenu',
    secondaryLabel: 'Suivre une commande',
    secondaryUrl: '/suivi-commande',
    imageUrl: '/src/assets/images/cat_telephonie_contenu_1796663551700.jpg',
    imageAlt: 'Accessoires téléphonie et création de contenu IvoireMarché',
    highlight: 'Appel de confirmation avant départ coursier',
  },
];

const AUTOPLAY_MS = 6500;

const TRUST_PILLARS = [
  {
    icon: Banknote,
    color: 'text-amber-600 bg-amber-50 border-amber-200/70',
    title: 'Paiement à la livraison',
    desc: 'Réglez en FCFA uniquement à la réception.',
  },
  {
    icon: Truck,
    color: 'text-[#1E3A5F] bg-slate-100 border-slate-200',
    title: 'Abidjan 24h · National 48-72h',
    desc: '20 communes et villes desservies.',
  },
  {
    icon: CheckCircle2,
    color: 'text-emerald-700 bg-emerald-50 border-emerald-200/70',
    title: 'Suivi dans votre compte',
    desc: 'Inscription gratuite en 30 secondes.',
  },
  {
    icon: ShieldCheck,
    color: 'text-[#1E3A5F] bg-slate-100 border-slate-200',
    title: 'Colis vérifiable à remise',
    desc: 'Contrôle qualité testé avant expédition.',
  },
];

const slideTextVariants = {
  enter: (direction: number) => ({
    opacity: 0,
    x: direction > 0 ? 34 : -34,
    y: 8,
  }),
  center: {
    opacity: 1,
    x: 0,
    y: 0,
    transition: { duration: MOTION_DURATION.slide, ease: EASE_EDITORIAL },
  },
  exit: (direction: number) => ({
    opacity: 0,
    x: direction > 0 ? -28 : 28,
    y: -6,
    transition: { duration: 0.3, ease: EASE_EDITORIAL },
  }),
};

const slideImageVariants = {
  enter: (direction: number) => ({
    opacity: 0.25,
    x: direction > 0 ? 48 : -48,
    scale: 1.07,
  }),
  center: {
    opacity: 1,
    x: 0,
    scale: 1,
    transition: {
      opacity: { duration: 0.45, ease: EASE_EDITORIAL },
      x: { duration: 0.55, ease: EASE_EDITORIAL },
      scale: { duration: MOTION_DURATION.kenBurns, ease: 'easeOut' as const },
    },
  },
  exit: (direction: number) => ({
    opacity: 0,
    x: direction > 0 ? -40 : 40,
    scale: 1.03,
    transition: { duration: 0.35, ease: EASE_EDITORIAL },
  }),
};

export function HeroBannerSlider({ banners }: { banners: Banner[] }) {
  const slides = useMemo<HeroSlide[]>(() => {
    if (banners.length >= 2) {
      return banners.map((b, i) => ({
        id: b.id,
        eyebrow: i === 0 ? 'Abidjan & Côte d’Ivoire · Paiement à la livraison' : 'Sélection vérifiée · Stock Abidjan',
        title: b.title,
        subtitle: b.subtitle,
        ctaLabel: 'Explorer le catalogue',
        targetUrl: b.target_url || '/boutique',
        secondaryLabel: 'Suivre une commande',
        secondaryUrl: '/suivi-commande',
        imageUrl: b.image_url || DEFAULT_EDITORIAL_SLIDES[i % DEFAULT_EDITORIAL_SLIDES.length].imageUrl,
        imageAlt: b.title,
        highlight: 'Paiement en espèces (FCFA) à la réception',
      }));
    }
    if (banners.length === 1) {
      const b = banners[0];
      return [
        {
          ...DEFAULT_EDITORIAL_SLIDES[0],
          id: b.id,
          title: b.title || DEFAULT_EDITORIAL_SLIDES[0].title,
          subtitle: b.subtitle || DEFAULT_EDITORIAL_SLIDES[0].subtitle,
          targetUrl: b.target_url || '/boutique',
          imageUrl: b.image_url || DEFAULT_EDITORIAL_SLIDES[0].imageUrl,
          imageAlt: b.title || DEFAULT_EDITORIAL_SLIDES[0].imageAlt,
        },
        ...DEFAULT_EDITORIAL_SLIDES.slice(1),
      ];
    }
    return DEFAULT_EDITORIAL_SLIDES;
  }, [banners]);

  const [[index, direction], setSlide] = useState<[number, number]>([0, 1]);
  const [paused, setPaused] = useState(false);

  const safeIndex = index % slides.length;
  const active = slides[safeIndex];

  const paginate = useCallback(
    (delta: number) => {
      setSlide(([prev]) => {
        const next = (prev + delta + slides.length) % slides.length;
        return [next, delta >= 0 ? 1 : -1];
      });
    },
    [slides.length]
  );

  const goTo = useCallback(
    (target: number) => {
      setSlide(([prev]) => [target % slides.length, target >= prev ? 1 : -1]);
    },
    [slides.length]
  );

  useEffect(() => {
    if (paused || slides.length <= 1) return;
    const timer = window.setTimeout(() => paginate(1), AUTOPLAY_MS);
    return () => window.clearTimeout(timer);
  }, [safeIndex, paused, slides.length, paginate]);

  const handleDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.x < -55 || info.velocity.x < -400) {
      paginate(1);
    } else if (info.offset.x > 55 || info.velocity.x > 400) {
      paginate(-1);
    }
  };

  return (
    <section
      className="relative bg-white border-b border-slate-200 overflow-hidden"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      aria-roledescription="carousel"
      aria-label="Mises en avant IvoireMarché"
    >
      {/* Trame lumineuse subtile en arrière-plan */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 right-0 w-[480px] h-[480px] rounded-full bg-amber-100/40 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 -left-24 w-[360px] h-[360px] rounded-full bg-slate-100 blur-3xl"
      />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          {/* Colonne éditoriale gauche animée */}
          <div className="lg:col-span-5 flex flex-col justify-between space-y-6">
            <div className="min-h-[250px] sm:min-h-[270px] flex flex-col justify-center">
              <AnimatePresence mode="wait" custom={direction}>
                <motion.div
                  key={active.id}
                  custom={direction}
                  variants={slideTextVariants}
                  initial="enter"
                  animate="center"
                  exit="exit"
                  className="space-y-5"
                >
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-50 border border-amber-200/80 text-xs font-medium text-amber-800 w-fit">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-600" />
                    <span>{active.eyebrow}</span>
                  </div>

                  <h1 className="text-3xl sm:text-4xl lg:text-[2.75rem] font-bold tracking-tight text-[#0F172A] leading-[1.1] [text-wrap:balance]">
                    {active.title}
                  </h1>

                  <p className="text-base text-slate-600 leading-relaxed max-w-lg">
                    {active.subtitle}
                  </p>

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <Link to={active.targetUrl} className="inline-block">
                      <motion.span
                        whileHover={{ y: -2, scale: 1.025 }}
                        transition={{ duration: 0.2, ease: EASE_EDITORIAL }}
                        className="inline-block"
                      >
                        <Button variant="accent" size="lg" className="shadow-sm hover:shadow-md hover:shadow-amber-600/25">
                          <span>{active.ctaLabel}</span>
                          <ArrowRight className="w-4 h-4" />
                        </Button>
                      </motion.span>
                    </Link>

                    {active.secondaryUrl.startsWith('#') ? (
                      <a href={active.secondaryUrl} className="inline-block">
                        <motion.span
                          whileHover={{ y: -2, scale: 1.02 }}
                          transition={{ duration: 0.2, ease: EASE_EDITORIAL }}
                          className="inline-block"
                        >
                          <Button variant="secondary" size="lg" className="hover:border-slate-300 hover:shadow-sm">
                            {active.secondaryLabel}
                          </Button>
                        </motion.span>
                      </a>
                    ) : (
                      <Link to={active.secondaryUrl} className="inline-block">
                        <motion.span
                          whileHover={{ y: -2, scale: 1.02 }}
                          transition={{ duration: 0.2, ease: EASE_EDITORIAL }}
                          className="inline-block"
                        >
                          <Button variant="secondary" size="lg" className="hover:border-slate-300 hover:shadow-sm">
                            {active.secondaryLabel}
                          </Button>
                        </motion.span>
                      </Link>
                    )}
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>

            {/* Contrôles & barre de durée du slider */}
            {slides.length > 1 && (
              <div className="flex items-center justify-between gap-4 pt-2">
                <div className="flex items-center gap-2" role="tablist" aria-label="Choisir une diapositive">
                  {slides.map((s, idx) => {
                    const isCurrent = idx === safeIndex;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        role="tab"
                        aria-selected={isCurrent}
                        aria-label={`Diapositive ${idx + 1} : ${s.title}`}
                        onClick={() => goTo(idx)}
                        className="group relative h-2 rounded-full overflow-hidden bg-slate-200 transition-all cursor-pointer"
                        style={{ width: isCurrent ? 44 : 10 }}
                      >
                        {isCurrent && (
                          <motion.span
                            key={`bar-${active.id}-${paused ? 'p' : 'r'}`}
                            initial={{ scaleX: 0 }}
                            animate={{ scaleX: paused ? 0.5 : 1 }}
                            transition={{
                              duration: paused ? 0.2 : AUTOPLAY_MS / 1000,
                              ease: 'linear',
                            }}
                            style={{ transformOrigin: '0% 50%' }}
                            className="absolute inset-0 bg-amber-600 rounded-full"
                          />
                        )}
                      </button>
                    );
                  })}
                  <span className="ml-2 text-xs font-mono tabular-nums text-slate-400">
                    0{safeIndex + 1} / 0{slides.length}
                  </span>
                </div>

                <div className="inline-flex items-center gap-2">
                  <motion.button
                    type="button"
                    onClick={() => paginate(-1)}
                    whileHover={{ scale: 1.08, y: -1 }}
                    whileTap={{ scale: 0.92 }}
                    aria-label="Diapositive précédente"
                    className="w-9 h-9 rounded-full border border-slate-200 bg-white flex items-center justify-center text-[#0F172A] shadow-sm hover:border-[#0F172A] hover:shadow-md cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </motion.button>
                  <motion.button
                    type="button"
                    onClick={() => paginate(1)}
                    whileHover={{ scale: 1.08, y: -1 }}
                    whileTap={{ scale: 0.92 }}
                    aria-label="Diapositive suivante"
                    className="w-9 h-9 rounded-full border border-slate-200 bg-white flex items-center justify-center text-[#0F172A] shadow-sm hover:border-[#0F172A] hover:shadow-md cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </motion.button>
                </div>
              </div>
            )}
          </div>

          {/* Visuel droite avec swipe + parallaxe scroll Y + Ken Burns */}
          <div className="lg:col-span-7">
            <motion.div
              drag="x"
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.18}
              onDragEnd={handleDragEnd}
              className="relative h-full min-h-[270px] sm:min-h-[340px] lg:min-h-[430px] rounded-2xl overflow-hidden bg-slate-100 border border-slate-200 elevation-card cursor-grab active:cursor-grabbing"
            >
              <ParallaxY offset={18} className="w-full h-full min-h-[270px] sm:min-h-[340px] lg:min-h-[430px]">
                <AnimatePresence mode="wait" custom={direction}>
                  <motion.img
                    key={active.id}
                    src={active.imageUrl}
                    alt={active.imageAlt}
                    referrerPolicy="no-referrer"
                    custom={direction}
                    variants={slideImageVariants}
                    initial="enter"
                    animate="center"
                    exit="exit"
                    draggable={false}
                    className="w-full h-[112%] -mt-[6%] object-cover select-none"
                  />
                </AnimatePresence>
              </ParallaxY>

              {/* Voile bas discret + badge réassurance contextuel */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-slate-950/65 via-slate-950/20 to-transparent"
              />
              <AnimatePresence mode="wait">
                <motion.div
                  key={`badge-${active.id}`}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 6 }}
                  transition={{ duration: 0.32, ease: EASE_EDITORIAL }}
                  className="absolute bottom-4 left-4 right-4 flex items-center justify-between gap-3"
                >
                  <span className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/95 backdrop-blur border border-white/60 text-xs font-semibold text-[#0F172A] shadow-lg">
                    <ShieldCheck className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>{active.highlight}</span>
                  </span>
                </motion.div>
              </AnimatePresence>
            </motion.div>
          </div>
        </div>

        {/* Bandeau 4 piliers de confiance avec surélévation légère au survol */}
        <div className="mt-10 pt-8 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {TRUST_PILLARS.map((pillar, i) => {
            const Icon = pillar.icon;
            return (
              <motion.div
                key={pillar.title}
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, delay: 0.08 + i * 0.07, ease: EASE_EDITORIAL }}
                whileHover={{ y: -4, scale: 1.015, transition: { duration: 0.25, ease: EASE_EDITORIAL } }}
                className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50/70 border border-slate-200/70 elevation-card hover:bg-white hover:border-slate-300"
              >
                <div className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${pillar.color}`}>
                  <Icon className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#0F172A]">{pillar.title}</p>
                  <p className="text-xs text-slate-500 mt-0.5 leading-snug">{pillar.desc}</p>
                </div>
              </motion.div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
