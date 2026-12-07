import { useEffect } from 'react';

export const DEFAULT_SEO_TITLE =
  "IvoireMarché — Boutique E-Commerce en Côte d'Ivoire (Paiement à la livraison)";
export const DEFAULT_SEO_DESCRIPTION =
  "Marketplace e-commerce professionnelle en Côte d'Ivoire. Produits sélectionnés pour la maison, la téléphonie, l'éclairage, la beauté et l'automobile. Paiement à la livraison à Abidjan et dans toute la Côte d'Ivoire.";

export interface PageSEOOptions {
  title: string;
  description: string;
  canonicalPath?: string;
  ogType?: 'website' | 'product';
  ogImage?: string | null;
  jsonLd?: Record<string, unknown> | Array<Record<string, unknown>> | null;
}

function setMetaTag(attr: 'name' | 'property', key: string, value: string) {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', value);
}

function setCanonicalLink(href: string) {
  let link = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

export function resolveAbsoluteUrl(pathOrUrl: string): string {
  if (!pathOrUrl) return '';
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://ivoiremarche.ci';
  return `${origin}${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}`;
}

/**
 * Met à jour dynamiquement `<title>`, `<meta name="description">`, Open Graph,
 * `<link rel="canonical">` et injecte un script JSON-LD Schema.org nettoyé au démontage.
 */
export function usePageSEO({
  title,
  description,
  canonicalPath,
  ogType = 'website',
  ogImage,
  jsonLd,
}: PageSEOOptions) {
  const serializedJsonLd = jsonLd ? JSON.stringify(jsonLd) : '';

  useEffect(() => {
    if (typeof document === 'undefined') return;

    document.title = title;
    setMetaTag('name', 'description', description);
    setMetaTag('property', 'og:title', title);
    setMetaTag('property', 'og:description', description);
    setMetaTag('property', 'og:type', ogType);

    if (ogImage) {
      setMetaTag('property', 'og:image', resolveAbsoluteUrl(ogImage));
    }

    if (canonicalPath) {
      setCanonicalLink(resolveAbsoluteUrl(canonicalPath));
    }

    // Nettoyer les anciens scripts JSON-LD gérés par ce hook
    document.head.querySelectorAll('script[data-seo-jsonld="true"]').forEach((node) => node.remove());

    if (serializedJsonLd) {
      const parsed = JSON.parse(serializedJsonLd) as
        | Record<string, unknown>
        | Array<Record<string, unknown>>;
      const entries = Array.isArray(parsed) ? parsed : [parsed];
      for (const entry of entries) {
        const script = document.createElement('script');
        script.type = 'application/ld+json';
        script.setAttribute('data-seo-jsonld', 'true');
        script.textContent = JSON.stringify(entry);
        document.head.appendChild(script);
      }
    }

    return () => {
      document.head.querySelectorAll('script[data-seo-jsonld="true"]').forEach((node) => node.remove());
    };
  }, [title, description, canonicalPath, ogType, ogImage, serializedJsonLd]);
}
