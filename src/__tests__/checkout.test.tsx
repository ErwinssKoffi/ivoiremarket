import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { isValidCIPhone, normalizeCIPhone } from '../utils/phone';
import { CheckoutPage } from '../pages/checkout/CheckoutPage';
import { useCartStore } from '../stores/cartStore';
import { useCustomerAuthStore } from '../stores/customerAuthStore';
import type { CustomerAccount } from '../types';

const MOCK_ZONES = [
  {
    id: 'zone-cocody',
    city: 'Abidjan',
    commune: 'Cocody',
    neighborhood: 'Riviera / Angré',
    delivery_fee_xof: 1500,
    estimated_delivery: 'Même jour ou 24h',
    instructions: 'Appel 30 min avant',
  },
  {
    id: 'zone-bouake',
    city: 'Bouaké',
    commune: 'Bouaké',
    neighborhood: 'Commerce',
    delivery_fee_xof: 3500,
    estimated_delivery: '48h - 72h',
    instructions: 'Compagnie routière',
  },
];

const MOCK_CUSTOMER: CustomerAccount = {
  id: 'acc-1',
  customer_id: 'cust-1',
  first_name: 'Awa',
  last_name: 'Diallo',
  full_name: 'Awa Diallo',
  email: 'awa@exemple.ci',
  phone: '+2250744556677',
  default_zone_id: null,
  default_address: '',
  default_landmark: '',
  created_at: '2026-12-07T00:00:00Z',
};

