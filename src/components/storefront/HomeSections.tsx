import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  BadgeCheck,
  Banknote,
  Clock,
  MapPin,
  MessageCircle,
  PackageCheck,
  PhoneCall,
  RefreshCcw,
  ShieldCheck,
  ShoppingCart,
  Star,
  Truck,
} from 'lucide-react';
import type { DeliveryZone } from '../../types';
import { useCartStore } from '../../stores/cartStore';
import { formatXOF } from '../../utils/format';
import { buildWhatsAppUrl } from '../../utils/whatsapp';
import { Button } from '../ui';
import {
  EASE_EDITORIAL,
  ElevatedCard,
  ScrollReveal,
  SPRING_SNAPPY,
  StaggerGrid,
  StaggerItem,
} from '../motion/MotionPrimitives';
import { MotionCarousel } from '../motion/MotionCarousel';

const HOW_IT_WORKS_STEPS = [
  {
    step: '01',
    icon: ShoppingCart,
    accent: 'bg-[#0F172A] text-white',
    ring: 'group-hover:border-[#0F172A]/30',
    title: 'Commandez sans créer de compte',
    description:
      'Ajoutez vos articles au panier et indiquez simplement votre nom, numéro ivoirien (10 chiffres), commune et point de repère.',
    durationTag: '~ 1 minute',
  },
  {
    step: '02',
    icon: PhoneCall,
    accent: 'bg-[#1E3A5F] text-white',
    ring: 'group-hover:border-[#1E3A5F]/30',
    title: 'Confirmation par appel',
    description:
      'Un conseiller à Abidjan vous appelle pour confirmer la disponibilité en stock, l’adresse exacte et votre créneau de passage.',
    durationTag: 'Appel rapide',
  },
  {
    step: '03',
    icon: PackageCheck,
    accent: 'bg-amber-600 text-white',
    ring: 'group-hover:border-amber-400/50',
    title: 'Vérifiez le colis devant le livreur',
    description:
      'À la réception, contrôlez l’état et la conformité de votre article directement en présence du coursier partenaire.',
    durationTag: 'Zéro surprise',
  },
  {
    step: '04',
    icon: Banknote,
    accent: 'bg-emerald-700 text-white',
    ring: 'group-hover:border-emerald-400/50',
    title: 'Payez en FCFA à la réception',
    description:
      'Réglez uniquement en espèces (FCFA) une fois satisfait. Aucune carte bancaire ni avance ne sont demandées en ligne.',
    durationTag: '100 % COD',
  },
];

/**
 * Section 1 — « Comment ça marche » en 4 étapes claires (COD Côte d'Ivoire).
 */
