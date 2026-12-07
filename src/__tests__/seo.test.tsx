import { describe, expect, it, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ProductDetailPage } from '../pages/product/ProductDetailPage';
import { ShopPage } from '../pages/shop/ShopPage';
import { validateImageFile } from '../utils/imageCompression';

function getJsonLdScripts(): Array<Record<string, unknown>> {
  return Array.from(document.head.querySelectorAll('script[type="application/ld+json"]')).map((el) =>
    JSON.parse(el.textContent || '{}')
  );
}

describe('SEO dynamique & JSON-LD Schema.org', () => {
  it('injecte <title>, <meta description> et JSON-LD Product + BreadcrumbList sur ProductDetailPage', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/delivery/zones')) {
        return new Response(JSON.stringify({ success: true, data: [] }), { status: 200 });
      }
      if (url.includes('/store/settings')) {
        return new Response(JSON.stringify({ success: true, data: { whatsapp: '+2250700000000' } }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            id: 'p1',
            category_id: 'c1',
            category_name: 'Éclairage et confort',
            category_slug: 'eclairage-et-confort',
            sku: 'IVM-EC-008',
            slug: 'lampe-solaire-avec-detecteur',
            name: 'Lampe solaire avec détecteur',
            short_description: 'Projecteur mural solaire étanche IP65.',
            description: 'Éclairage autonome haute luminosité.',
            sale_price_xof: 19000,
            compare_at_price_xof: null,
            promo_label: null,
            is_featured: 1,
            available_stock: 12,
            seo_title: 'Lampe solaire IP65 Abidjan',
            seo_description: 'Projecteur solaire étanche livré en 24h à Abidjan (COD).',
            image_url: 'https://cdn.example.com/lampe.webp',
            images: [],
            variants: [],
            similar: [],
          },
        }),
        { status: 200 }
      );
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/produit/lampe-solaire-avec-detecteur']}>
          <Routes>
            <Route path="/produit/:slug" element={<ProductDetailPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => expect(document.title).toBe('Lampe solaire IP65 Abidjan — IvoireMarché'));
    const metaDesc = document.head.querySelector('meta[name="description"]')?.getAttribute('content');
    expect(metaDesc).toBe('Projecteur solaire étanche livré en 24h à Abidjan (COD).');

    const schemas = getJsonLdScripts();
    const productLd = schemas.find((s) => s['@type'] === 'Product');
    expect(productLd).toBeDefined();
    expect(productLd?.sku).toBe('IVM-EC-008');
    expect((productLd?.offers as Record<string, unknown>)?.priceCurrency).toBe('XOF');
    expect((productLd?.offers as Record<string, unknown>)?.price).toBe(19000);
    expect((productLd?.offers as Record<string, unknown>)?.availability).toBe('https://schema.org/InStock');

    const breadcrumbLd = schemas.find((s) => s['@type'] === 'BreadcrumbList');
    expect(breadcrumbLd).toBeDefined();
  });

  it('met à jour <title>, <meta description> et JSON-LD CollectionPage sur /categorie/:slug', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/categories')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: [
              {
                id: 'c1',
                name: 'Maison et cuisine',
                slug: 'maison-et-cuisine',
                description: 'Ustensiles pratiques pour la cuisine moderne.',
                image_url: '/img/cat.jpg',
                display_order: 1,
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            items: [
              {
                id: 'p1',
                category_id: 'c1',
                category_name: 'Maison et cuisine',
                category_slug: 'maison-et-cuisine',
                sku: 'IVM-MC-001',
                slug: 'hachoir-manuel',
                name: 'Hachoir manuel',
                short_description: 'Rapide',
                sale_price_xof: 12000,
                compare_at_price_xof: null,
                promo_label: null,
                is_featured: 0,
                available_stock: 4,
                image_url: null,
              },
            ],
            pagination: { page: 1, total: 1, total_pages: 1 },
          },
        }),
        { status: 200 }
      );
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/categorie/maison-et-cuisine']}>
          <Routes>
            <Route path="/categorie/:slug" element={<ShopPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => expect(document.title).toContain('Maison et cuisine'));
    const schemas = getJsonLdScripts();
    const collection = schemas.find((s) => s['@type'] === 'CollectionPage');
    expect(collection).toBeDefined();
    expect((collection?.mainEntity as Record<string, unknown>)?.numberOfItems).toBe(1);
  });

  it('valide les types MIME et tailles avant upload image admin', () => {
    const ok = new File([new Uint8Array(100)], 'photo.webp', { type: 'image/webp' });
    expect(validateImageFile(ok, 'product-images')).toBeNull();

    const pdf = new File([new Uint8Array(100)], 'doc.pdf', { type: 'application/pdf' });
    expect(validateImageFile(pdf, 'product-images')).toMatch(/Format non autorisé/i);

    const empty = new File([], 'empty.png', { type: 'image/png' });
    expect(validateImageFile(empty, 'category-images')).toMatch(/vide/i);
  });
});
