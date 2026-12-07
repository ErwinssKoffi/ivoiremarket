import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HomePage } from '../pages/storefront/HomePage';
import { ProductDetailPage } from '../pages/product/ProductDetailPage';
import { CheckoutPage } from '../pages/checkout/CheckoutPage';
import { CartDrawer } from '../components/cart/CartDrawer';
import { useCartStore } from '../stores/cartStore';
import { buildWhatsAppUrl, computeSavings } from '../utils/whatsapp';

const MOCK_ZONES = [
  {
    id: 'z-plateau',
    city: 'Abidjan',
    commune: 'Plateau',
    neighborhood: 'Centre des affaires',
    delivery_fee_xof: 1000,
    estimated_delivery: 'Même jour (2h-4h)',
    instructions: 'Livraison prioritaire heures de bureau',
  },
  {
    id: 'z-cocody',
    city: 'Abidjan',
    commune: 'Cocody',
    neighborhood: 'Riviera / Angré',
    delivery_fee_xof: 1500,
    estimated_delivery: 'Même jour ou 24h',
    instructions: 'Appel 30 min avant passage',
  },
  {
    id: 'z-bouake',
    city: 'Bouaké',
    commune: 'Bouaké',
    neighborhood: 'Commerce / Air France',
    delivery_fee_xof: 3500,
    estimated_delivery: '48h - 72h',
    instructions: 'Expédition compagnie routière',
  },
];

const MOCK_PROMO_PRODUCT = {
  id: 'p-promo',
  category_id: 'c1',
  category_name: 'Éclairage et confort',
  category_slug: 'eclairage-et-confort',
  sku: 'IVM-EC-008',
  slug: 'lampe-solaire-avec-detecteur',
  name: 'Lampe solaire avec détecteur',
  short_description: 'Projecteur mural solaire étanche IP65.',
  description: 'Éclairage autonome haute luminosité.',
  sale_price_xof: 15000,
  compare_at_price_xof: 19000,
  promo_label: 'Promo Abidjan',
  is_featured: 1,
  available_stock: 10,
  image_url: '/src/assets/images/cat_eclairage_confort_1796663552108.jpg',
  images: [
    { id: 'img-1', image_url: '/img1.jpg', alt_text: 'Vue 1', display_order: 0 },
    { id: 'img-2', image_url: '/img2.jpg', alt_text: 'Vue 2', display_order: 1 },
  ],
  variants: [],
  similar: [],
};

const MOCK_CATEGORIES = [
  {
    id: 'c1',
    name: 'Éclairage et confort',
    slug: 'eclairage-et-confort',
    description: 'LED et solaire autonome.',
    image_url: '/src/assets/images/cat_eclairage_confort_1796663552108.jpg',
    display_order: 1,
    product_count: 1,
  },
  {
    id: 'c2',
    name: 'Maison et cuisine',
    slug: 'maison-et-cuisine',
    description: 'Ustensiles pratiques.',
    image_url: '/src/assets/images/cat_maison_cuisine_1796663550695.jpg',
    display_order: 2,
    product_count: 0,
  },
];

function createQC() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

describe('Utilitaires WhatsApp & économies FCFA', () => {
  it('formate un lien wa.me normalisé avec message encodé', () => {
    const url = buildWhatsAppUrl('07 11 22 33 44', 'Bonjour IvoireMarché');
    expect(url).toBe('https://wa.me/2250711223344?text=Bonjour%20IvoireMarch%C3%A9');
  });

  it('calcule correctement l’économie réelle en FCFA et en pourcentage', () => {
    expect(computeSavings(15000, 19000)).toEqual({ amountXof: 4000, percent: 21 });
    expect(computeSavings(19000, 19000)).toBeNull();
    expect(computeSavings(19000, null)).toBeNull();
  });
});

describe('HomePage — Sections COD, carrousels & simulateur de livraison', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useCartStore.setState({ items: [], favorites: [], recentlyViewed: [], selectedZoneId: '', drawerOpen: false });
  });

  it('affiche les 4 étapes Comment ça marche, Promotions (économie FCFA), Vedettes, Simulateur et garanties WhatsApp', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/banners')) return new Response(JSON.stringify({ success: true, data: [] }), { status: 200 });
      if (url.includes('/categories')) return new Response(JSON.stringify({ success: true, data: MOCK_CATEGORIES }), { status: 200 });
      if (url.includes('/delivery/zones')) return new Response(JSON.stringify({ success: true, data: MOCK_ZONES }), { status: 200 });
      if (url.includes('/store/settings')) {
        return new Response(
          JSON.stringify({ success: true, data: { whatsapp: '+225 07 88 99 00 11', phone: '+225 07 88 99 00 11', address: 'Cocody Angré' } }),
          { status: 200 }
        );
      }
      if (url.includes('/products?promo=true') || url.includes('/products?featured=true') || url.includes('/products?limit=')) {
        return new Response(
          JSON.stringify({ success: true, data: { items: [MOCK_PROMO_PRODUCT] } }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ success: true, data: [] }), { status: 200 });
    });

    render(
      <QueryClientProvider client={createQC()}>
        <MemoryRouter>
          <HomePage />
        </MemoryRouter>
      </QueryClientProvider>
    );

    // 1. Comment ça marche (4 étapes)
    expect(screen.getByText(/Comment ça marche/i)).toBeInTheDocument();
    expect(screen.getByText('Commandez sans créer de compte')).toBeInTheDocument();
    expect(screen.getByText('Confirmation par appel')).toBeInTheDocument();
    expect(screen.getByText('Vérifiez le colis devant le livreur')).toBeInTheDocument();
    expect(screen.getByText('Payez en FCFA à la réception')).toBeInTheDocument();

    // 2. Promotions avec économie réelle en FCFA + Produits vedettes
    await waitFor(() => expect(screen.getByText('Promotions actives en FCFA')).toBeInTheDocument());
    expect(screen.getAllByText(/Économisez 4[\s\u00a0\u202f]000 FCFA/i).length).toBeGreaterThan(0);
    expect(screen.getByText('Produits vedettes')).toBeInTheDocument();

    // 3. Simulateur de livraison : bascule Abidjan -> Intérieur
    const regionTablist = screen.getByRole('tablist', { name: /Filtrer par région de livraison/i });
    const interiorTab = within(regionTablist).getByRole('tab', { name: /Intérieur · 48–72h/i });
    await user.click(interiorTab);
    await waitFor(() => {
      expect(useCartStore.getState().selectedZoneId).toBe('z-bouake');
    });

    // 4. Garanties & lien WhatsApp configuré
    const waLink = screen.getByRole('link', { name: /Écrire sur WhatsApp/i });
    expect(waLink.getAttribute('href')).toContain('https://wa.me/2250788990011');

    // 5. Avis vérifiés (charte zéro faux avis)
    expect(screen.getByText(/Charte zéro faux avis/i)).toBeInTheDocument();

    // 6. Contrôle slide Hero suivant
    const nextHeroBtn = screen.getByRole('button', { name: /Diapositive suivante/i });
    await user.click(nextHeroBtn);
    await waitFor(() => expect(screen.getByText(/02 \/ 03/)).toBeInTheDocument());
  });
});

