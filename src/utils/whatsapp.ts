import { normalizeCIPhone } from './phone';

const DEFAULT_WHATSAPP_RAW = '+2250700000000';

/**
 * Construit un lien WhatsApp sécurisé (https://wa.me/...) avec message pré-rempli.
 */
export function buildWhatsAppUrl(rawPhone: string | undefined | null, message: string): string {
  const source = (rawPhone || '').trim() || DEFAULT_WHATSAPP_RAW;
  const normalized = normalizeCIPhone(source);
  const digits = (normalized || source).replace(/\D/g, '') || '2250700000000';
  const encoded = encodeURIComponent(message.trim());
  return encoded ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/${digits}`;
}

/**
 * Calcule l'économie réelle entière en FCFA et en pourcentage entre un prix barré et le prix actuel.
 */
export function computeSavings(
  salePriceXof: number,
  compareAtPriceXof?: number | null
): { amountXof: number; percent: number } | null {
  if (!compareAtPriceXof || !Number.isFinite(compareAtPriceXof) || compareAtPriceXof <= salePriceXof) {
    return null;
  }
  const amountXof = Math.round(compareAtPriceXof - salePriceXof);
  if (amountXof <= 0) return null;
  const percent = Math.max(1, Math.round((amountXof / compareAtPriceXof) * 100));
  return { amountXof, percent };
}
