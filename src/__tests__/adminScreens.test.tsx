import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from '../App';
import { useAuthStore } from '../stores/authStore';
import { AdminAuthGate } from '../pages/admin/AdminAuthGate';
import { AdminOrdersPage } from '../pages/admin/AdminOrdersPage';
import { AdminProductsPage } from '../pages/admin/AdminProductsPage';

const supabaseMocks = vi.hoisted(() => ({
  getSupabaseClient: vi.fn(),
  isSupabaseAuthConfigured: vi.fn(),
  signInWithSupabase: vi.fn(),
  signOutSupabase: vi.fn(),
}));

vi.mock('../services/supabase', () => supabaseMocks);

function wrap(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

describe('Écrans d’administration critiques', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState(null, '', '/');
    supabaseMocks.getSupabaseClient.mockReset().mockReturnValue({
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
        onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      },
    });
    supabaseMocks.isSupabaseAuthConfigured.mockReset().mockReturnValue(true);
    supabaseMocks.signInWithSupabase.mockReset().mockResolvedValue('jwt-test-token');
    supabaseMocks.signOutSupabase.mockReset().mockResolvedValue(undefined);
    useAuthStore.setState({ token: null, user: null });
    document.body.classList.remove('has-picking-slip');
  });

  it('AdminAuthGate valide la session Supabase auprès de /admin/me', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/admin/me')) {
        expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer jwt-test-token');
        return new Response(
          JSON.stringify({
            success: true,
            data: { id: 'u1', email: 'owner@ivoiremarche.ci', fullName: 'Kouadio Marc', roles: ['owner'] },
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ success: false }), { status: 404 });
    });

    wrap(
      <AdminAuthGate>
        <div>Console protégée</div>
      </AdminAuthGate>
    );

    await waitFor(() => expect(screen.getByLabelText(/Email administrateur/i)).toBeInTheDocument());
    await user.type(screen.getByLabelText(/Email administrateur/i), 'owner@ivoiremarche.ci');
    await user.type(screen.getByLabelText(/Mot de passe/i), 'MotDePasseFort123!');
    await user.click(screen.getByRole('button', { name: /Se connecter/i }));

    expect(await screen.findByText('Console protégée')).toBeInTheDocument();
    expect(useAuthStore.getState().user?.roles).toEqual(['owner']);
    expect(supabaseMocks.signInWithSupabase).toHaveBeenCalledWith('owner@ivoiremarche.ci', 'MotDePasseFort123!');
  });

  it('la route /admin affiche directement la connexion protégée', async () => {
    window.history.replaceState(null, '', '/admin');

    render(<App />);

    expect(await screen.findByRole('heading', { name: /Administration IvoireMarché/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/Email administrateur/i)).toBeInTheDocument();
  });

  it('AdminAuthGate explique la configuration requise sans appeler une API de secours', async () => {
    supabaseMocks.isSupabaseAuthConfigured.mockReturnValue(false);
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    wrap(
      <AdminAuthGate>
        <div>Console</div>
      </AdminAuthGate>
    );

    expect(await screen.findByText(/Configuration administrateur requise/i)).toBeInTheDocument();
    expect(screen.getByText(/VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY/i)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('AdminOrdersPage monte le bon de préparation imprimable dédié et déclenche window.print()', async () => {
    const user = userEvent.setup();
    useAuthStore.setState({
      token: 'tok',
      user: { id: 'u1', email: 'owner@ivoiremarche.ci', fullName: 'Owner', roles: ['owner'] },
    });

    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/admin/orders')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: [
              {
                id: 'ord-42',
                order_number: 'IVM-2026-0042',
                customer_name: 'Koffi Serge',
                customer_phone: '+2250701020304',
                delivery_city: 'Abidjan',
                delivery_commune: 'Cocody',
                delivery_neighborhood: 'Angré',
                delivery_address: '8e tranche, Rue L12',
                delivery_landmark: 'En face Pharmacie des Jardins',
                subtotal_xof: 24000,
                delivery_fee_xof: 1500,
                total_xof: 25500,
                status: 'pending_confirmation',
                payment_method: 'cash_on_delivery',
                payment_status: 'unpaid',
                created_at: '2026-12-07T10:30:00Z',
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.endsWith('/admin/orders/ord-42')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              id: 'ord-42',
              order_number: 'IVM-2026-0042',
              customer_name: 'Koffi Serge',
              customer_phone: '+2250701020304',
              delivery_city: 'Abidjan',
              delivery_commune: 'Cocody',
              delivery_neighborhood: 'Angré',
              delivery_address: '8e tranche, Rue L12',
              delivery_landmark: 'En face Pharmacie des Jardins',
              delivery_notes: 'Appeler avant passage',
              subtotal_xof: 24000,
              delivery_fee_xof: 1500,
              total_xof: 25500,
              status: 'pending_confirmation',
              payment_method: 'cash_on_delivery',
              payment_status: 'unpaid',
              courier_name: 'Moussa Koné',
              courier_phone: '+2250500112233',
              created_at: '2026-12-07T10:30:00Z',
              items: [
                {
                  id: 'line-1',
                  product_name_snapshot: 'Hachoir manuel multifonction',
                  product_sku_snapshot: 'IVM-MC-001',
                  unit_price_xof: 12000,
                  quantity: 2,
                  total_xof: 24000,
                },
              ],
              history: [],
              payments: [],
            },
          }),
          { status: 200 }
        );
      }
      if (url.endsWith('/admin/orders/ord-42/confirm') && init?.method === 'POST') {
        return new Response(JSON.stringify({ success: true, data: null }), { status: 200 });
      }
      return new Response(JSON.stringify({ success: true, data: [] }), { status: 200 });
    });

    wrap(<AdminOrdersPage />);
    expect(await screen.findByText('IVM-2026-0042')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Gérer/i }));
    const printBtn = await screen.findByRole('button', { name: /Bon de préparation/i });

    // Vérifie le portail d'impression dédié dans document.body
    const slip = document.getElementById('picking-slip-print');
    expect(slip).not.toBeNull();
    expect(document.body.classList.contains('has-picking-slip')).toBe(true);
    expect(within(slip!).getByText('BON DE PRÉPARATION')).toBeInTheDocument();
    expect(within(slip!).getByText('IVM-2026-0042')).toBeInTheDocument();
    expect(within(slip!).getByText('IVM-MC-001')).toBeInTheDocument();
    expect(within(slip!).getByText(/En face Pharmacie des Jardins/)).toBeInTheDocument();
    expect(within(slip!).getByText(/Montant COD à encaisser/i)).toBeInTheDocument();
    expect(within(slip!).getAllByText(/25[\s\u00a0\u202f]500 FCFA/).length).toBeGreaterThanOrEqual(1);

    await user.click(printBtn);
    expect(printSpy).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /Confirmer & Réserver le stock/i }));
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(([u, o]) => String(u).endsWith('/admin/orders/ord-42/confirm') && o?.method === 'POST')
      ).toBe(true)
    );
  });

  it('AdminProductsPage affiche le catalogue et ouvre le modal avec upload image Supabase & champs SEO', async () => {
    const user = userEvent.setup();
    useAuthStore.setState({
      token: 'tok',
      user: { id: 'u1', email: 'owner@ivoiremarche.ci', fullName: 'Owner', roles: ['owner'] },
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/admin/products')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: [
              {
                id: 'p-1',
                category_id: 'c-1',
                category_name: 'Maison et cuisine',
                sku: 'IVM-MC-001',
                slug: 'hachoir-manuel',
                name: 'Hachoir manuel multifonction',
                short_description: 'Lames inox',
                description: 'Description complète',
                sale_price_xof: 12000,
                suggested_sale_price_xof: 12000,
                purchase_cost_xof: 4000,
                landed_cost_xof: 6000,
                compare_at_price_xof: null,
                status: 'draft',
                is_featured: 0,
                is_active: 1,
                quantity_on_hand: 10,
                quantity_reserved: 0,
                available_stock: 10,
                low_stock_threshold: 5,
                image_url: '',
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.endsWith('/admin/categories')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: [{ id: 'c-1', name: 'Maison et cuisine', slug: 'maison-et-cuisine', description: '', image_url: '', display_order: 1 }],
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ success: true, data: { variants: [] } }), { status: 200 });
    });

    wrap(<AdminProductsPage />);
    expect(await screen.findByText('Hachoir manuel multifonction')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Éditer/i }));
    expect(await screen.findByText(/product-images · max/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Téléverser une image/i })).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Hachoir manuel inox/i)).toBeInTheDocument();
  });
});