export function HowItWorksSection() {
  return (
    <section
      id="comment-ca-marche"
      aria-labelledby="how-it-works-heading"
      className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 scroll-mt-24"
    >
      <ScrollReveal className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
        <div className="max-w-2xl">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-700">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Achat serein en Côte d’Ivoire</span>
          </span>
          <h2 id="how-it-works-heading" className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-[#0F172A]">
            Comment ça marche ?
          </h2>
          <p className="mt-2 text-sm sm:text-base text-slate-600">
            Quatre étapes transparentes de la commande jusqu’au paiement en espèces devant le livreur.
          </p>
        </div>
        <Link
          to="/boutique"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-amber-700 hover:text-amber-800 whitespace-nowrap group"
        >
          <span>Commander maintenant</span>
          <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1" />
        </Link>
      </ScrollReveal>

      <div className="relative">
        {/* Ligne de progression horizontale animée au scroll (desktop) */}
        <motion.div
          aria-hidden="true"
          initial={{ scaleX: 0 }}
          whileInView={{ scaleX: 1 }}
          viewport={{ once: true, amount: 0.35 }}
          transition={{ duration: 0.85, delay: 0.15, ease: EASE_EDITORIAL }}
          style={{ transformOrigin: '0% 50%' }}
          className="hidden lg:block absolute top-11 left-[12%] right-[12%] h-[2px] bg-gradient-to-r from-[#0F172A] via-amber-500 to-emerald-600/80 z-0"
        />

        <StaggerGrid className="relative z-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5" stagger={0.09}>
          {HOW_IT_WORKS_STEPS.map((item) => {
            const Icon = item.icon;
            return (
              <StaggerItem key={item.step} className="h-full">
                <ElevatedCard
                  lift={-7}
                  hoverScale={1.022}
                  tone={item.step === '03' ? 'amber' : 'slate'}
                  className={`group h-full bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between gap-5 ${item.ring}`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-3 mb-5">
                      <motion.div
                        whileHover={{ rotate: [-2, 3, 0], scale: 1.08 }}
                        transition={{ duration: 0.35 }}
                        className={`w-11 h-11 rounded-xl flex items-center justify-center shadow-sm ${item.accent}`}
                      >
                        <Icon className="w-5 h-5" />
                      </motion.div>
                      <span className="font-mono text-xs font-bold tracking-wider px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                        Étape {item.step}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-[#0F172A] leading-snug group-hover:text-[#1E3A5F] transition-colors">
                      {item.title}
                    </h3>
                    <p className="mt-2 text-xs sm:text-sm text-slate-600 leading-relaxed">
                      {item.description}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] font-medium text-slate-500">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                      {item.durationTag}
                    </span>
                    <span className="font-mono text-slate-300 group-hover:text-amber-600 transition-colors">
                      →
                    </span>
                  </div>
                </ElevatedCard>
              </StaggerItem>
            );
          })}
        </StaggerGrid>
      </div>
    </section>
  );
}

/**
 * Section 3 — Aperçu & simulateur des zones et délais de livraison (Abidjan 24h vs Intérieur 48-72h).
 */
export function DeliverySimulatorSection({
  zones,
  isLoading,
}: {
  zones: DeliveryZone[];
  isLoading: boolean;
}) {
  const [regionTab, setRegionTab] = useState<'abidjan' | 'interior'>('abidjan');
  const [showTable, setShowTable] = useState(false);
  const { items, selectedZoneId, setSelectedZoneId } = useCartStore();

  const abidjanZones = useMemo(
    () => zones.filter((z) => z.city.toLowerCase() === 'abidjan'),
    [zones]
  );
  const interiorZones = useMemo(
    () => zones.filter((z) => z.city.toLowerCase() !== 'abidjan'),
    [zones]
  );

  const visibleZones = regionTab === 'abidjan' ? abidjanZones : interiorZones;
  const activeZone = useMemo(() => {
    const fromStore = zones.find((z) => z.id === selectedZoneId);
    if (fromStore) return fromStore;
    return visibleZones[0] || zones[0] || null;
  }, [zones, selectedZoneId, visibleZones]);

  const cartSubtotal = items.reduce((s, i) => s + i.indicativePriceXof * i.quantity, 0);

  const abidjanMin = useMemo(
    () => (abidjanZones.length ? Math.min(...abidjanZones.map((z) => z.delivery_fee_xof)) : 1000),
    [abidjanZones]
  );
  const interiorMin = useMemo(
    () => (interiorZones.length ? Math.min(...interiorZones.map((z) => z.delivery_fee_xof)) : 3000),
    [interiorZones]
  );

  const selectZone = (zone: DeliveryZone) => {
    setSelectedZoneId(zone.id);
    setRegionTab(zone.city.toLowerCase() === 'abidjan' ? 'abidjan' : 'interior');
  };

  return (
    <section
      id="simulateur-livraison"
      aria-labelledby="delivery-sim-heading"
      className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 scroll-mt-24"
    >
      <ScrollReveal>
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 lg:p-10 elevation-card space-y-8">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="max-w-2xl">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-700">
                <Truck className="w-3.5 h-3.5" />
                <span>Tarifs transparents · {zones.length || 20} zones</span>
              </span>
              <h2 id="delivery-sim-heading" className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-[#0F172A]">
                Simulateur de zones & délais de livraison
              </h2>
              <p className="mt-2 text-sm text-slate-600">
                Vérifiez instantanément le tarif exact de livraison pour votre commune à Abidjan ou votre ville à l’intérieur du pays.
              </p>
            </div>

            {/* Onglets Abidjan vs Villes de l'intérieur avec indicateur ressort layoutId */}
            <div
              role="tablist"
              aria-label="Filtrer par région de livraison"
              className="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200 self-start"
            >
              {(
                [
                  { id: 'abidjan', label: 'Abidjan · 24h', count: abidjanZones.length },
                  { id: 'interior', label: 'Intérieur · 48–72h', count: interiorZones.length },
                ] as const
              ).map((tab) => {
                const isActive = regionTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => {
                      setRegionTab(tab.id);
                      const first = tab.id === 'abidjan' ? abidjanZones[0] : interiorZones[0];
                      if (first) setSelectedZoneId(first.id);
                    }}
                    className={`relative px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                      isActive ? 'text-white' : 'text-slate-600 hover:text-[#0F172A]'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="delivery-region-pill"
                        transition={SPRING_SNAPPY}
                        className="absolute inset-0 rounded-lg bg-[#0F172A] shadow-sm"
                      />
                    )}
                    <span className="relative z-10 inline-flex items-center gap-1.5">
                      <span>{tab.label}</span>
                      {tab.count > 0 && (
                        <span
                          className={`text-[10px] font-mono px-1.5 py-0.5 rounded-full ${
                            isActive ? 'bg-white/15 text-amber-300' : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {tab.count}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Zone interactive : sélecteur + carte résultat */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-7 space-y-5">
              {/* Synthèse comparative Abidjan vs Intérieur */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-[#0F172A]">Grand Abidjan</p>
                    <p className="text-xs text-slate-500 mt-0.5">Même jour ou 24h ouvrées</p>
                  </div>
                  <span className="font-mono text-xs font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg whitespace-nowrap">
                    dès {formatXOF(abidjanMin)}
                  </span>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-[#0F172A]">Villes de l’intérieur</p>
                    <p className="text-xs text-slate-500 mt-0.5">Expédition suivie 48–72h</p>
                  </div>
                  <span className="font-mono text-xs font-bold text-[#1E3A5F] bg-white border border-slate-200 px-2.5 py-1 rounded-lg whitespace-nowrap">
                    dès {formatXOF(interiorMin)}
                  </span>
                </div>
              </div>

              {/* Sélecteur rapide toutes zones */}
              <div className="space-y-2">
                <label htmlFor="home-delivery-zone-select" className="block text-xs font-semibold text-slate-700">
                  Choisissez votre commune ou ville
                </label>
                <select
                  id="home-delivery-zone-select"
                  value={activeZone?.id || ''}
                  onChange={(e) => {
                    const found = zones.find((z) => z.id === e.target.value);
                    if (found) selectZone(found);
                  }}
                  disabled={isLoading || zones.length === 0}
                  className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-[#0F172A] focus:border-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#0F172A]/10 transition-all shadow-xs"
                >
                  {zones.length === 0 ? (
                    <option value="">Chargement des zones de livraison...</option>
                  ) : (
                    <>
                      <optgroup label="Abidjan (Livraison 24h)">
                        {abidjanZones.map((z) => (
                          <option key={z.id} value={z.id}>
                            Abidjan — {z.commune} ({z.neighborhood}) · {formatXOF(z.delivery_fee_xof)}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="Villes de l’intérieur (48–72h)">
                        {interiorZones.map((z) => (
                          <option key={z.id} value={z.id}>
                            {z.city} ({z.neighborhood}) · {formatXOF(z.delivery_fee_xof)}
                          </option>
                        ))}
                      </optgroup>
                    </>
                  )}
                </select>
              </div>

              {/* Pilules de sélection directe */}
              {visibleZones.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {visibleZones.map((z) => {
                    const isSelected = activeZone?.id === z.id;
                    return (
                      <motion.button
                        key={z.id}
                        type="button"
                        onClick={() => selectZone(z)}
                        whileHover={{ y: -2, scale: 1.03 }}
                        whileTap={{ scale: 0.96 }}
                        transition={{ duration: 0.16 }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-amber-600 text-white border-amber-600 shadow-sm shadow-amber-600/25'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400 hover:bg-slate-50'
                        }`}
                      >
                        {z.city.toLowerCase() === 'abidjan' ? z.commune : z.city}
                      </motion.button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Carte résultat de simulation animée */}
            <div className="lg:col-span-5">
              <AnimatePresence mode="wait">
                {activeZone ? (
                  <motion.div
                    key={activeZone.id}
                    initial={{ opacity: 0, y: 12, scale: 0.985 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -10, scale: 0.985 }}
                    transition={{ duration: 0.3, ease: EASE_EDITORIAL }}
                    className="h-full rounded-2xl bg-[#0F172A] text-white p-6 flex flex-col justify-between gap-5 shadow-lg border border-slate-800"
                  >
                    <div className="space-y-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-400">
                            <MapPin className="w-3.5 h-3.5" />
                            <span>{activeZone.city}</span>
                          </span>
                          <h3 className="mt-1 text-xl font-bold text-white">{activeZone.commune}</h3>
                          <p className="text-xs text-slate-400 mt-0.5">{activeZone.neighborhood}</p>
                        </div>
                        <span className="px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-300 text-[11px] font-semibold whitespace-nowrap">
                          COD disponible
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-800">
                        <div className="rounded-xl bg-white/5 border border-white/10 p-3.5">
                          <p className="text-[11px] text-slate-400">Tarif exact</p>
                          <p className="mt-1 font-mono text-lg font-bold text-amber-400 tabular-nums">
                            {formatXOF(activeZone.delivery_fee_xof)}
                          </p>
                        </div>
                        <div className="rounded-xl bg-white/5 border border-white/10 p-3.5">
                          <p className="text-[11px] text-slate-400">Délai estimé</p>
                          <p className="mt-1 text-sm font-semibold text-white inline-flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            <span>{activeZone.estimated_delivery}</span>
                          </p>
                        </div>
                      </div>

                      {activeZone.instructions && (
                        <p className="text-xs text-slate-300 leading-relaxed bg-white/5 rounded-xl px-3.5 py-2.5 border border-white/10">
                          {activeZone.instructions}
                        </p>
                      )}

                      {cartSubtotal > 0 && (
                        <div className="rounded-xl bg-amber-500/10 border border-amber-400/25 px-3.5 py-2.5 flex items-center justify-between text-xs">
                          <span className="text-amber-200">Votre panier + livraison</span>
                          <span className="font-mono font-bold text-amber-300 tabular-nums">
                            {formatXOF(cartSubtotal + activeZone.delivery_fee_xof)}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
                      <span className="text-[11px] text-slate-400">
                        Zone mémorisée pour votre commande
                      </span>
                      <Link to={cartSubtotal > 0 ? '/commande' : '/livraison'}>
                        <Button variant="accent" size="sm">
                          <span>{cartSubtotal > 0 ? 'Commander' : 'Toutes les zones'}</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </Button>
                      </Link>
                    </div>
                  </motion.div>
                ) : (
                  <div className="h-full min-h-[220px] rounded-2xl bg-slate-100 border border-slate-200 flex items-center justify-center text-sm text-slate-500 p-6">
                    Sélectionnez une zone pour afficher le tarif exact.
                  </div>
                )}
              </AnimatePresence>
            </div>
          </div>

          {/* Carrousel horizontal des zones de l'onglet actif */}
          {visibleZones.length > 0 && (
            <div className="pt-4 border-t border-slate-100">
              <MotionCarousel
                items={visibleZones}
                getKey={(z) => z.id}
                ariaLabel={`Zones de livraison ${regionTab === 'abidjan' ? 'Abidjan' : 'Intérieur'}`}
                itemClassName="w-[78%] sm:w-[44%] md:w-[31%] lg:w-[23.5%]"
                showProgress
                showDots={false}
                headerLeft={
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Glissez pour parcourir les tarifs {regionTab === 'abidjan' ? 'd’Abidjan' : 'de l’intérieur'}
                  </p>
                }
                headerRightExtra={
                  <button
                    type="button"
                    onClick={() => setShowTable((v) => !v)}
                    className="text-xs font-semibold text-[#1E3A5F] hover:text-amber-700 underline underline-offset-4 cursor-pointer whitespace-nowrap"
                  >
                    {showTable ? 'Masquer le tableau' : 'Tableau complet'}
                  </button>
                }
                renderItem={(z) => {
                  const isSelected = activeZone?.id === z.id;
                  return (
                    <motion.button
                      type="button"
                      onClick={() => selectZone(z)}
                      whileHover={{ y: -4, scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                      transition={{ duration: 0.22, ease: EASE_EDITORIAL }}
                      className={`w-full text-left rounded-xl border p-4 transition-all elevation-card cursor-pointer ${
                        isSelected
                          ? 'border-amber-500 bg-amber-50/60 ring-1 ring-amber-400/40'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-bold text-[#0F172A] truncate">
                          {z.city.toLowerCase() === 'abidjan' ? z.commune : z.city}
                        </p>
                        <span className="font-mono text-xs font-bold text-amber-700 tabular-nums shrink-0">
                          {formatXOF(z.delivery_fee_xof)}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">{z.neighborhood}</p>
                      <p className="mt-2.5 inline-flex items-center gap-1 text-[11px] font-medium text-[#1E3A5F]">
                        <Clock className="w-3 h-3" />
                        <span>{z.estimated_delivery}</span>
                      </p>
                    </motion.button>
                  );
                }}
              />
            </div>
          )}

          {/* Tableau synthétique optionnel animé */}
          <AnimatePresence initial={false}>
            {showTable && zones.length > 0 && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.32, ease: EASE_EDITORIAL }}
                className="overflow-hidden"
              >
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Ville / Commune</th>
                        <th className="px-4 py-3 font-semibold">Secteurs couverts</th>
                        <th className="px-4 py-3 font-semibold">Délai estimé</th>
                        <th className="px-4 py-3 font-semibold text-right">Tarif COD</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {zones.map((z) => (
                        <tr
                          key={z.id}
                          onClick={() => selectZone(z)}
                          className={`cursor-pointer transition-colors hover:bg-amber-50/40 ${
                            activeZone?.id === z.id ? 'bg-amber-50/70 font-medium' : 'bg-white'
                          }`}
                        >
                          <td className="px-4 py-2.5 text-[#0F172A] font-medium whitespace-nowrap">
                            {z.city} {z.commune !== z.city ? `— ${z.commune}` : ''}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">{z.neighborhood}</td>
                          <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">{z.estimated_delivery}</td>
                          <td className="px-4 py-2.5 font-mono font-semibold text-[#0F172A] text-right tabular-nums whitespace-nowrap">
                            {formatXOF(z.delivery_fee_xof)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </ScrollReveal>
    </section>
  );
}

/**
 * Section 4 — Garanties (retour/échange 48h, horaires Abidjan) & contact direct WhatsApp.
 */
export function GuaranteesWhatsAppSection({
  whatsappPhone,
  displayPhone,
  address,
}: {
  whatsappPhone?: string;
  displayPhone?: string;
  address?: string;
}) {
  const waHref = buildWhatsAppUrl(
    whatsappPhone || displayPhone,
    'Bonjour IvoireMarché, j’ai une question avant de passer commande en paiement à la livraison.'
  );

  const guarantees = [
    {
      icon: RefreshCcw,
      title: 'Échange ou retour sous 48h',
      desc: 'Un défaut ou un article non conforme ? Contactez notre équipe dans les 48 heures suivant la livraison pour un échange rapide.',
      link: { to: '/retours', label: 'Politique de retour' },
    },
    {
      icon: PackageCheck,
      title: 'Ouverture vérifiée devant le livreur',
      desc: 'Vous êtes autorisé à contrôler votre colis à la remise. Si l’article ne correspond pas, vous ne payez rien.',
      link: { to: '/faq', label: 'Questions fréquentes' },
    },
    {
      icon: Clock,
      title: 'Service client basé à Abidjan',
      desc: `Disponible du lundi au samedi de 08h00 à 19h00 (${address || 'Cocody Angré, Abidjan'}) par appel ou WhatsApp.`,
      link: { to: '/contact', label: 'Nous contacter' },
    },
  ];

  return (
    <section aria-labelledby="guarantees-heading" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
      <ScrollReveal>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-4">
            {guarantees.map((g) => {
              const Icon = g.icon;
              return (
                <ElevatedCard
                  key={g.title}
                  lift={-5}
                  hoverScale={1.02}
                  className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="w-10 h-10 rounded-xl bg-slate-100 text-[#1E3A5F] border border-slate-200 flex items-center justify-center mb-4">
                      <Icon className="w-5 h-5" />
                    </div>
                    <h3 className="text-sm font-bold text-[#0F172A] leading-snug">{g.title}</h3>
                    <p className="mt-2 text-xs text-slate-600 leading-relaxed">{g.desc}</p>
                  </div>
                  <Link
                    to={g.link.to}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:text-amber-800"
                  >
                    <span>{g.link.label}</span>
                    <ArrowRight className="w-3 h-3" />
                  </Link>
                </ElevatedCard>
              );
            })}
          </div>

          {/* Carte dédiée contact direct WhatsApp */}
          <ElevatedCard
            lift={-5}
            hoverScale={1.012}
            tone="amber"
            spotlight={false}
            className="lg:col-span-5 rounded-2xl bg-gradient-to-br from-[#0F172A] via-[#152842] to-[#1E3A5F] text-white p-6 sm:p-8 flex flex-col justify-between gap-6 border border-slate-800"
          >
            <div className="space-y-3">
              <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-xs font-semibold">
                <MessageCircle className="w-3.5 h-3.5" />
                <span>Réponse directe WhatsApp</span>
              </span>
              <h2 id="guarantees-heading" className="text-xl sm:text-2xl font-bold leading-snug">
                Une question avant de commander ?
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed">
                Discutez directement avec un conseiller à Abidjan pour vérifier un produit, une photo réelle ou votre créneau de livraison.
              </p>
              <p className="text-xs text-slate-400 font-mono">
                Lun – Sam · 08h00 à 19h00 · {displayPhone || whatsappPhone || '+225 07 00 00 00 00'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <motion.a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                whileHover={{ scale: 1.03, y: -2 }}
                whileTap={{ scale: 0.97 }}
                transition={{ duration: 0.2 }}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm shadow-lg shadow-emerald-950/30 transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Écrire sur WhatsApp</span>
              </motion.a>
              <Link to="/suivi-commande">
                <Button variant="secondary" size="md" className="bg-white/10 border-white/20 text-white hover:bg-white/20">
                  Suivre un colis
                </Button>
              </Link>
            </div>
          </ElevatedCard>
        </div>
      </ScrollReveal>
    </section>
  );
}

export interface VerifiedReview {
  id: string;
  orderNumberMasked: string;
  authorInitials: string;
  commune: string;
  rating: number;
  comment: string;
  deliveredAt: string;
  productName: string;
}

/**
 * Section 5 — Avis clients vérifiés (post-livraison uniquement).
 * Règle métier stricte : aucun faux avis inventé ; seuls les retours liés à une commande
 * au statut `delivered` sont affichés dans le carrousel.
 */
export function VerifiedReviewsSection({ reviews = [] }: { reviews?: VerifiedReview[] }) {
  return (
    <section aria-labelledby="verified-reviews-heading" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
      <ScrollReveal>
        {reviews.length > 0 ? (
          <MotionCarousel
            items={reviews}
            getKey={(r) => r.id}
            ariaLabel="Avis clients vérifiés"
            itemClassName="w-[86%] sm:w-[48%] lg:w-[32%]"
            autoplayMs={6000}
            headerLeft={
              <div>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-700">
                  <BadgeCheck className="w-3.5 h-3.5" />
                  <span>Commandes livrées uniquement</span>
                </span>
                <h2 id="verified-reviews-heading" className="mt-1.5 text-2xl font-bold text-[#0F172A]">
                  Avis clients vérifiés
                </h2>
              </div>
            }
            renderItem={(r) => (
              <ElevatedCard className="h-full bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-0.5 text-amber-500" aria-label={`Note ${r.rating} sur 5`}>
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Star key={i} className={`w-3.5 h-3.5 ${i < r.rating ? 'fill-amber-500' : 'text-slate-200'}`} />
                      ))}
                    </div>
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                      <BadgeCheck className="w-3 h-3" />
                      Livrée
                    </span>
                  </div>
                  <p className="text-sm text-slate-700 leading-relaxed">« {r.comment} »</p>
                </div>
                <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                  <span className="font-semibold text-[#0F172A]">
                    {r.authorInitials} · {r.commune}
                  </span>
                  <span className="font-mono text-[11px]">{r.orderNumberMasked}</span>
                </div>
              </ElevatedCard>
            )}
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 elevation-card">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div className="space-y-2 max-w-2xl">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
                  <BadgeCheck className="w-3.5 h-3.5" />
                  <span>Charte zéro faux avis · Post-livraison uniquement</span>
                </div>
                <h2 id="verified-reviews-heading" className="text-xl sm:text-2xl font-bold text-[#0F172A]">
                  Avis clients vérifiés
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Par transparence, nous ne publions aucun témoignage artificiel. Les avis apparaissent ici
                  exclusivement après la réception effective d’une commande passée au statut{' '}
                  <code className="px-1.5 py-0.5 rounded bg-slate-100 text-xs font-mono text-[#0F172A]">
                    livrée
                  </code>
                  .
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2.5 shrink-0">
                {[
                  { label: 'Commande réelle', icon: ShoppingCart },
                  { label: 'Statut livrée', icon: Truck },
                  { label: 'Avis publié', icon: BadgeCheck },
                ].map((badge) => {
                  const Icon = badge.icon;
                  return (
                    <motion.div
                      key={badge.label}
                      whileHover={{ y: -3, scale: 1.03 }}
                      transition={{ duration: 0.2 }}
                      className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-3 text-center flex flex-col items-center gap-1.5"
                    >
                      <Icon className="w-4 h-4 text-[#1E3A5F]" />
                      <span className="text-[11px] font-medium text-slate-700 leading-tight">{badge.label}</span>
                    </motion.div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </ScrollReveal>
    </section>
  );
}