function renderCheckout() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/commande']}>
        <Routes>
          <Route path="/commande" element={<CheckoutPage />} />
          <Route path="/connexion" element={<div>Page Connexion Client</div>} />
          <Route path="/inscription" element={<div>Page Inscription Client</div>} />
          <Route path="/commande/confirmation/:orderNumber" element={<div>Confirmation affichée</div>} />
          <Route path="/boutique" element={<div>Boutique</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('Validation téléphone Côte d’Ivoire (phone.ts)', () => {
  it('accepte les formats mobiles et fixes CI à 10 chiffres, +225 et 00225', () => {
    for (const phone of [
      '07 01 02 03 04',
      '0501020304',
      '01-44-55-66-77',
      '+225 07 88 99 00 11',
      '00225 05 12 34 56 78',
      '2250112345678',
      '27 22 44 55 66',
      '21 35 10 20 30',
      '25 20 00 11 22',
    ]) {
      expect(isValidCIPhone(phone), `Devrait accepter ${phone}`).toBe(true);
    }
    expect(normalizeCIPhone('07 01 02 03 04')).toBe('+2250701020304');
    expect(normalizeCIPhone('00225 05-12-34-56-78')).toBe('+2250512345678');
  });

  it('rejette les numéros trop courts, étrangers ou au préfixe inexistant en CI', () => {
    for (const bad of [
      '',
      '07 01 02 03',
      '09 01 02 03 04',
      '06 12 34 56 78',
      '+33 6 12 34 56 78',
      '070102030499',
      'bonjour12345',
    ]) {
      expect(isValidCIPhone(bad), `Devrait rejeter ${bad}`).toBe(false);
    }
  });
});

describe('CheckoutPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    useCartStore.setState({ items: [], favorites: [], recentlyViewed: [], selectedZoneId: '', drawerOpen: false });
    useCustomerAuthStore.setState({ token: null, customer: null, hydrated: true });
  });

  it('affiche un état vide lorsque le panier ne contient aucun article', () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ success: true, data: MOCK_ZONES }), { status: 200 })
    );
    renderCheckout();
    expect(screen.getByText(/Aucun article à commander/i)).toBeInTheDocument();
  });

  it('exige l’authentification avant validation quand le client n’est pas connecté', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/delivery/zones')) {
        return new Response(JSON.stringify({ success: true, data: MOCK_ZONES }), { status: 200 });
      }
      if (url.endsWith('/auth/login') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({ success: true, data: { token: 'cust-tok-1', customer: MOCK_CUSTOMER } }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ success: false }), { status: 404 });
    });

    useCartStore.setState({
      items: [
        {
          productId: 'p1',
          slug: 'mini-ring-light',
          name: 'Mini ring light',
          sku: 'IVM-TC-005',
          indicativePriceXof: 14000,
          imageUrl: null,
          quantity: 1,
          maxStock: 10,
        },
      ],
    });

    renderCheckout();

    expect(screen.getByText(/Authentifiez-vous avant de valider votre commande/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /CONFIRMER MA COMMANDE/i })).not.toBeInTheDocument();

    const loginLink = screen.getByRole('link', { name: /Page de connexion/i });
    const registerLink = screen.getByRole('link', { name: /Créer un compte/i });
    expect(loginLink).toHaveAttribute('href', '/connexion?redirect=/commande');
    expect(registerLink).toHaveAttribute('href', '/inscription?redirect=/commande');

    // Connexion rapide intégrée déverrouille immédiatement le formulaire pré-rempli
    await user.type(screen.getByLabelText(/E-mail ou téléphone ivoirien/i), 'awa@exemple.ci');
    await user.type(screen.getByLabelText(/^Mot de passe \*/i), 'MonPass2026');
    await user.click(screen.getByRole('button', { name: /Me connecter et accéder à la validation/i }));

    expect(await screen.findByRole('button', { name: /CONFIRMER MA COMMANDE/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/Prénom/i)).toHaveValue('Awa');
    expect(screen.getByLabelText(/^Nom \*/i)).toHaveValue('Diallo');
  });

  it('bloque la soumission pour un téléphone ivoirien invalide (client connecté)', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ success: true, data: MOCK_ZONES }), { status: 200 })
    );

    useCustomerAuthStore.setState({ token: 'cust-tok-1', customer: MOCK_CUSTOMER, hydrated: true });
    useCartStore.setState({
      items: [
        {
          productId: 'p1',
          slug: 'mini-ring-light',
          name: 'Mini ring light',
          sku: 'IVM-TC-005',
          indicativePriceXof: 15000,
          imageUrl: null,
          quantity: 1,
          maxStock: 10,
        },
      ],
    });

    renderCheckout();
    await waitFor(() => expect(screen.getByRole('option', { name: /Cocody/i })).toBeInTheDocument());

    const phoneInput = screen.getByLabelText(/Téléphone/i);
    await user.clear(phoneInput);
    await user.type(phoneInput, '09 11 22 33 44');
    await user.selectOptions(screen.getByLabelText(/Zone de livraison/i), 'zone-cocody');
    await user.type(screen.getByLabelText(/Quartier & Adresse/i), 'Angré 8e tranche');
    await user.type(screen.getByLabelText(/Point de repère/i), 'Carrefour Gestoci');

    await user.click(screen.getByRole('button', { name: /CONFIRMER MA COMMANDE/i }));

    expect(await screen.findByText(/Numéro ivoirien invalide/i)).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, opts]) => opts?.method === 'POST')).toBe(false);
  });

  it('calcule les frais de livraison, envoie Authorization + Idempotency-Key et vide le panier sur succès', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/delivery/zones')) {
        return new Response(JSON.stringify({ success: true, data: MOCK_ZONES }), { status: 200 });
      }
      if (url.endsWith('/orders') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            success: true,
            data: { id: 'ord-1', order_number: 'IVM-2026-0001', total_xof: 31500 },
          }),
          { status: 201 }
        );
      }
      return new Response(JSON.stringify({ success: false }), { status: 404 });
    });

    useCustomerAuthStore.setState({ token: 'cust-tok-valid', customer: MOCK_CUSTOMER, hydrated: true });
    useCartStore.setState({
      items: [
        {
          productId: 'p1',
          slug: 'mini-ring-light',
          name: 'Mini ring light',
          sku: 'IVM-TC-005',
          indicativePriceXof: 15000,
          imageUrl: null,
          quantity: 2,
          maxStock: 10,
        },
      ],
    });

    renderCheckout();
    await waitFor(() => expect(screen.getByRole('option', { name: /Cocody/i })).toBeInTheDocument());

    await user.selectOptions(screen.getByLabelText(/Zone de livraison/i), 'zone-cocody');
    expect(screen.getByText(/31[\s\u00a0\u202f]500 FCFA/)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Quartier & Adresse/i), 'Riviera Palmeraie');
    await user.type(screen.getByLabelText(/Point de repère/i), 'Pharmacie Saint Viateur');

    await user.click(screen.getByRole('button', { name: /CONFIRMER MA COMMANDE/i }));

    expect(await screen.findByText('Confirmation affichée')).toBeInTheDocument();
    expect(useCartStore.getState().items).toHaveLength(0);

    const postCall = fetchMock.mock.calls.find(([u, o]) => String(u).endsWith('/orders') && o?.method === 'POST');
    expect(postCall).toBeDefined();
    const headers = new Headers(postCall?.[1]?.headers);
    expect(headers.get('Idempotency-Key')).toBeTruthy();
    expect(headers.get('Authorization')).toBe('Bearer cust-tok-valid');
    expect(headers.get('X-Requested-With')).toBe('XMLHttpRequest');
  });
});
