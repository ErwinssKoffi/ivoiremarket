import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CustomerLoginPage } from '../pages/auth/CustomerLoginPage';
import { CustomerRegisterPage } from '../pages/auth/CustomerRegisterPage';
import { CustomerAccountPage } from '../pages/auth/CustomerAccountPage';
import { StorefrontLayout } from '../components/layout/StorefrontLayout';
import { sanitizeRedirectPath, useCustomerAuthStore } from '../stores/customerAuthStore';
import { useCartStore } from '../stores/cartStore';
import type { CustomerAccount } from '../types';

const SAMPLE_CUSTOMER: CustomerAccount = {
  id: 'acc-99',
  customer_id: 'cust-99',
  first_name: 'Kouadio',
  last_name: 'Brou',
  full_name: 'Kouadio Brou',
  email: 'kouadio@exemple.ci',
  phone: '+2250701020304',
  default_zone_id: 'zone-cocody',
  default_address: 'Angré 8e tranche',
  default_landmark: 'Carrefour Prière',
  created_at: '2026-12-07T10:00:00Z',
};

function renderAuthApp(initialEntry: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/" element={<div>Accueil</div>} />
          <Route path="/connexion" element={<CustomerLoginPage />} />
          <Route path="/inscription" element={<CustomerRegisterPage />} />
          <Route path="/mon-compte" element={<CustomerAccountPage />} />
          <Route path="/commande" element={<div>Page Commande Déverrouillée</div>} />
          <Route path="/panier" element={<div>Panier</div>} />
          <Route path="/boutique" element={<div>Boutique</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('Pages Connexion, Inscription & Compte Client', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    useCustomerAuthStore.setState({ token: null, customer: null, hydrated: true });
    useCartStore.setState({ items: [], favorites: [], recentlyViewed: [], selectedZoneId: '', drawerOpen: false });
  });

  it('sanitizeRedirectPath bloque les redirections ouvertes et /admin', () => {
    expect(sanitizeRedirectPath('/commande')).toBe('/commande');
    expect(sanitizeRedirectPath('https://evil.example')).toBe('/mon-compte');
    expect(sanitizeRedirectPath('//evil.example')).toBe('/mon-compte');
    expect(sanitizeRedirectPath('/admin/orders')).toBe('/mon-compte');
    expect(sanitizeRedirectPath(null)).toBe('/mon-compte');
  });

  it('CustomerLoginPage affiche le rappel panier et redirige vers /commande après connexion', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({ success: true, data: { token: 'tok-login', customer: SAMPLE_CUSTOMER } }),
        { status: 200 }
      )
    );

    useCartStore.setState({
      items: [
        {
          productId: 'p1',
          slug: 'hachoir',
          name: 'Hachoir manuel',
          sku: 'IVM-MC-001',
          indicativePriceXof: 12000,
          imageUrl: null,
          quantity: 2,
          maxStock: 20,
        },
      ],
    });

    renderAuthApp('/connexion?redirect=/commande');

    expect(screen.getByText(/2 articles sont conservés dans votre panier/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Créer un compte client/i })).toHaveAttribute(
      'href',
      '/inscription?redirect=%2Fcommande'
    );

    await user.type(screen.getByLabelText(/E-mail ou téléphone/i), '07 01 02 03 04');
    await user.type(screen.getByLabelText(/^Mot de passe \*/i), 'Secret2026');
    await user.click(screen.getByRole('button', { name: /Se connecter et finaliser la commande/i }));

    expect(await screen.findByText('Page Commande Déverrouillée')).toBeInTheDocument();
    expect(useCustomerAuthStore.getState().customer?.email).toBe('kouadio@exemple.ci');
  });

  it('CustomerRegisterPage valide les mots de passe, crée le compte et redirige vers /commande', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/delivery/zones')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: [
              {
                id: 'zone-cocody',
                city: 'Abidjan',
                commune: 'Cocody',
                neighborhood: 'Angré',
                delivery_fee_xof: 1500,
                estimated_delivery: '24h',
                instructions: '',
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.endsWith('/auth/register') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({ success: true, data: { token: 'tok-reg', customer: SAMPLE_CUSTOMER } }),
          { status: 201 }
        );
      }
      return new Response(JSON.stringify({ success: false }), { status: 404 });
    });

    renderAuthApp('/inscription?redirect=/commande');

    await user.type(screen.getByLabelText(/Prénom \*/i), 'Kouadio');
    await user.type(screen.getByLabelText(/^Nom \*/i), 'Brou');
    await user.type(screen.getByLabelText(/Adresse e-mail \*/i), 'kouadio@exemple.ci');
    await user.type(screen.getByLabelText(/Téléphone CI/i), '07 01 02 03 04');
    await user.type(screen.getByLabelText(/^Mot de passe \*/i), 'Secret2026');
    await user.type(screen.getByLabelText(/Confirmer le mot de passe \*/i), 'Autre2026');

    await user.click(screen.getByRole('button', { name: /Créer mon compte et continuer la commande/i }));
    expect(await screen.findByText(/Les deux mots de passe ne correspondent pas/i)).toBeInTheDocument();

    const confirmInput = screen.getByLabelText(/Confirmer le mot de passe \*/i);
    await user.clear(confirmInput);
    await user.type(confirmInput, 'Secret2026');
    await user.click(screen.getByRole('button', { name: /Créer mon compte et continuer la commande/i }));

    expect(await screen.findByText('Page Commande Déverrouillée')).toBeInTheDocument();
    expect(useCustomerAuthStore.getState().token).toBe('tok-reg');
  });

  it('CustomerAccountPage affiche les commandes du client et redirige si non connecté', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/delivery/zones')) {
        return new Response(JSON.stringify({ success: true, data: [] }), { status: 200 });
      }
      if (url.endsWith('/auth/orders')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: [
              {
                id: 'o-1',
                order_number: 'IVM-20261207-ABC123',
                customer_name: 'Kouadio Brou',
                customer_phone: '+2250701020304',
                delivery_city: 'Abidjan',
                delivery_commune: 'Cocody',
                delivery_neighborhood: 'Angré',
                delivery_address: 'Angré 8e tranche',
                delivery_landmark: 'Carrefour Prière',
                subtotal_xof: 12000,
                delivery_fee_xof: 1500,
                total_xof: 13500,
                status: 'pending_confirmation',
                payment_method: 'cash_on_delivery',
                payment_status: 'unpaid',
                items_count: 1,
                created_at: '2026-12-07T12:00:00Z',
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.endsWith('/auth/logout')) {
        return new Response(JSON.stringify({ success: true, data: { logged_out: true } }), { status: 200 });
      }
      return new Response(JSON.stringify({ success: false }), { status: 404 });
    });

    useCustomerAuthStore.setState({ token: 'tok-acc', customer: SAMPLE_CUSTOMER, hydrated: true });
    renderAuthApp('/mon-compte');

    await waitFor(() => expect(screen.getByText('IVM-20261207-ABC123')).toBeInTheDocument());
    expect(screen.getByText(/Bonjour, Kouadio/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Se déconnecter/i }));
    expect(await screen.findByText('Accueil')).toBeInTheDocument();
    expect(useCustomerAuthStore.getState().customer).toBeNull();
  });

  it('le bouton Telegram demande une connexion avant de créer un lien de liaison', async () => {
    const user = userEvent.setup();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route
              path="/"
              element={
                <StorefrontLayout>
                  <div>Accueil boutique</div>
                </StorefrontLayout>
              }
            />
            <Route path="/connexion" element={<div>Connexion client</div>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    await user.click(screen.getByRole('button', { name: /assistant ivoiremarché sur telegram/i }));

    expect(await screen.findByText('Connexion client')).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
