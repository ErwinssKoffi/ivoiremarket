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

async function startServer() {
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

test('Security, RBAC, price-tampering protection, concurrent reservation oversell prevention & Admin CRUD', async () => {
  // Remise à zéro déterministe du stock et des promos pour tester la concurrence exacte (stock = 3)
  db.exec('DELETE FROM promotions;');
  db.exec("UPDATE products SET status = 'draft', sale_price_xof = 0, compare_at_price_xof = NULL; UPDATE inventory SET quantity_on_hand = 0, quantity_reserved = 0;");

  const srv = await startServer();
  try {
    // 1. Bootstrap owner
    const boot = await fetch(`${srv.url}/admin/bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ full_name: 'Owner Sec', email: 'owner-sec@ivoiremarche.ci', password: 'StrongPassword123' }),
    }).then((r) => r.json());
    assert.equal(boot.success, true);
    const ownerToken = boot.data.token as string;

    // 2. Create restricted order_manager user & test RBAC cross-role denial
    const createUser = await fetch(`${srv.url}/admin/users`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({
        full_name: 'Agent Commandes',
        email: 'orders-agent@ivoiremarche.ci',
        password: 'AgentPassword123',
        role: 'order_manager',
      }),
    }).then((r) => r.json());
    assert.equal(createUser.success, true);

    const agentLogin = await fetch(`${srv.url}/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'orders-agent@ivoiremarche.ci', password: 'AgentPassword123' }),
    }).then((r) => r.json());
    const agentToken = agentLogin.data.token as string;

    // order_manager must be forbidden (403) on users, settings, audit-logs, and creating products
    const deniedUsers = await fetch(`${srv.url}/admin/users`, { headers: { Authorization: `Bearer ${agentToken}` } });
    assert.equal(deniedUsers.status, 403);
    const deniedSettings = await fetch(`${srv.url}/admin/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agentToken}` },
      body: JSON.stringify({ store_name: 'Hacked' }),
    });
    assert.equal(deniedSettings.status, 403);
    const deniedAudit = await fetch(`${srv.url}/admin/audit-logs`, { headers: { Authorization: `Bearer ${agentToken}` } });
    assert.equal(deniedAudit.status, 403);

    // Owner cannot self-demote
    const selfDemote = await fetch(`${srv.url}/admin/users/${boot.data.user.id}/role`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({ role: 'manager' }),
    });
    assert.equal(selfDemote.status, 409);

    // 3. Seed stock = 3 for first product & publish at 15 000 FCFA
    const prods = await fetch(`${srv.url}/admin/products`, { headers: { Authorization: `Bearer ${ownerToken}` } }).then((r) => r.json());
    const target = prods.data[0];

    await fetch(`${srv.url}/admin/inventory/movements`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({ product_id: target.id, movement_type: 'adjustment_in', quantity: 3, reason: 'Stock test concurrence' }),
    });

    await fetch(`${srv.url}/admin/products/${target.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({
        category_id: target.category_id,
        sku: target.sku,
        slug: target.slug,
        name: target.name,
        sale_price_xof: 15000,
        suggested_sale_price_xof: target.suggested_sale_price_xof,
        purchase_cost_xof: 6000,
        landed_cost_xof: 7500,
      }),
    });

    await fetch(`${srv.url}/admin/products/${target.id}/publish`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({ status: 'published' }),
    });

    // 4. Add & remove product variant
    const varCreate = await fetch(`${srv.url}/admin/products/${target.id}/variants`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({ sku: `${target.sku}-BLK`, name: 'Noir Mat', attributes: { color: 'Noir' }, sale_price_xof: 15500 }),
    }).then((r) => r.json());
    assert.equal(varCreate.success, true);

    const detail = await fetch(`${srv.url}/admin/products/${target.id}`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    }).then((r) => r.json());
    assert.equal(detail.data.variants.length, 1);

    // 5. Price-tampering & customer auth isolation test
    const zones = await fetch(`${srv.url}/delivery/zones`).then((r) => r.json());
    const zone = zones.data[0];

    const registerCustomer = async (email: string, phone: string) => {
      const r = await fetch(`${srv.url}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          first_name: 'Client',
          last_name: 'Test',
          email,
          phone,
          password: 'ClientPass2026',
        }),
      }).then((res) => res.json());
      assert.equal(r.success, true);
      return r.data.token as string;
    };

    const custToken1 = await registerCustomer('client1@exemple.ci', '0700000001');
    const custToken2 = await registerCustomer('client2@exemple.ci', '0700000002');

    // Customer token cannot access admin endpoints
    const custDeniedAdmin = await fetch(`${srv.url}/admin/orders`, {
      headers: { Authorization: `Bearer ${custToken1}` },
    });
    assert.equal(custDeniedAdmin.status, 401);

    // Unauthenticated checkout refused with 401
    const unauthedCheckout = await fetch(`${srv.url}/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        first_name: 'Client',
        last_name: 'Anonyme',
        customer_phone: '0700000009',
        delivery_zone_id: zone.id,
        delivery_address: 'Cocody',
        delivery_landmark: 'Carrefour Prière',
        items: [{ product_id: target.id, quantity: 1 }],
      }),
    });
    assert.equal(unauthedCheckout.status, 401);

    const createOrder = async (phone: string, custToken: string) =>
      fetch(`${srv.url}/orders`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${custToken}`,
          'Idempotency-Key': crypto.randomUUID(),
        },
        body: JSON.stringify({
          first_name: 'Client',
          last_name: 'Test',
          customer_phone: phone,
          delivery_zone_id: zone.id,
          delivery_address: 'Cocody',
          delivery_landmark: 'Carrefour Prière',
          unit_price_xof: 1,
          total_xof: 1,
          items: [{ product_id: target.id, quantity: 2, unit_price_xof: 1 }],
        }),
      }).then((r) => r.json());

    const o1 = await createOrder('0700000001', custToken1);
    const o2 = await createOrder('0700000002', custToken2);
    assert.equal(o1.success, true);
    assert.equal(o2.success, true);
    // Canonical server pricing enforced
    assert.equal(o1.data.total_xof, 2 * 15000 + zone.delivery_fee_xof);

    // Verify customer 1 sees ONLY their own order (no IDOR / cross-account leak)
    const c1Orders = await fetch(`${srv.url}/auth/orders`, {
      headers: { Authorization: `Bearer ${custToken1}` },
    }).then((r) => r.json());
    assert.equal(c1Orders.data.length, 1);
    assert.equal(c1Orders.data[0].id, o1.data.id);

    // 6. Concurrent reservation oversell test: stock = 3, two orders of 2 units each -> only ONE can succeed, other gets 409
    const [c1, c2] = await Promise.all([
      fetch(`${srv.url}/admin/orders/${o1.data.id}/confirm`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${agentToken}` },
      }),
      fetch(`${srv.url}/admin/orders/${o2.data.id}/confirm`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${agentToken}` },
      }),
    ]);

    const statuses = [c1.status, c2.status].sort();
    assert.deepEqual(statuses, [200, 409]);

    // Verify reserved stock is exactly 2 (never 4 > 3)
    const invCheck = db
      .prepare(`SELECT quantity_on_hand, quantity_reserved FROM inventory WHERE product_id = ? AND variant_id IS NULL`)
      .get(target.id) as { quantity_on_hand: number; quantity_reserved: number };
    assert.equal(invCheck.quantity_on_hand, 3);
    assert.equal(invCheck.quantity_reserved, 2);

    // 7. Cancel confirmed order -> reserved stock drops back to 0
    const confirmedOrderId = c1.status === 200 ? o1.data.id : o2.data.id;
    const cancelRes = await fetch(`${srv.url}/admin/orders/${confirmedOrderId}/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agentToken}` },
      body: JSON.stringify({ reason: 'Test annulation client' }),
    }).then((r) => r.json());
    assert.equal(cancelRes.success, true);

    const invAfterCancel = db
      .prepare(`SELECT quantity_reserved FROM inventory WHERE product_id = ? AND variant_id IS NULL`)
      .get(target.id) as { quantity_reserved: number };
    assert.equal(invAfterCancel.quantity_reserved, 0);

    // 8. Category CRUD + protection when in use + audit logs readable by owner
    const catCreate = await fetch(`${srv.url}/admin/categories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({ name: 'Test Cat', slug: 'test-cat', display_order: 99 }),
    }).then((r) => r.json());
    assert.equal(catCreate.success, true);

    const catDel = await fetch(`${srv.url}/admin/categories/${catCreate.data.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${ownerToken}` },
    }).then((r) => r.json());
    assert.equal(catDel.success, true);

    const delUsedCat = await fetch(`${srv.url}/admin/categories/${target.category_id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    assert.equal(delUsedCat.status, 409);

    const auditLogs = await fetch(`${srv.url}/admin/audit-logs`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    }).then((r) => r.json());
    assert.ok(auditLogs.data.length >= 5);

    // 9. Strong password policy enforcement
    const weakUser = await fetch(`${srv.url}/admin/users`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({
        full_name: 'Weak Pass',
        email: 'weak@ivoiremarche.ci',
        password: 'short',
        role: 'manager',
      }),
    });
    assert.equal(weakUser.status, 400);

    // 10. HttpOnly cookie issuance, CSRF protection on mutations, and server-side token revocation on logout
    const loginResp = await fetch(`${srv.url}/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'orders-agent@ivoiremarche.ci', password: 'AgentPassword123' }),
    });
    assert.equal(loginResp.status, 200);
    const setCookieHeader = loginResp.headers.get('set-cookie') || '';
    assert.match(setCookieHeader, /im_admin_session=/);
    assert.match(setCookieHeader, /HttpOnly/i);
    assert.match(setCookieHeader, /SameSite=Strict/i);
    const cookiePair = setCookieHeader.split(';')[0];
    const freshAgentToken = ((await loginResp.json()) as { data: { token: string } }).data.token;

    // Cookie mutation without X-Requested-With header must fail CSRF check (403)
    const csrfBlocked = await fetch(`${srv.url}/admin/logout`, {
      method: 'POST',
      headers: { Cookie: cookiePair },
    });
    assert.equal(csrfBlocked.status, 403);

    // Logout with Bearer token revokes jti immediately
    const logoutOk = await fetch(`${srv.url}/admin/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${freshAgentToken}` },
    });
    assert.equal(logoutOk.status, 200);

    const afterLogoutMe = await fetch(`${srv.url}/admin/me`, {
      headers: { Authorization: `Bearer ${freshAgentToken}` },
    });
    assert.equal(afterLogoutMe.status, 401);

    // 11. Brute-force per-account lockout after 5 failed attempts
    for (let i = 0; i < 5; i += 1) {
      const bad = await fetch(`${srv.url}/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'orders-agent@ivoiremarche.ci', password: 'WrongPassword999' }),
      });
      assert.equal(bad.status, 401);
    }
    const lockedAttempt = await fetch(`${srv.url}/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'orders-agent@ivoiremarche.ci', password: 'AgentPassword123' }),
    });
    assert.equal(lockedAttempt.status, 429);
  } finally {
    await srv.close();
  }
});