describe('ProductDetailPage — Barre sticky mobile, estimateur de livraison & récemment consultés', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useCartStore.setState({ items: [], favorites: [], recentlyViewed: [], selectedZoneId: '', drawerOpen: false });
  });

  it('calcule le total estimé avec livraison, affiche la barre sticky mobile WhatsApp et enregistre le produit consulté', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/delivery/zones')) {
        return new Response(JSON.stringify({ success: true, data: MOCK_ZONES }), { status: 200 });
      }
      if (url.includes('/store/settings')) {
        return new Response(JSON.stringify({ success: true, data: { whatsapp: '+2250701020304' } }), { status: 200 });
      }
      return new Response(JSON.stringify({ success: true, data: MOCK_PROMO_PRODUCT }), { status: 200 });
    });

    render(
      <QueryClientProvider client={createQC()}>
        <MemoryRouter initialEntries={['/produit/lampe-solaire-avec-detecteur']}>
          <Routes>
            <Route path="/produit/:slug" element={<ProductDetailPage />} />
            <Route path="/commande" element={<div>Page commande</div>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Lampe solaire avec détecteur' })).toBeInTheDocument());

    // Produit enregistré dans recentlyViewed
    await waitFor(() => {
      expect(useCartStore.getState().recentlyViewed[0]?.id).toBe('p-promo');
    });

    // Barre sticky mobile avec prix, WhatsApp et bouton Commander
    const stickyBar = screen.getByTestId('mobile-sticky-buy-bar');
    expect(within(stickyBar).getByText(/15[\s\u00a0\u202f]000 FCFA/i)).toBeInTheDocument();
    const waSticky = within(stickyBar).getByRole('link', { name: /Question sur WhatsApp/i });
    expect(waSticky.getAttribute('href')).toContain('IVM-EC-008');

    // Estimateur de livraison : sélection de Cocody (+1 500 FCFA => 16 500 FCFA)
    const select = screen.getByLabelText(/Sélectionner votre commune ou ville/i);
    await user.selectOptions(select, 'z-cocody');
    await waitFor(() => {
      expect(screen.getByText(/16[\s\u00a0\u202f]500 FCFA/i)).toBeInTheDocument();
    });
    expect(useCartStore.getState().selectedZoneId).toBe('z-cocody');
  });
});

describe('CartDrawer & CheckoutPage — Estimateur et mini-FAQ contextuelle', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useCartStore.setState({
      items: [
        {
          productId: 'p-promo',
          slug: 'lampe-solaire-avec-detecteur',
          name: 'Lampe solaire avec détecteur',
          sku: 'IVM-EC-008',
          indicativePriceXof: 15000,
          imageUrl: null,
          quantity: 1,
          maxStock: 10,
        },
      ],
      favorites: [],
      recentlyViewed: [],
      selectedZoneId: 'z-cocody',
      drawerOpen: true,
    });
  });

  it('affiche le total estimé COD dans CartDrawer puis la mini-FAQ interactive au checkout', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/delivery/zones')) {
        return new Response(JSON.stringify({ success: true, data: MOCK_ZONES }), { status: 200 });
      }
      return new Response(JSON.stringify({ success: true, data: { items: [] } }), { status: 200 });
    });

    const { unmount } = render(
      <QueryClientProvider client={createQC()}>
        <MemoryRouter>
          <CartDrawer />
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => expect(screen.getByText(/Total estimé COD/i)).toBeInTheDocument());
    expect(screen.getByText(/16[\s\u00a0\u202f]500 FCFA/i)).toBeInTheDocument();
    unmount();

    render(
      <QueryClientProvider client={createQC()}>
        <MemoryRouter initialEntries={['/commande']}>
          <Routes>
            <Route path="/commande" element={<CheckoutPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(screen.getByText('Puis-je ouvrir le colis avant de payer ?')).toBeInTheDocument();
    const cancelBtn = screen.getByRole('button', { name: /Puis-je annuler avant le départ du livreur/i });
    await user.click(cancelBtn);
    await waitFor(() => {
      expect(screen.getByText(/Oui, sans frais/i)).toBeInTheDocument();
    });
  });
});
