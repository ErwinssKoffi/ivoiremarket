import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { Clock, MapPin, Truck } from 'lucide-react';
import { apiRequest } from '../../services/api';
import type { DeliveryZone } from '../../types';
import { useCartStore } from '../../stores/cartStore';
import { formatXOF } from '../../utils/format';
import { EASE_EDITORIAL } from '../motion/MotionPrimitives';

interface DeliveryEstimatorProps {
  subtotalXof: number;
  variant?: 'card' | 'compact';
  className?: string;
  idPrefix?: string;
}

/**
 * Estimateur de livraison intégré (fiche produit, tiroir panier, page panier).
 * Synchronise la zone choisie dans cartStore pour pré-remplir automatiquement le checkout.
 */
export function DeliveryEstimator({
  subtotalXof,
  variant = 'card',
  className = '',
  idPrefix = 'estimator',
}: DeliveryEstimatorProps) {
  const { selectedZoneId, setSelectedZoneId } = useCartStore();

  const zonesQuery = useQuery({
    queryKey: ['public-delivery-zones'],
    queryFn: () => apiRequest<DeliveryZone[]>('/delivery/zones'),
    staleTime: 5 * 60 * 1000,
  });

  const zones = zonesQuery.data || [];

  const { abidjanZones, interiorZones } = useMemo(() => {
    const abidjan: DeliveryZone[] = [];
    const interior: DeliveryZone[] = [];
    for (const z of zones) {
      if (z.city.toLowerCase() === 'abidjan') {
        abidjan.push(z);
      } else {
        interior.push(z);
      }
    }
    return { abidjanZones: abidjan, interiorZones: interior };
  }, [zones]);

  const selectedZone = useMemo(
    () => zones.find((z) => z.id === selectedZoneId) || null,
    [zones, selectedZoneId]
  );

  const fee = selectedZone ? selectedZone.delivery_fee_xof : null;
  const totalEstimated = fee !== null ? subtotalXof + fee : null;
  const selectId = `${idPrefix}-delivery-zone`;

  if (variant === 'compact') {
    return (
      <div className={`rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5 ${className}`}>
        <div className="flex items-center justify-between gap-2">
          <label htmlFor={selectId} className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F172A]">
            <Truck className="w-3.5 h-3.5 text-amber-600" />
            <span>Estimer la livraison</span>
          </label>
          {selectedZone && (
            <span className="text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
              {selectedZone.estimated_delivery}
            </span>
          )}
        </div>

        <select
          id={selectId}
          aria-label="Estimer la livraison selon votre commune"
          value={selectedZoneId}
          onChange={(e) => setSelectedZoneId(e.target.value)}
          disabled={zonesQuery.isLoading}
          className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-[#0F172A] focus:bg-white focus:border-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#0F172A]/10 transition-colors"
        >
          <option value="">
            {zonesQuery.isLoading ? 'Chargement des zones...' : 'Choisir ma commune ou ville...'}
          </option>
          {abidjanZones.length > 0 && (
            <optgroup label="Abidjan (Livraison 24h)">
              {abidjanZones.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.commune} — {formatXOF(z.delivery_fee_xof)} ({z.estimated_delivery})
                </option>
              ))}
            </optgroup>
          )}
          {interiorZones.length > 0 && (
            <optgroup label="Villes de l’intérieur (48–72h)">
              {interiorZones.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.city} — {formatXOF(z.delivery_fee_xof)} ({z.estimated_delivery})
                </option>
              ))}
            </optgroup>
          )}
        </select>

        <AnimatePresence mode="wait">
          {selectedZone && totalEstimated !== null ? (
            <motion.div
              key={selectedZone.id}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.22, ease: EASE_EDITORIAL }}
              className="pt-2 border-t border-slate-100 space-y-1 text-xs"
            >
              <div className="flex justify-between text-slate-600">
                <span>Livraison ({selectedZone.commune})</span>
                <span className="font-mono font-medium tabular-nums text-[#0F172A]">
                  {formatXOF(selectedZone.delivery_fee_xof)}
                </span>
              </div>
              <div className="flex justify-between font-semibold text-[#0F172A]">
                <span>Total estimé COD</span>
                <span className="font-mono font-bold tabular-nums text-amber-700">
                  {formatXOF(totalEstimated)}
                </span>
              </div>
            </motion.div>
          ) : (
            <motion.p
              key="empty"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="text-[11px] text-slate-500"
            >
              Abidjan dès 1 000 FCFA (24h) · Intérieur dès 3 000 FCFA (48–72h).
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    );
  }

  return (
    <div
      className={`rounded-xl border border-slate-200 bg-slate-50/80 p-4 sm:p-5 space-y-3.5 transition-shadow duration-300 hover:border-slate-300 hover:shadow-sm ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
            <MapPin className="w-4 h-4" />
          </div>
          <div>
            <label htmlFor={selectId} className="block text-sm font-semibold text-[#0F172A]">
              Estimateur de livraison
            </label>
            <p className="text-[11px] text-slate-500">
              Connaissez le tarif exact et le total à payer avant de commander
            </p>
          </div>
        </div>
      </div>

      <select
        id={selectId}
        aria-label="Sélectionner votre commune ou ville pour estimer la livraison"
        value={selectedZoneId}
        onChange={(e) => setSelectedZoneId(e.target.value)}
        disabled={zonesQuery.isLoading}
        className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-[#0F172A] focus:border-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#0F172A]/10 transition-colors"
      >
        <option value="">
          {zonesQuery.isLoading ? 'Chargement des zones...' : 'Sélectionnez votre commune / ville...'}
        </option>
        {abidjanZones.length > 0 && (
          <optgroup label="Abidjan · Livraison express 24h">
            {abidjanZones.map((z) => (
              <option key={z.id} value={z.id}>
                {z.commune} ({z.neighborhood}) — {formatXOF(z.delivery_fee_xof)}
              </option>
            ))}
          </optgroup>
        )}
        {interiorZones.length > 0 && (
          <optgroup label="Villes de l’intérieur · 48h – 72h">
            {interiorZones.map((z) => (
              <option key={z.id} value={z.id}>
                {z.city} ({z.neighborhood}) — {formatXOF(z.delivery_fee_xof)}
              </option>
            ))}
          </optgroup>
        )}
      </select>

      <AnimatePresence mode="wait">
        {selectedZone && totalEstimated !== null ? (
          <motion.div
            key={selectedZone.id}
            initial={{ opacity: 0, y: 8, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.28, ease: EASE_EDITORIAL }}
            className="rounded-xl bg-white border border-slate-200 p-3.5 space-y-2 shadow-xs"
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 text-slate-600">
                <Clock className="w-3.5 h-3.5 text-[#1E3A5F]" />
                <span>Délai estimé : <strong className="text-[#0F172A]">{selectedZone.estimated_delivery}</strong></span>
              </span>
              <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
                + {formatXOF(selectedZone.delivery_fee_xof)}
              </span>
            </div>

            {selectedZone.instructions && (
              <p className="text-[11px] text-slate-500 leading-snug">{selectedZone.instructions}</p>
            )}

            <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-sm">
              <span className="font-medium text-slate-700">Total estimé à la livraison</span>
              <span className="font-mono font-bold text-amber-700 tabular-nums">
                {formatXOF(totalEstimated)}
              </span>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="hint"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600"
          >
            <span className="px-2 py-1 rounded-md bg-white border border-slate-200">
              Abidjan : <strong>24h</strong> (dès 1 000 FCFA)
            </span>
            <span className="px-2 py-1 rounded-md bg-white border border-slate-200">
              Intérieur : <strong>48–72h</strong> (dès 3 000 FCFA)
            </span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
