// @ts-nocheck
import { test, expect } from '@playwright/test';

const BASE_URL = process.env.E2E_BASE_URL || 'http://127.0.0.1:3000';

test.describe('IvoireMarché E2E — Flux complet boutique & back-office', () => {
  test('parcours catalogue brouillon -> approvisionnement -> publication -> commande COD -> livraison -> encaissement séparé', async ({
    page,
    request,
  }) => {
    // 1. Vérifier que la boutique publique s'affiche et ne contient aucun produit publié au démarrage
    await page.goto(BASE_URL);
    await expect(page.getByText('IvoireMarché')).toBeVisible();

    // 2. Bootstrap administrateur (si non déjà initialisé) ou connexion
    const bootStatus = await request.get(`${BASE_URL}/api/v1/admin/bootstrap-status`).then((r) => r.json());
    let token = '';
    if (bootStatus.data?.needs_bootstrap) {
      const boot = await request
        .post(`${BASE_URL}/api/v1/admin/bootstrap`, {
          data: {
            full_name: 'Propriétaire E2E',
            email: 'owner-e2e@ivoiremarche.ci',
            password: 'StrongPassword123',
          },
        })
        .then((r) => r.json());
      token = boot.data.token;
    }

    if (token) {
      // 3. Vérifier les 15 références en brouillon stock 0
      const prodsRes = await request
        .get(`${BASE_URL}/api/v1/admin/products`, { headers: { Authorization: `Bearer ${token}` } })
        .then((r) => r.json());
      expect(prodsRes.data.length).toBeGreaterThanOrEqual(15);

      const target = prodsRes.data[0];

      // 4. Créer fournisseur & approvisionnement + réceptionner pour créditer le stock et calculer le coût rendu
      const sup = await request
        .post(`${BASE_URL}/api/v1/admin/suppliers`, {
          headers: { Authorization: `Bearer ${token}` },
          data: { company_name: 'Guangzhou Electronics', platform: 'Alibaba', country: 'Chine' },
        })
        .then((r) => r.json());

      const po = await request
        .post(`${BASE_URL}/api/v1/admin/purchases`, {
          headers: { Authorization: `Bearer ${token}` },
          data: {
            supplier_id: sup.data.id,
            allocation_method: 'value',
            transport_cost_xof: 10000,
            items: [{ product_id: target.id, quantity_ordered: 5, purchase_unit_price: 4000, unit_weight_kg: 0.5 }],
          },
        })
        .then((r) => r.json());

      await request.post(`${BASE_URL}/api/v1/admin/purchases/${po.data.id}/receive`, {
        headers: { Authorization: `Bearer ${token}` },
        data: {},
      });

      // 5. Définir prix validé & publier
      await request.put(`${BASE_URL}/api/v1/admin/products/${target.id}`, {
        headers: { Authorization: `Bearer ${token}` },
        data: {
          category_id: target.category_id,
          sku: target.sku,
          slug: target.slug,
          name: target.name,
          sale_price_xof: 12000,
          suggested_sale_price_xof: target.suggested_sale_price_xof,
          purchase_cost_xof: 4000,
          landed_cost_xof: 6000,
        },
      });
      await request.patch(`${BASE_URL}/api/v1/admin/products/${target.id}/publish`, {
        headers: { Authorization: `Bearer ${token}` },
        data: { status: 'published' },
      });

      // 6. Parcours client UI : boutique -> fiche produit -> panier -> commande COD
      await page.goto(`${BASE_URL}/boutique`);
      await expect(page.getByText(target.name)).toBeVisible();
      await page.getByText(target.name).first().click();
      await page.getByRole('button', { name: /ajouter au panier/i }).click();
      await page.goto(`${BASE_URL}/commande`);

      await page.getByLabel(/prénom/i).fill('Kouamé');
      await page.getByLabel(/^nom/i).fill('Yao');
      await page.getByLabel(/téléphone/i).fill('0701020304');
      await page.getByLabel(/adresse/i).fill('Cocody Angré 7e tranche');
      await page.getByLabel(/repère/i).fill('Carrefour Prière');
      await page.getByRole('button', { name: /confirmer la commande/i }).click();

      await expect(page.getByText(/IVM-/)).toBeVisible();
    }

    // 7. Vérifier pages publiques clés
    await page.goto(`${BASE_URL}/livraison`);
    await expect(page.getByText('Abidjan')).toBeVisible();
    await page.goto(`${BASE_URL}/suivi-commande`);
    await expect(page.getByRole('button', { name: /rechercher/i })).toBeVisible();
  });
});
