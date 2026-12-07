import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import express from 'express';

process.env.DB_PATH = ':memory:';

const { db, initDatabase } = await import('../server/db.ts');
const { publicRouter } = await import('../server/routes/public.ts');
const { adminRouter } = await import('../server/routes/admin.ts');

initDatabase();

const app = express();
app.use(express.json());
app.use('/api/v1', publicRouter);
app.use('/api/v1/admin', adminRouter);

async function startTestServer() {
  return new Promise<{ url: string; close: () => Promise<void> }>((resolve) => {
    const srv = app.listen(0, '127.0.0.1', () => {
      const addr = srv.address() as { port: number };
      resolve({
        url: `http://127.0.0.1:${addr.port}/api/v1`,
        close: () => new Promise((r) => srv.close(() => r())),
      });
    });
  });
}

test('E2E business invariants: 30 catalog products (draft reset), security, COD order, stock reservation, and separate cash collection', async () => {
  db.exec('DELETE FROM promotions; DELETE FROM order_items; DELETE FROM orders; DELETE FROM payments; DELETE FROM purchase_order_items; DELETE FROM purchase_orders; DELETE FROM suppliers; DELETE FROM stock_movements; DELETE FROM stock_reservations; DELETE FROM idempotency_keys; DELETE FROM customer_accounts; DELETE FROM customers; DELETE FROM user_roles; DELETE FROM user_profiles;');
  db.exec("UPDATE products SET status = 'draft', sale_price_xof = 0, purchase_cost_xof = 0, landed_cost_xof = 0; UPDATE inventory SET quantity_on_hand = 0, quantity_reserved = 0;");

  const srv = await startTestServer();
  try {
    // 1. Public catalog starts with 0 published products & 5 categories & 20 zones
    const catsRes = await fetch(`${srv.url}/categories`).then((r) => r.json());
    assert.equal(catsRes.data.length, 5);

    const zonesRes = await fetch(`${srv.url}/delivery/zones`).then((r) => r.json());
    assert.equal(zonesRes.data.length, 20);

    const pubProds = await fetch(`${srv.url}/products`).then((r) => r.json());
    assert.equal(pubProds.data.items.length, 0);

    // 2. Unauthenticated admin access denied
    const unauth = await fetch(`${srv.url}/admin/products`);
    assert.equal(unauth.status, 401);

    // 3. Bootstrap first owner & lock subsequent bootstrap
    const bootRes = await fetch(`${srv.url}/admin/bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ full_name: 'Owner Test', email: 'owner@ivoiremarche.ci', password: 'StrongPassword123' }),
    }).then((r) => r.json());
    assert.equal(bootRes.success, true);
    const token = bootRes.data.token as string;
    assert.ok(token);

    const secondBoot = await fetch(`${srv.url}/admin/bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ full_name: 'Attacker', email: 'hack@evil.ci', password: 'Password123' }),
    });
    assert.equal(secondBoot.status, 403);

    // 4. Verify 30 products (6 per category) reset to draft with 0 stock exist in admin
    const adminProds = await fetch(`${srv.url}/admin/products`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then((r) => r.json());
    assert.equal(adminProds.data.length, 30);
    for (const p of adminProds.data) {
      assert.equal(p.status, 'draft');
      assert.equal(p.quantity_on_hand, 0);
    }

    const target = adminProds.data[0];

    // 5. Create supplier & China purchase order, then receive (landed cost calculation + stock credit)
    const supRes = await fetch(`${srv.url}/admin/suppliers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ company_name: 'Shenzhen Co', platform: 'Alibaba', country: 'Chine' }),
    }).then((r) => r.json());

    const poRes = await fetch(`${srv.url}/admin/purchases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        supplier_id: supRes.data.id,
        allocation_method: 'value',
        transport_cost_xof: 10000,
        customs_cost_xof: 5000,
        items: [{ product_id: target.id, quantity_ordered: 10, purchase_unit_price: 4000, unit_weight_kg: 0.5 }],
      }),
    }).then((r) => r.json());

    await fetch(`${srv.url}/admin/purchases/${poRes.data.id}/receive`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({}),
    });

    // 6. Validate sale price and publish product
    await fetch(`${srv.url}/admin/products/${target.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        category_id: target.category_id,
        sku: target.sku,
        slug: target.slug,
        name: target.name,
        sale_price_xof: 12000,
        suggested_sale_price_xof: target.suggested_sale_price_xof,
        purchase_cost_xof: 4000,
        landed_cost_xof: 5500,
      }),
    });

    await fetch(`${srv.url}/admin/products/${target.id}/publish`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ status: 'published' }),
    });

    // Public API returns published product without cost/margin leaks
    const pubAfter = await fetch(`${srv.url}/products`).then((r) => r.json());
    assert.equal(pubAfter.data.items.length, 1);
    assert.equal(pubAfter.data.items[0].sale_price_xof, 12000);
    assert.equal(pubAfter.data.items[0].available_stock, 10);
    assert.equal('landed_cost_xof' in pubAfter.data.items[0], false);
    assert.equal('purchase_cost_xof' in pubAfter.data.items[0], false);

    // 7. Customer auth MUST be enforced before validating a COD order
    const idemKey = crypto.randomUUID();
    const orderPayload = {
      first_name: 'Aya',
      last_name: 'Kouakou',
      customer_phone: '0701020304',
      delivery_zone_id: zonesRes.data[0].id,
      delivery_address: 'Cocody Angré',
      delivery_landmark: 'Carrefour Prière',
      items: [{ product_id: target.id, quantity: 2 }],
    };

    // Unauthenticated POST /orders -> 401 CUSTOMER_AUTH_REQUIRED
    const unauthedOrd = await fetch(`${srv.url}/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idemKey },
      body: JSON.stringify(orderPayload),
    });
    assert.equal(unauthedOrd.status, 401);
    const unauthedBody = await unauthedOrd.json();
    assert.equal(unauthedBody.code, 'CUSTOMER_AUTH_REQUIRED');

    // Admin token cannot be used as customer token (strict isolation)
    const adminAsCustomer = await fetch(`${srv.url}/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        'Idempotency-Key': idemKey,
      },
      body: JSON.stringify(orderPayload),
    });
    assert.equal(adminAsCustomer.status, 401);

    // Register customer account
    const regRes = await fetch(`${srv.url}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        first_name: 'Aya',
        last_name: 'Kouakou',
        email: 'aya.kouakou@exemple.ci',
        phone: '07 01 02 03 04',
        password: 'MonPassword2026',
      }),
    });
    assert.equal(regRes.status, 201);
    const regBody = await regRes.json();
    assert.equal(regBody.success, true);
    assert.equal(regBody.data.customer.phone, '+2250701020304');
    assert.equal('password_hash' in regBody.data.customer, false);
    const customerToken: string = regBody.data.token;

    // Customer token MUST be rejected by admin endpoints
    const custAsAdmin = await fetch(`${srv.url}/admin/products`, {
      headers: { Authorization: `Bearer ${customerToken}` },
    });
    assert.equal(custAsAdmin.status, 401);

    // Duplicate email rejected with 409
    const dupReg = await fetch(`${srv.url}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        first_name: 'Aya',
        last_name: 'Autre',
        email: 'aya.kouakou@exemple.ci',
        phone: '05 01 02 03 04',
        password: 'MonPassword2026',
      }),
    });
    assert.equal(dupReg.status, 409);

    // Authenticated customer creates COD order with Idempotency-Key
    const ord1 = await fetch(`${srv.url}/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerToken}`,
        'Idempotency-Key': idemKey,
      },
      body: JSON.stringify(orderPayload),
    }).then((r) => r.json());
    assert.equal(ord1.success, true);
    assert.equal(ord1.data.payment_method, 'cash_on_delivery');
    assert.equal(ord1.data.payment_status, 'unpaid');
    assert.equal(ord1.data.total_xof, 2 * 12000 + zonesRes.data[0].delivery_fee_xof);

    // Replay same Idempotency-Key -> same order number, no duplicate
    const ord2 = await fetch(`${srv.url}/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerToken}`,
        'Idempotency-Key': idemKey,
      },
      body: JSON.stringify(orderPayload),
    }).then((r) => r.json());
    assert.equal(ord2.data.order_number, ord1.data.order_number);

    // Customer can view their own order history
    const myOrders = await fetch(`${srv.url}/auth/orders`, {
      headers: { Authorization: `Bearer ${customerToken}` },
    }).then((r) => r.json());
    assert.equal(myOrders.success, true);
    assert.equal(myOrders.data.length, 1);
    assert.equal(myOrders.data[0].order_number, ord1.data.order_number);

    // Login by CI phone works & logout revokes previous token
    const phoneLogin = await fetch(`${srv.url}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: '07 01 02 03 04', password: 'MonPassword2026' }),
    }).then((r) => r.json());
    assert.equal(phoneLogin.success, true);
    await fetch(`${srv.url}/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${phoneLogin.data.token}` },
    });
    const afterLogout = await fetch(`${srv.url}/auth/me`, {
      headers: { Authorization: `Bearer ${phoneLogin.data.token}` },
    });
    assert.equal(afterLogout.status, 401);

    // 8. Confirm & reserve stock, deliver -> STILL UNPAID until collect-payment!
    const orderId = ord1.data.id;
    await fetch(`${srv.url}/admin/orders/${orderId}/confirm`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });

    for (const nextStatus of ['preparing', 'ready_for_delivery', 'out_for_delivery', 'delivered']) {
      const stRes = await fetch(`${srv.url}/admin/orders/${orderId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status: nextStatus }),
      }).then((r) => r.json());
      assert.equal(stRes.success, true);
    }

    const deliveredDetail = await fetch(`${srv.url}/admin/orders/${orderId}`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then((r) => r.json());
    assert.equal(deliveredDetail.data.status, 'delivered');
    assert.equal(deliveredDetail.data.payment_status, 'unpaid'); // Crucial requirement #2!

    // Collect cash explicitly
    const payRes = await fetch(`${srv.url}/admin/orders/${orderId}/collect-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ collected_by: 'Livreur Moussa' }),
    }).then((r) => r.json());
    assert.equal(payRes.success, true);

    const paidDetail = await fetch(`${srv.url}/admin/orders/${orderId}`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then((r) => r.json());
    assert.equal(paidDetail.data.payment_status, 'paid');

    // Stock physically decremented from 10 to 8
    const invRes = await fetch(`${srv.url}/admin/inventory`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then((r) => r.json());
    const invRow = invRes.data.items.find((i: { product_id: string }) => i.product_id === target.id);
    assert.equal(invRow.quantity_on_hand, 8);
    assert.equal(invRow.quantity_reserved, 0);

    // 9. Tracking protection: wrong phone fails, correct phone succeeds
    const badTrack = await fetch(`${srv.url}/orders/track?order_number=${ord1.data.order_number}&phone=0799999999`);
    assert.equal(badTrack.status, 404);
    const okTrack = await fetch(`${srv.url}/orders/track?order_number=${ord1.data.order_number}&phone=0701020304`);
    assert.equal(okTrack.status, 200);
  } finally {
    await srv.close();
  }
});
