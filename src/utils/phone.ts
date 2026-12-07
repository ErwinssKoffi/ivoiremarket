/**
 * Validation & normalisation des numéros de téléphone de Côte d'Ivoire
 * (plan de numérotation à 10 chiffres : préfixes mobiles 01, 05, 07 et fixes 21, 25, 27).
 */

const CI_VALID_PREFIXES = new Set(['01', '05', '07', '21', '25', '27']);

export function stripPhoneFormatting(raw: string): string {
  return raw.replace(/[\s().-]+/g, '').trim();
}

export function normalizeCIPhone(raw: string): string {
  const cleaned = stripPhoneFormatting(raw);
  if (cleaned.startsWith('00225')) {
    return `+225${cleaned.slice(5)}`;
  }
  if (cleaned.startsWith('+225')) {
    return cleaned;
  }
  if (cleaned.startsWith('225') && cleaned.length === 13) {
    return `+${cleaned}`;
  }
  if (/^\d{10}$/.test(cleaned)) {
    return `+225${cleaned}`;
  }
  return cleaned;
}

export function isValidCIPhone(raw: string): boolean {
  const normalized = normalizeCIPhone(raw);
  if (!/^\+225\d{10}$/.test(normalized)) {
    return false;
  }
  const localTen = normalized.slice(4);
  return CI_VALID_PREFIXES.has(localTen.slice(0, 2));
}
