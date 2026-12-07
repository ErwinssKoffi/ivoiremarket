import crypto from 'node:crypto';
import express, { Router } from 'express';
import { z } from 'zod';
import { db, runInTransaction } from '../db.ts';
import {
  type AuthedRequest,
  checkLoginLockout,
  clearAdminSessionCookie,
  clearLoginFailures,
  getUserWithRoles,
  hashPassword,
  rateLimit,
  recordLoginFailure,
  requireAuth,
  requireRoles,
  revokeSessionToken,
  setAdminSessionCookie,
  signSessionToken,
  validateStrongPassword,
  verifyPasswordConstantTime,
} from '../auth.ts';

export const adminRouter = Router();

const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  pending_confirmation: ['confirmed', 'cancelled'],
  confirmed: ['preparing', 'cancelled'],
  preparing: ['ready_for_delivery', 'cancelled'],
  ready_for_delivery: ['out_for_delivery', 'cancelled'],
  out_for_delivery: ['delivered', 'refused'],
  delivered: ['returned'],
};

function logAudit(
  actorUserId: string | null,
  action: string,
  entityType: string,
  entityId: string,
  oldValues: unknown,
  newValues: unknown,
  ip: string
) {
  db.prepare(
    `INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, old_values, new_values, ip_address)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    crypto.randomUUID(),
    actorUserId,
    action,
    entityType,
    entityId,
    oldValues ? JSON.stringify(oldValues) : null,
    newValues ? JSON.stringify(newValues) : null,
    ip || ''
  );
}

// --- Bootstrap & Auth (Routes publiques pré-authentification) ---

adminRouter.get('/bootstrap-status', (req: AuthedRequest, res) => {
  const count = (db.prepare(`SELECT COUNT(*) AS c FROM user_profiles`).get() as { c: number }).c;
  const envConfigured = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
  res.json({
    success: true,
    data: {
      needs_bootstrap: count === 0 && !envConfigured,
      env_passcode_configured: envConfigured,
    },
    request_id: req.requestId,
  });
});

const bootstrapSchema = z.object({
  full_name: z.string().trim().min(2),
  email: z.string().trim().email(),
  password: z.string().min(12, 'Le mot de passe doit contenir au moins 12 caractères.'),
});

adminRouter.post('/bootstrap', rateLimit('admin_bootstrap', 5, 60_000), (req: AuthedRequest, res) => {
  const envConfigured = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
  if (envConfigured) {
    res.status(403).json({
      success: false,
      code: 'BOOTSTRAP_DISABLED',
      message: 'Un code administrateur serveur est déjà configuré.',
      request_id: req.requestId,
    });
    return;
  }

  const preCheckCount = (db.prepare(`SELECT COUNT(*) AS c FROM user_profiles`).get() as { c: number }).c;
  if (preCheckCount > 0) {
    res.status(403).json({
      success: false,
      code: 'ALREADY_BOOTSTRAPPED',
      message: 'Le compte propriétaire initial a déjà été configuré.',
      request_id: req.requestId,
    });
    return;
  }

  const parsed = bootstrapSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      code: 'VALIDATION_ERROR',
      message: parsed.error.issues[0]?.message || 'Données invalides',
      request_id: req.requestId,
    });
    return;
  }

  const passwordErr = validateStrongPassword(parsed.data.password);
  if (passwordErr) {
    res.status(400).json({
      success: false,
      code: 'WEAK_PASSWORD',
      message: passwordErr,
      request_id: req.requestId,
    });
    return;
  }

  try {
    const result = runInTransaction(() => {
      const existingCount = (db.prepare(`SELECT COUNT(*) AS c FROM user_profiles`).get() as { c: number }).c;
      if (existingCount > 0) {
        throw Object.assign(new Error('Le compte propriétaire initial a déjà été configuré.'), {
          status: 403,
          code: 'ALREADY_BOOTSTRAPPED',
        });
      }

      const userId = crypto.randomUUID();
      const pwHash = hashPassword(parsed.data.password);
      db.prepare(
        `INSERT INTO user_profiles (id, auth_user_id, full_name, email, password_hash, is_active)
         VALUES (?, ?, ?, ?, ?, 1)`
      ).run(userId, userId, parsed.data.full_name, parsed.data.email.toLowerCase(), pwHash);

      db.prepare(`INSERT INTO user_roles (id, user_id, role) VALUES (?, ?, 'owner')`).run(crypto.randomUUID(), userId);

      logAudit(userId, 'BOOTSTRAP_OWNER', 'user_profiles', userId, null, { email: parsed.data.email.toLowerCase() }, req.ip || '');

      const user = getUserWithRoles(userId);
      const token = signSessionToken(userId);
      return { token, user };
    });

    setAdminSessionCookie(req, res, result.token);
    res.status(201).json({
      success: true,
      data: result,
      message: 'Compte propriétaire initial créé avec succès',
      request_id: req.requestId,
    });
  } catch (err: unknown) {
    const e = err as { status?: number; code?: string; message?: string };
    res.status(e.status || 500).json({
      success: false,
      code: e.code || 'BOOTSTRAP_ERROR',
      message: e.message || 'Erreur lors de la création du compte',
      request_id: req.requestId,
    });
  }
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

adminRouter.post('/login', rateLimit('admin_login', 10, 60_000), (req: AuthedRequest, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      code: 'VALIDATION_ERROR',
      message: 'Email et mot de passe requis',
      request_id: req.requestId,
    });
    return;
  }

  const emailLower = parsed.data.email.toLowerCase();
  const lockStatus = checkLoginLockout(emailLower);
  if (lockStatus.locked) {
    logAudit(null, 'LOGIN_LOCKED', 'user_profiles', emailLower, null, { retry_after_sec: lockStatus.retryAfterSec }, req.ip || '');
    res.status(429).json({
      success: false,
      code: 'ACCOUNT_LOCKED',
      message: `Compte temporairement verrouillé suite à plusieurs échecs. Réessayez dans ${Math.ceil(lockStatus.retryAfterSec / 60)} min.`,
      request_id: req.requestId,
    });
    return;
  }

  const envPasscode = process.env.ADMIN_PASSCODE?.trim();
  const envOwnerEmail = process.env.ADMIN_OWNER_EMAIL?.trim().toLowerCase();

  if (envPasscode && envPasscode.length > 0) {
    const passBuf = Buffer.from(parsed.data.password);
    const envBuf = Buffer.from(envPasscode);
    const existingCount = (db.prepare(`SELECT COUNT(*) AS c FROM user_profiles`).get() as { c: number }).c;
    const allowedByOwnerConfig = existingCount === 0 || (envOwnerEmail ? emailLower === envOwnerEmail : false);

    if (allowedByOwnerConfig && passBuf.length === envBuf.length && crypto.timingSafeEqual(passBuf, envBuf)) {
      let profile = db.prepare(`SELECT id FROM user_profiles WHERE email = ?`).get(emailLower) as
        | { id: string }
        | undefined;
      if (!profile) {
        const uid = crypto.randomUUID();
        runInTransaction(() => {
          db.prepare(
            `INSERT INTO user_profiles (id, auth_user_id, full_name, email, password_hash, is_active)
             VALUES (?, ?, 'Propriétaire IvoireMarché', ?, '', 1)`
          ).run(uid, uid, emailLower);
          db.prepare(`INSERT INTO user_roles (id, user_id, role) VALUES (?, ?, 'owner')`).run(crypto.randomUUID(), uid);
        });
        profile = { id: uid };
      }
      clearLoginFailures(emailLower);
      const user = getUserWithRoles(profile.id);
      const token = signSessionToken(profile.id);
      setAdminSessionCookie(req, res, token);
      logAudit(profile.id, 'LOGIN_SUCCESS', 'user_profiles', profile.id, null, { method: 'env_passcode' }, req.ip || '');
      res.json({ success: true, data: { token, user }, request_id: req.requestId });
      return;
    }
  }

  const profile = db
    .prepare(`SELECT id, password_hash, is_active FROM user_profiles WHERE email = ?`)
    .get(emailLower) as { id: string; password_hash: string; is_active: number } | undefined;

  const passwordValid = verifyPasswordConstantTime(parsed.data.password, profile?.password_hash);
  if (!profile || profile.is_active !== 1 || !passwordValid) {
    const nowLocked = recordLoginFailure(emailLower);
    logAudit(profile?.id || null, nowLocked ? 'LOGIN_LOCKED' : 'LOGIN_FAILED', 'user_profiles', emailLower, null, null, req.ip || '');
    res.status(401).json({
      success: false,
      code: 'INVALID_CREDENTIALS',
      message: 'Identifiants administrateur invalides',
      request_id: req.requestId,
    });
    return;
  }

  const user = getUserWithRoles(profile.id);
  if (!user) {
    res.status(403).json({
      success: false,
      code: 'ACCOUNT_DISABLED',
      message: 'Compte désactivé',
      request_id: req.requestId,
    });
    return;
  }

  clearLoginFailures(emailLower);
  const token = signSessionToken(profile.id);
  setAdminSessionCookie(req, res, token);
  logAudit(profile.id, 'LOGIN_SUCCESS', 'user_profiles', profile.id, null, { method: 'password' }, req.ip || '');
  res.json({ success: true, data: { token, user }, request_id: req.requestId });
});

// --- Routes protégées par JWT/Cookie + RBAC + CSRF ---
adminRouter.use(requireAuth);

adminRouter.get('/me', (req: AuthedRequest, res) => {
  res.json({ success: true, data: req.user, request_id: req.requestId });
});

adminRouter.post('/logout', (req: AuthedRequest, res) => {
  if (req.sessionJti && req.sessionExp) {
    revokeSessionToken(req.sessionJti, req.sessionExp);
  }
  clearAdminSessionCookie(req, res);
  if (req.user?.id) {
    logAudit(req.user.id, 'LOGOUT', 'user_profiles', req.user.id, null, null, req.ip || '');
  }
  res.json({ success: true, message: 'Session administrateur fermée et révoquée', request_id: req.requestId });
});

// --- Dashboard réel ---
adminRouter.get('/dashboard', (req: AuthedRequest, res) => {
  const todayOrders = (
    db.prepare(`SELECT COUNT(*) AS c FROM orders WHERE date(created_at) = date('now')`).get() as { c: number }
  ).c;
  const pendingOrders = (
    db.prepare(`SELECT COUNT(*) AS c FROM orders WHERE status = 'pending_confirmation'`).get() as { c: number }
  ).c;
  const confirmedOrders = (
    db
      .prepare(`SELECT COUNT(*) AS c FROM orders WHERE status IN ('confirmed','preparing','ready_for_delivery','out_for_delivery')`)
      .get() as { c: number }
  ).c;
  const deliveredOrders = (
    db.prepare(`SELECT COUNT(*) AS c FROM orders WHERE status = 'delivered'`).get() as { c: number }
  ).c;
  const refusedOrCancelled = (
    db.prepare(`SELECT COUNT(*) AS c FROM orders WHERE status IN ('refused','cancelled')`).get() as { c: number }
  ).c;
  const totalOrders = (db.prepare(`SELECT COUNT(*) AS c FROM orders`).get() as { c: number }).c;

  // Séparation stricte : chiffre d'affaires commandé vs encaissé
  const orderedRevenue = (
    db
      .prepare(`SELECT COALESCE(SUM(total_xof), 0) AS s FROM orders WHERE status NOT IN ('cancelled','refused')`)
      .get() as { s: number }
  ).s;
  const collectedRevenue = (
    db.prepare(`SELECT COALESCE(SUM(total_xof), 0) AS s FROM orders WHERE payment_status = 'paid'`).get() as { s: number }
  ).s;
  const deliveredUnpaidRevenue = (
    db
      .prepare(`SELECT COALESCE(SUM(total_xof), 0) AS s FROM orders WHERE status = 'delivered' AND payment_status = 'unpaid'`)
      .get() as { s: number }
  ).s;

  const cogsPaid = (
    db
      .prepare(
        `SELECT COALESCE(SUM(oi.unit_cost_snapshot_xof * oi.quantity), 0) AS cogs
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
         WHERE o.payment_status = 'paid'`
      )
      .get() as { cogs: number }
  ).cogs;

  const collectedSubtotal = (
    db.prepare(`SELECT COALESCE(SUM(subtotal_xof), 0) AS s FROM orders WHERE payment_status = 'paid'`).get() as { s: number }
  ).s;
  const grossMargin = collectedSubtotal - cogsPaid;

  const avgBasket = totalOrders > 0 ? Math.round(orderedRevenue / Math.max(1, totalOrders - refusedOrCancelled)) : 0;
  const completedOutcomes = deliveredOrders + refusedOrCancelled;
  const deliverySuccessRate = completedOutcomes > 0 ? Math.round((deliveredOrders / completedOutcomes) * 100) : 0;
  const refusalRate = completedOutcomes > 0 ? Math.round((refusedOrCancelled / completedOutcomes) * 100) : 0;

  const outOfStockCount = (
    db
      .prepare(
        `SELECT COUNT(*) AS c FROM products p
         LEFT JOIN inventory i ON i.product_id = p.id AND i.variant_id IS NULL
         WHERE p.is_active = 1 AND (COALESCE(i.quantity_on_hand, 0) - COALESCE(i.quantity_reserved, 0)) <= 0`
      )
      .get() as { c: number }
  ).c;

  const lowStockCount = (
    db
      .prepare(
        `SELECT COUNT(*) AS c FROM products p
         JOIN inventory i ON i.product_id = p.id AND i.variant_id IS NULL
         WHERE p.is_active = 1 AND (i.quantity_on_hand - i.quantity_reserved) > 0
           AND (i.quantity_on_hand - i.quantity_reserved) <= i.low_stock_threshold`
      )
      .get() as { c: number }
  ).c;

  const draftProductsCount = (
    db.prepare(`SELECT COUNT(*) AS c FROM products WHERE status = 'draft' AND is_active = 1`).get() as { c: number }
  ).c;
  const publishedProductsCount = (
    db.prepare(`SELECT COUNT(*) AS c FROM products WHERE status = 'published' AND is_active = 1`).get() as { c: number }
  ).c;

  const sales30d = db
    .prepare(
      `SELECT date(created_at) AS day,
              COALESCE(SUM(CASE WHEN status NOT IN ('cancelled','refused') THEN total_xof ELSE 0 END), 0) AS ordered_xof,
              COALESCE(SUM(CASE WHEN payment_status = 'paid' THEN total_xof ELSE 0 END), 0) AS collected_xof,
              COUNT(*) AS orders_count
       FROM orders
       WHERE datetime(created_at) >= datetime('now', '-30 days')
       GROUP BY date(created_at)
       ORDER BY day ASC`
    )
    .all();

  const topProducts = db
    .prepare(
      `SELECT oi.product_name_snapshot AS name,
              SUM(oi.quantity) AS units_sold,
              SUM(oi.total_xof) AS revenue_xof
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       WHERE o.status NOT IN ('cancelled','refused')
       GROUP BY oi.product_id
       ORDER BY units_sold DESC
       LIMIT 6`
    )
    .all();

  const categoryBreakdown = db
    .prepare(
      `SELECT c.name AS category,
              COALESCE(SUM(oi.total_xof), 0) AS revenue_xof,
              COALESCE(SUM(oi.quantity), 0) AS units
       FROM categories c
       LEFT JOIN products p ON p.category_id = c.id
       LEFT JOIN order_items oi ON oi.product_id = p.id
       LEFT JOIN orders o ON o.id = oi.order_id AND o.status NOT IN ('cancelled','refused')
       GROUP BY c.id
       ORDER BY revenue_xof DESC`
    )
    .all();

  res.json({
    success: true,
    data: {
      kpis: {
        today_orders: todayOrders,
        pending_orders: pendingOrders,
        confirmed_orders: confirmedOrders,
        delivered_orders: deliveredOrders,
        ordered_revenue_xof: orderedRevenue,
        collected_revenue_xof: collectedRevenue,
        delivered_unpaid_xof: deliveredUnpaidRevenue,
        gross_margin_xof: grossMargin,
        average_basket_xof: avgBasket,
        delivery_success_rate: deliverySuccessRate,
        refusal_rate: refusalRate,
        out_of_stock_count: outOfStockCount,
        low_stock_count: lowStockCount,
        draft_products_count: draftProductsCount,
        published_products_count: publishedProductsCount,
      },
      sales_series: sales30d,
      top_products: topProducts,
      category_breakdown: categoryBreakdown,
    },
    request_id: req.requestId,
  });
});

// --- Produits ---
adminRouter.get('/products', (req: AuthedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT p.*, c.name AS category_name,
              COALESCE(i.quantity_on_hand, 0) AS quantity_on_hand,
              COALESCE(i.quantity_reserved, 0) AS quantity_reserved,
              MAX(0, COALESCE(i.quantity_on_hand, 0) - COALESCE(i.quantity_reserved, 0)) AS available_stock,
              COALESCE(i.low_stock_threshold, 5) AS low_stock_threshold,
              (SELECT image_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.display_order ASC LIMIT 1) AS image_url
       FROM products p
       JOIN categories c ON c.id = p.category_id
       LEFT JOIN inventory i ON i.product_id = p.id AND i.variant_id IS NULL
       ORDER BY p.created_at ASC, p.name ASC`
    )
    .all();
  res.json({ success: true, data: rows, request_id: req.requestId });
});

const productUpsertSchema = z.object({
  category_id: z.string().min(1),
  sku: z.string().trim().min(2),
  slug: z.string().trim().min(2),
  name: z.string().trim().min(2),
  short_description: z.string().trim().optional().default(''),
  description: z.string().trim().optional().default(''),
  sale_price_xof: z.number().int().min(0),
  suggested_sale_price_xof: z.number().int().min(0).optional().default(0),
  purchase_cost_xof: z.number().int().min(0).optional().default(0),
  landed_cost_xof: z.number().int().min(0).optional().default(0),
  compare_at_price_xof: z.number().int().min(0).nullable().optional().default(null),
  is_featured: z.boolean().optional().default(false),
  seo_title: z.string().trim().optional().default(''),
  seo_description: z.string().trim().optional().default(''),
  image_url: z.string().trim().optional().default(''),
});

adminRouter.post('/products', requireRoles(['admin', 'manager']), (req: AuthedRequest, res) => {
  const parsed = productUpsertSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Données produit invalides', request_id: req.requestId });
    return;
  }
  const d = parsed.data;
  const id = crypto.randomUUID();
  try {
    runInTransaction(() => {
      db.prepare(
        `INSERT INTO products (
          id, category_id, sku, slug, name, short_description, description,
          sale_price_xof, suggested_sale_price_xof, purchase_cost_xof, landed_cost_xof, compare_at_price_xof,
          status, is_featured, is_active, seo_title, seo_description
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, 1, ?, ?)`
      ).run(
        id,
        d.category_id,
        d.sku,
        d.slug,
        d.name,
        d.short_description,
        d.description,
        d.sale_price_xof,
        d.suggested_sale_price_xof,
        d.purchase_cost_xof,
        d.landed_cost_xof,
        d.compare_at_price_xof,
        d.is_featured ? 1 : 0,
        d.seo_title,
        d.seo_description
      );
      db.prepare(`INSERT INTO inventory (id, product_id, quantity_on_hand, quantity_reserved, low_stock_threshold) VALUES (?, ?, 0, 0, 5)`).run(
        crypto.randomUUID(),
        id
      );
      if (d.image_url) {
        db.prepare(`INSERT INTO product_images (id, product_id, image_url, alt_text, display_order) VALUES (?, ?, ?, ?, 0)`).run(
          crypto.randomUUID(),
          id,
          d.image_url,
          d.name
        );
      }
      logAudit(req.user!.id, 'CREATE_PRODUCT', 'products', id, null, d, req.ip || '');
    });
    res.status(201).json({ success: true, data: { id }, message: 'Produit créé en brouillon (stock 0)', request_id: req.requestId });
  } catch (err: unknown) {
    const e = err as { message?: string };
    res.status(400).json({ success: false, code: 'PRODUCT_CREATE_ERROR', message: e.message || 'SKU ou slug déjà utilisé', request_id: req.requestId });
  }
});

adminRouter.put('/products/:id', requireRoles(['admin', 'manager']), (req: AuthedRequest, res) => {
  const parsed = productUpsertSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Données invalides', request_id: req.requestId });
    return;
  }
  const d = parsed.data;
  const old = db.prepare(`SELECT * FROM products WHERE id = ?`).get(req.params.id);
  if (!old) {
    res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Produit introuvable', request_id: req.requestId });
    return;
  }

  runInTransaction(() => {
    db.prepare(
      `UPDATE products SET
        category_id = ?, sku = ?, slug = ?, name = ?, short_description = ?, description = ?,
        sale_price_xof = ?, suggested_sale_price_xof = ?, purchase_cost_xof = ?, landed_cost_xof = ?,
        compare_at_price_xof = ?, is_featured = ?, seo_title = ?, seo_description = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      d.category_id,
      d.sku,
      d.slug,
      d.name,
      d.short_description,
      d.description,
      d.sale_price_xof,
      d.suggested_sale_price_xof,
      d.purchase_cost_xof,
      d.landed_cost_xof,
      d.compare_at_price_xof,
      d.is_featured ? 1 : 0,
      d.seo_title,
      d.seo_description,
      req.params.id
    );
    if (d.image_url) {
      db.prepare(`DELETE FROM product_images WHERE product_id = ?`).run(req.params.id);
      db.prepare(`INSERT INTO product_images (id, product_id, image_url, alt_text, display_order) VALUES (?, ?, ?, ?, 0)`).run(
        crypto.randomUUID(),
        req.params.id,
        d.image_url,
        d.name
      );
    }
    logAudit(req.user!.id, 'UPDATE_PRODUCT', 'products', req.params.id, old, d, req.ip || '');
  });

  res.json({ success: true, message: 'Produit mis à jour', request_id: req.requestId });
});

adminRouter.patch('/products/:id/publish', requireRoles(['admin', 'manager']), (req: AuthedRequest, res) => {
  const targetStatus = req.body?.status as 'draft' | 'published' | 'archived';
  if (!['draft', 'published', 'archived'].includes(targetStatus)) {
    res.status(400).json({ success: false, code: 'INVALID_STATUS', message: 'Statut produit invalide', request_id: req.requestId });
    return;
  }

  const prod = db
    .prepare(
      `SELECT p.id, p.sale_price_xof, p.status, COALESCE(i.quantity_on_hand, 0) AS on_hand
       FROM products p
       LEFT JOIN inventory i ON i.product_id = p.id AND i.variant_id IS NULL
       WHERE p.id = ?`
    )
    .get(req.params.id) as { id: string; sale_price_xof: number; status: string; on_hand: number } | undefined;

  if (!prod) {
    res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Produit introuvable', request_id: req.requestId });
    return;
  }
  if (targetStatus === 'published' && prod.sale_price_xof <= 0) {
    res.status(400).json({
      success: false,
      code: 'PRICE_REQUIRED',
      message: 'Définissez un prix de vente validé (> 0 FCFA) avant de publier ce produit.',
      request_id: req.requestId,
    });
    return;
  }

  db.prepare(`UPDATE products SET status = ?, updated_at = datetime('now') WHERE id = ?`).run(targetStatus, req.params.id);
  logAudit(req.user!.id, 'PUBLISH_PRODUCT', 'products', req.params.id, { status: prod.status }, { status: targetStatus }, req.ip || '');
  res.json({ success: true, message: `Statut du produit passé à ${targetStatus}`, request_id: req.requestId });
});

adminRouter.get('/products/:id', (req: AuthedRequest, res) => {
  const product = db
    .prepare(
      `SELECT p.*, c.name AS category_name,
              COALESCE(i.quantity_on_hand, 0) AS quantity_on_hand,
              COALESCE(i.quantity_reserved, 0) AS quantity_reserved,
              MAX(0, COALESCE(i.quantity_on_hand, 0) - COALESCE(i.quantity_reserved, 0)) AS available_stock,
              COALESCE(i.low_stock_threshold, 5) AS low_stock_threshold,
              (SELECT image_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.display_order ASC LIMIT 1) AS image_url
       FROM products p
       JOIN categories c ON c.id = p.category_id
       LEFT JOIN inventory i ON i.product_id = p.id AND i.variant_id IS NULL
       WHERE p.id = ?`
    )
    .get(req.params.id);

  if (!product) {
    res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Produit introuvable', request_id: req.requestId });
    return;
  }

  const images = db.prepare(`SELECT * FROM product_images WHERE product_id = ? ORDER BY display_order ASC`).all(req.params.id);
  const variants = db.prepare(`SELECT * FROM product_variants WHERE product_id = ? ORDER BY created_at ASC`).all(req.params.id);
  res.json({ success: true, data: { ...product, images, variants }, request_id: req.requestId });
});

const variantCreateSchema = z.object({
  sku: z.string().trim().min(2),
  name: z.string().trim().min(1),
  attributes: z.union([z.string(), z.record(z.string(), z.string())]).optional().default('{}'),
  sale_price_xof: z.number().int().min(0).nullable().optional().default(null),
});

adminRouter.post('/products/:id/variants', requireRoles(['admin', 'manager']), (req: AuthedRequest, res) => {
  const parsed = variantCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Variante invalide', request_id: req.requestId });
    return;
  }
  const prod = db.prepare(`SELECT id FROM products WHERE id = ?`).get(req.params.id);
  if (!prod) {
    res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Produit introuvable', request_id: req.requestId });
    return;
  }
  const id = crypto.randomUUID();
  const attrsJson = typeof parsed.data.attributes === 'string' ? parsed.data.attributes : JSON.stringify(parsed.data.attributes);
  try {
    db.prepare(
      `INSERT INTO product_variants (id, product_id, sku, name, attributes, sale_price_xof, is_active)
       VALUES (?, ?, ?, ?, ?, ?, 1)`
    ).run(id, req.params.id, parsed.data.sku, parsed.data.name, attrsJson, parsed.data.sale_price_xof);
    logAudit(req.user!.id, 'CREATE_VARIANT', 'product_variants', id, null, parsed.data, req.ip || '');
    res.status(201).json({ success: true, data: { id }, message: 'Variante ajoutée', request_id: req.requestId });
  } catch {
    res.status(400).json({ success: false, code: 'VARIANT_DUPLICATE', message: 'Ce SKU variante existe déjà', request_id: req.requestId });
  }
});

adminRouter.delete('/products/:id/variants/:variantId', requireRoles(['admin', 'manager']), (req: AuthedRequest, res) => {
  const existing = db
    .prepare(`SELECT id, sku, name FROM product_variants WHERE id = ? AND product_id = ?`)
    .get(req.params.variantId, req.params.id);
  if (!existing) {
    res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Variante introuvable', request_id: req.requestId });
    return;
  }
  db.prepare(`DELETE FROM product_variants WHERE id = ? AND product_id = ?`).run(req.params.variantId, req.params.id);
  logAudit(req.user!.id, 'DELETE_VARIANT', 'product_variants', req.params.variantId, existing, null, req.ip || '');
  res.json({ success: true, message: 'Variante supprimée', request_id: req.requestId });
});

adminRouter.delete('/products/:id', requireRoles(['admin']), (req: AuthedRequest, res) => {
  const hasOrders = (
    db.prepare(`SELECT COUNT(*) AS c FROM order_items WHERE product_id = ?`).get(req.params.id) as { c: number }
  ).c;
  if (hasOrders > 0) {
    db.prepare(`UPDATE products SET status = 'archived', is_active = 0, updated_at = datetime('now') WHERE id = ?`).run(req.params.id);
    logAudit(req.user!.id, 'ARCHIVE_PRODUCT', 'products', req.params.id, null, { reason: 'historique commandes' }, req.ip || '');
    res.json({ success: true, message: 'Produit archivé (lié à des commandes historiques)', request_id: req.requestId });
    return;
  }
  db.prepare(`DELETE FROM products WHERE id = ?`).run(req.params.id);
  logAudit(req.user!.id, 'DELETE_PRODUCT', 'products', req.params.id, null, null, req.ip || '');
  res.json({ success: true, message: 'Produit supprimé', request_id: req.requestId });
});

// --- Catégories ---
adminRouter.get('/categories', (req: AuthedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT c.*, COUNT(p.id) AS product_count
       FROM categories c LEFT JOIN products p ON p.category_id = c.id
       GROUP BY c.id ORDER BY c.display_order ASC`
    )
    .all();
  res.json({ success: true, data: rows, request_id: req.requestId });
});

adminRouter.post('/categories', requireRoles(['admin', 'manager']), (req: AuthedRequest, res) => {
  const { name, slug, description, image_url, display_order } = req.body || {};
  if (!name || !slug) {
    res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Nom et slug requis', request_id: req.requestId });
    return;
  }
  const id = crypto.randomUUID();
  try {
    db.prepare(`INSERT INTO categories (id, name, slug, description, image_url, display_order, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)`).run(
      id,
      String(name).trim(),
      String(slug).trim(),
      String(description || ''),
      String(image_url || ''),
      Number(display_order) || 0
    );
    logAudit(req.user!.id, 'CREATE_CATEGORY', 'categories', id, null, { name, slug }, req.ip || '');
    res.status(201).json({ success: true, data: { id }, request_id: req.requestId });
  } catch {
    res.status(400).json({ success: false, code: 'CATEGORY_DUPLICATE', message: 'Ce slug catégorie est déjà utilisé', request_id: req.requestId });
  }
});

adminRouter.put('/categories/:id', requireRoles(['admin', 'manager']), (req: AuthedRequest, res) => {
  const { name, slug, description, image_url, display_order, is_active } = req.body || {};
  const existing = db.prepare(`SELECT * FROM categories WHERE id = ?`).get(req.params.id);
  if (!existing) {
    res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Catégorie introuvable', request_id: req.requestId });
    return;
  }
  db.prepare(
    `UPDATE categories SET name = ?, slug = ?, description = ?, image_url = ?, display_order = ?, is_active = ?, updated_at = datetime('now') WHERE id = ?`
  ).run(name, slug, description || '', image_url || '', Number(display_order) || 0, is_active === false ? 0 : 1, req.params.id);
  logAudit(req.user!.id, 'UPDATE_CATEGORY', 'categories', req.params.id, existing, { name, slug }, req.ip || '');
  res.json({ success: true, message: 'Catégorie mise à jour', request_id: req.requestId });
});

adminRouter.delete('/categories/:id', requireRoles(['admin', 'manager']), (req: AuthedRequest, res) => {
  const count = (db.prepare(`SELECT COUNT(*) AS c FROM products WHERE category_id = ?`).get(req.params.id) as { c: number }).c;
  if (count > 0) {
    res.status(409).json({
      success: false,
      code: 'CATEGORY_IN_USE',
      message: `Impossible de supprimer cette catégorie : ${count} produit(s) y sont rattachés.`,
      request_id: req.requestId,
    });
    return;
  }
  db.prepare(`DELETE FROM categories WHERE id = ?`).run(req.params.id);
  logAudit(req.user!.id, 'DELETE_CATEGORY', 'categories', req.params.id, null, null, req.ip || '');
  res.json({ success: true, message: 'Catégorie supprimée', request_id: req.requestId });
});

// --- Commandes & Réservations & Encaissements séparés ---
adminRouter.get('/orders', (req: AuthedRequest, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
  const paymentStatus = typeof req.query.payment_status === 'string' ? req.query.payment_status.trim() : '';
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

  const where: string[] = ['1=1'];
  const params: string[] = [];
  if (status) {
    where.push('o.status = ?');
    params.push(status);
  }
  if (paymentStatus) {
    where.push('o.payment_status = ?');
    params.push(paymentStatus);
  }
  if (q) {
    where.push('(o.order_number LIKE ? OR o.customer_name LIKE ? OR o.customer_phone LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like);
  }

  const rows = db
    .prepare(
      `SELECT o.*,
              (SELECT COUNT(*) FROM order_items oi WHERE oi.order_id = o.id) AS items_count
       FROM orders o
       WHERE ${where.join(' AND ')}
       ORDER BY o.created_at DESC`
    )
    .all(...params);
  res.json({ success: true, data: rows, request_id: req.requestId });
});

adminRouter.get('/orders/:id', (req: AuthedRequest, res) => {
  const order = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(req.params.id);
  if (!order) {
    res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Commande introuvable', request_id: req.requestId });
    return;
  }
  const items = db.prepare(`SELECT * FROM order_items WHERE order_id = ?`).all(req.params.id);
  const history = db.prepare(`SELECT * FROM order_status_history WHERE order_id = ? ORDER BY created_at ASC`).all(req.params.id);
  const payments = db.prepare(`SELECT * FROM payments WHERE order_id = ? ORDER BY created_at DESC`).all(req.params.id);
  res.json({ success: true, data: { ...order, items, history, payments }, request_id: req.requestId });
});

adminRouter.post('/orders/:id/confirm', requireRoles(['admin', 'manager', 'order_manager']), (req: AuthedRequest, res) => {
  try {
    runInTransaction(() => {
      const order = db.prepare(`SELECT id, status FROM orders WHERE id = ?`).get(req.params.id) as
        | { id: string; status: string }
        | undefined;
      if (!order) throw Object.assign(new Error('Commande introuvable'), { status: 404, code: 'NOT_FOUND' });
      if (!ALLOWED_TRANSITIONS[order.status]?.includes('confirmed')) {
        throw Object.assign(new Error(`Transition impossible depuis ${order.status}`), { status: 409, code: 'INVALID_TRANSITION' });
      }

      const items = db.prepare(`SELECT product_id, product_name_snapshot, quantity FROM order_items WHERE order_id = ?`).all(order.id) as Array<{
        product_id: string;
        product_name_snapshot: string;
        quantity: number;
      }>;

      for (const it of items) {
        const inv = db
          .prepare(`SELECT id, quantity_on_hand, quantity_reserved FROM inventory WHERE product_id = ? AND variant_id IS NULL`)
          .get(it.product_id) as { id: string; quantity_on_hand: number; quantity_reserved: number } | undefined;

        const avail = inv ? inv.quantity_on_hand - inv.quantity_reserved : 0;
        if (!inv || avail < it.quantity) {
          throw Object.assign(new Error(`Stock insuffisant pour ${it.product_name_snapshot} (${avail} disponible)`), {
            status: 409,
            code: 'INSUFFICIENT_STOCK',
          });
        }

        db.prepare(`UPDATE inventory SET quantity_reserved = quantity_reserved + ?, updated_at = datetime('now') WHERE id = ?`).run(
          it.quantity,
          inv.id
        );
        db.prepare(`INSERT INTO stock_reservations (id, order_id, product_id, quantity, status) VALUES (?, ?, ?, ?, 'active')`).run(
          crypto.randomUUID(),
          order.id,
          it.product_id,
          it.quantity
        );
        db.prepare(
          `INSERT INTO stock_movements (id, product_id, movement_type, quantity, reference_type, reference_id, reason, actor_user_id)
           VALUES (?, ?, 'reservation', ?, 'order', ?, 'Réservation automatique à la confirmation', ?)`
        ).run(crypto.randomUUID(), it.product_id, it.quantity, order.id, req.user!.id);
      }

      db.prepare(`UPDATE orders SET status = 'confirmed', reservation_status = 'reserved', updated_at = datetime('now') WHERE id = ?`).run(order.id);
      db.prepare(
        `INSERT INTO order_status_history (id, order_id, previous_status, new_status, reason, actor_user_id)
         VALUES (?, ?, ?, 'confirmed', 'Disponibilité confirmée et stock réservé', ?)`
      ).run(crypto.randomUUID(), order.id, order.status, req.user!.id);
    });

    res.json({ success: true, message: 'Commande confirmée et stock réservé', request_id: req.requestId });
  } catch (err: unknown) {
    const e = err as { status?: number; code?: string; message?: string };
    res.status(e.status || 500).json({ success: false, code: e.code || 'CONFIRM_ERROR', message: e.message || 'Erreur confirmation', request_id: req.requestId });
  }
});

adminRouter.patch('/orders/:id/status', requireRoles(['admin', 'manager', 'order_manager', 'delivery_manager']), (req: AuthedRequest, res) => {
  const newStatus = String(req.body?.status || '');
  const reason = String(req.body?.reason || '');
  const restock = Boolean(req.body?.restock);

  try {
    runInTransaction(() => {
      const order = db.prepare(`SELECT id, status, reservation_status FROM orders WHERE id = ?`).get(req.params.id) as
        | { id: string; status: string; reservation_status: string }
        | undefined;
      if (!order) throw Object.assign(new Error('Commande introuvable'), { status: 404, code: 'NOT_FOUND' });

      if (!ALLOWED_TRANSITIONS[order.status]?.includes(newStatus)) {
        throw Object.assign(new Error(`Transition non autorisée: ${order.status} → ${newStatus}`), {
          status: 409,
          code: 'INVALID_TRANSITION',
        });
      }

      if (newStatus === 'cancelled' || newStatus === 'refused') {
        const activeRes = db
          .prepare(`SELECT id, product_id, quantity FROM stock_reservations WHERE order_id = ? AND status = 'active'`)
          .all(order.id) as Array<{ id: string; product_id: string; quantity: number }>;

        for (const r of activeRes) {
          db.prepare(
            `UPDATE inventory SET quantity_reserved = MAX(0, quantity_reserved - ?), updated_at = datetime('now')
             WHERE product_id = ? AND variant_id IS NULL`
          ).run(r.quantity, r.product_id);
          db.prepare(`UPDATE stock_reservations SET status = 'released' WHERE id = ?`).run(r.id);
          db.prepare(
            `INSERT INTO stock_movements (id, product_id, movement_type, quantity, reference_type, reference_id, reason, actor_user_id)
             VALUES (?, ?, 'release', ?, 'order', ?, ?, ?)`
          ).run(crypto.randomUUID(), r.product_id, r.quantity, order.id, reason || `Libération (${newStatus})`, req.user!.id);
        }
        db.prepare(`UPDATE orders SET reservation_status = 'released' WHERE id = ?`).run(order.id);
      }

      if (newStatus === 'delivered') {
        // Consomme la réservation et décrémente le stock physique.
        // RÈGLE CRITIQUE : payment_status RESTE 'unpaid' jusqu'à confirmation d'encaissement !
        const activeRes = db
          .prepare(`SELECT id, product_id, quantity FROM stock_reservations WHERE order_id = ? AND status = 'active'`)
          .all(order.id) as Array<{ id: string; product_id: string; quantity: number }>;

        for (const r of activeRes) {
          db.prepare(
            `UPDATE inventory
             SET quantity_on_hand = MAX(0, quantity_on_hand - ?),
                 quantity_reserved = MAX(0, quantity_reserved - ?),
                 updated_at = datetime('now')
             WHERE product_id = ? AND variant_id IS NULL`
          ).run(r.quantity, r.quantity, r.product_id);
          db.prepare(`UPDATE stock_reservations SET status = 'consumed' WHERE id = ?`).run(r.id);
          db.prepare(
            `INSERT INTO stock_movements (id, product_id, movement_type, quantity, reference_type, reference_id, reason, actor_user_id)
             VALUES (?, ?, 'sale_out', ?, 'order', ?, 'Sortie physique sur livraison effectuée', ?)`
          ).run(crypto.randomUUID(), r.product_id, -r.quantity, order.id, req.user!.id);
        }
        db.prepare(`UPDATE orders SET reservation_status = 'consumed', delivered_at = datetime('now') WHERE id = ?`).run(order.id);
      }

      if (newStatus === 'returned' && restock) {
        const items = db.prepare(`SELECT product_id, quantity FROM order_items WHERE order_id = ?`).all(order.id) as Array<{
          product_id: string;
          quantity: number;
        }>;
        for (const it of items) {
          db.prepare(
            `UPDATE inventory SET quantity_on_hand = quantity_on_hand + ?, updated_at = datetime('now')
             WHERE product_id = ? AND variant_id IS NULL`
          ).run(it.quantity, it.product_id);
          db.prepare(
            `INSERT INTO stock_movements (id, product_id, movement_type, quantity, reference_type, reference_id, reason, actor_user_id)
             VALUES (?, ?, 'return_in', ?, 'order', ?, ?, ?)`
          ).run(crypto.randomUUID(), it.product_id, it.quantity, order.id, reason || 'Retour client contrôlé et remis en stock', req.user!.id);
        }
      }

      db.prepare(`UPDATE orders SET status = ?, updated_at = datetime('now') WHERE id = ?`).run(newStatus, order.id);
      db.prepare(
        `INSERT INTO order_status_history (id, order_id, previous_status, new_status, reason, actor_user_id)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(crypto.randomUUID(), order.id, order.status, newStatus, reason || `Statut mis à jour vers ${newStatus}`, req.user!.id);
    });

    res.json({ success: true, message: `Commande passée à ${newStatus}`, request_id: req.requestId });
  } catch (err: unknown) {
    const e = err as { status?: number; code?: string; message?: string };
    res.status(e.status || 500).json({ success: false, code: e.code || 'STATUS_ERROR', message: e.message || 'Erreur statut', request_id: req.requestId });
  }
});

adminRouter.post('/orders/:id/cancel', requireRoles(['admin', 'manager', 'order_manager']), (req: AuthedRequest, res) => {
  const reason = String(req.body?.reason || 'Annulation administrative').trim();
  try {
    runInTransaction(() => {
      const order = db.prepare(`SELECT id, status FROM orders WHERE id = ?`).get(req.params.id) as
        | { id: string; status: string }
        | undefined;
      if (!order) throw Object.assign(new Error('Commande introuvable'), { status: 404, code: 'NOT_FOUND' });
      if (!ALLOWED_TRANSITIONS[order.status]?.includes('cancelled')) {
        throw Object.assign(new Error(`Annulation impossible depuis le statut ${order.status}`), {
          status: 409,
          code: 'INVALID_TRANSITION',
        });
      }

      const activeRes = db
        .prepare(`SELECT id, product_id, quantity FROM stock_reservations WHERE order_id = ? AND status = 'active'`)
        .all(order.id) as Array<{ id: string; product_id: string; quantity: number }>;

      for (const r of activeRes) {
        db.prepare(
          `UPDATE inventory SET quantity_reserved = MAX(0, quantity_reserved - ?), updated_at = datetime('now')
           WHERE product_id = ? AND variant_id IS NULL`
        ).run(r.quantity, r.product_id);
        db.prepare(`UPDATE stock_reservations SET status = 'released' WHERE id = ?`).run(r.id);
        db.prepare(
          `INSERT INTO stock_movements (id, product_id, movement_type, quantity, reference_type, reference_id, reason, actor_user_id)
           VALUES (?, ?, 'release', ?, 'order', ?, ?, ?)`
        ).run(crypto.randomUUID(), r.product_id, r.quantity, order.id, reason, req.user!.id);
      }

      db.prepare(
        `UPDATE orders SET status = 'cancelled', reservation_status = CASE WHEN reservation_status = 'reserved' THEN 'released' ELSE reservation_status END, updated_at = datetime('now') WHERE id = ?`
      ).run(order.id);
      db.prepare(
        `INSERT INTO order_status_history (id, order_id, previous_status, new_status, reason, actor_user_id)
         VALUES (?, ?, ?, 'cancelled', ?, ?)`
      ).run(crypto.randomUUID(), order.id, order.status, reason, req.user!.id);
      logAudit(req.user!.id, 'CANCEL_ORDER', 'orders', order.id, { status: order.status }, { status: 'cancelled', reason }, req.ip || '');
    });
    res.json({ success: true, message: 'Commande annulée et stock libéré', request_id: req.requestId });
  } catch (err: unknown) {
    const e = err as { status?: number; code?: string; message?: string };
    res.status(e.status || 500).json({ success: false, code: e.code || 'CANCEL_ERROR', message: e.message || 'Erreur annulation', request_id: req.requestId });
  }
});

// Enregistrement explicite de l'encaissement (séparé de la livraison !)
adminRouter.post('/orders/:id/collect-payment', requireRoles(['admin', 'manager', 'order_manager', 'delivery_manager']), (req: AuthedRequest, res) => {
  const collectedBy = String(req.body?.collected_by || '').trim();
  const notes = String(req.body?.notes || '').trim();
  if (!collectedBy) {
    res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Veuillez indiquer la personne ayant remis les fonds', request_id: req.requestId });
    return;
  }

  try {
    runInTransaction(() => {
      const order = db.prepare(`SELECT id, status, payment_status, total_xof FROM orders WHERE id = ?`).get(req.params.id) as
        | { id: string; status: string; payment_status: string; total_xof: number }
        | undefined;
      if (!order) throw Object.assign(new Error('Commande introuvable'), { status: 404, code: 'NOT_FOUND' });
      if (order.status !== 'delivered') {
        throw Object.assign(new Error("La commande doit être au statut 'delivered' avant confirmation d'encaissement."), {
          status: 409,
          code: 'NOT_DELIVERED',
        });
      }
      if (order.payment_status === 'paid') {
        throw Object.assign(new Error('Cette commande est déjà marquée comme encaissée.'), {
          status: 409,
          code: 'ALREADY_PAID',
        });
      }

      db.prepare(`UPDATE orders SET payment_status = 'paid', updated_at = datetime('now') WHERE id = ?`).run(order.id);
      db.prepare(
        `UPDATE payments SET status = 'paid', collected_by = ?, collected_at = datetime('now'), notes = ? WHERE order_id = ?`
      ).run(collectedBy, notes, order.id);

      logAudit(req.user!.id, 'COLLECT_PAYMENT', 'orders', order.id, { payment_status: 'unpaid' }, { payment_status: 'paid', collected_by: collectedBy }, req.ip || '');
    });
    res.json({ success: true, message: 'Encaissement confirmé et enregistré en comptabilité', request_id: req.requestId });
  } catch (err: unknown) {
    const e = err as { status?: number; code?: string; message?: string };
    res.status(e.status || 500).json({ success: false, code: e.code || 'PAYMENT_ERROR', message: e.message || 'Erreur encaissement', request_id: req.requestId });
  }
});

// --- Livraisons ---
adminRouter.get('/deliveries', (req: AuthedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT o.id, o.order_number, o.customer_name, o.customer_phone, o.delivery_city, o.delivery_commune,
              o.delivery_neighborhood, o.delivery_address, o.total_xof, o.delivery_fee_xof,
              o.status, o.payment_status, o.courier_name, o.courier_phone, o.dispatched_at, o.delivered_at, o.created_at,
              p.collected_by, p.collected_at
       FROM orders o
       LEFT JOIN payments p ON p.order_id = o.id
       WHERE o.status IN ('confirmed','preparing','ready_for_delivery','out_for_delivery','delivered','refused','returned')
       ORDER BY o.created_at DESC`
    )
    .all();
  res.json({ success: true, data: rows, request_id: req.requestId });
});

adminRouter.post('/deliveries/assign', requireRoles(['admin', 'manager', 'delivery_manager']), (req: AuthedRequest, res) => {
  const { order_id, courier_name, courier_phone } = req.body || {};
  if (!order_id || !courier_name || !courier_phone) {
    res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Commande, nom et téléphone du livreur requis', request_id: req.requestId });
    return;
  }
  db.prepare(
    `UPDATE orders SET courier_name = ?, courier_phone = ?, dispatched_at = COALESCE(dispatched_at, datetime('now')), updated_at = datetime('now') WHERE id = ?`
  ).run(String(courier_name).trim(), String(courier_phone).trim(), String(order_id));
  logAudit(req.user!.id, 'ASSIGN_COURIER', 'orders', String(order_id), null, { courier_name, courier_phone }, req.ip || '');
  res.json({ success: true, message: 'Livreur affecté à la commande', request_id: req.requestId });
});

// --- Stocks ---
adminRouter.get('/inventory', (req: AuthedRequest, res) => {
  const items = db
    .prepare(
      `SELECT i.*, p.name AS product_name, p.sku, p.status AS product_status, c.name AS category_name,
              MAX(0, i.quantity_on_hand - i.quantity_reserved) AS available_stock
       FROM inventory i
       JOIN products p ON p.id = i.product_id
       JOIN categories c ON c.id = p.category_id
       WHERE i.variant_id IS NULL
       ORDER BY available_stock ASC, p.name ASC`
    )
    .all();

  const movements = db
    .prepare(
      `SELECT m.*, p.name AS product_name, p.sku, up.full_name AS actor_name
       FROM stock_movements m
       JOIN products p ON p.id = m.product_id
       LEFT JOIN user_profiles up ON up.id = m.actor_user_id
       ORDER BY m.created_at DESC LIMIT 80`
    )
    .all();

  res.json({ success: true, data: { items, movements }, request_id: req.requestId });
});

adminRouter.post('/inventory/movements', requireRoles(['admin', 'manager', 'inventory_manager']), (req: AuthedRequest, res) => {
  const { product_id, movement_type, quantity, reason } = req.body || {};
  const qty = Number(quantity);
  if (!product_id || !['adjustment_in', 'adjustment_out'].includes(movement_type) || !Number.isInteger(qty) || qty <= 0 || !reason) {
    res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Produit, type, quantité positive et motif obligatoires', request_id: req.requestId });
    return;
  }

  try {
    runInTransaction(() => {
      const inv = db.prepare(`SELECT id, quantity_on_hand, quantity_reserved FROM inventory WHERE product_id = ? AND variant_id IS NULL`).get(
        String(product_id)
      ) as { id: string; quantity_on_hand: number; quantity_reserved: number } | undefined;

      if (!inv) throw Object.assign(new Error('Stock introuvable'), { status: 404, code: 'NOT_FOUND' });

      const delta = movement_type === 'adjustment_in' ? qty : -qty;
      const newOnHand = inv.quantity_on_hand + delta;
      if (newOnHand < inv.quantity_reserved) {
        throw Object.assign(new Error('Impossible de descendre sous le stock déjà réservé'), { status: 409, code: 'BELOW_RESERVED' });
      }

      db.prepare(`UPDATE inventory SET quantity_on_hand = ?, updated_at = datetime('now') WHERE id = ?`).run(newOnHand, inv.id);
      db.prepare(
        `INSERT INTO stock_movements (id, product_id, movement_type, quantity, reference_type, reference_id, reason, actor_user_id)
         VALUES (?, ?, ?, ?, 'manual', ?, ?, ?)`
      ).run(crypto.randomUUID(), String(product_id), movement_type, delta, crypto.randomUUID(), String(reason).trim(), req.user!.id);
    });
    res.status(201).json({ success: true, message: 'Mouvement de stock enregistré', request_id: req.requestId });
  } catch (err: unknown) {
    const e = err as { status?: number; code?: string; message?: string };
    res.status(e.status || 500).json({ success: false, code: e.code || 'STOCK_ERROR', message: e.message || 'Erreur stock', request_id: req.requestId });
  }
});

// --- Fournisseurs & Approvisionnements Chine ---
adminRouter.get('/suppliers', (req: AuthedRequest, res) => {
  const rows = db.prepare(`SELECT * FROM suppliers ORDER BY created_at DESC`).all();
  res.json({ success: true, data: rows, request_id: req.requestId });
});

adminRouter.post('/suppliers', requireRoles(['admin', 'manager', 'inventory_manager']), (req: AuthedRequest, res) => {
  const { company_name, country, platform, website_url, contact_name, contact, notes } = req.body || {};
  if (!company_name) {
    res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Nom de fournisseur requis', request_id: req.requestId });
    return;
  }
  const id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO suppliers (id, company_name, country, platform, website_url, contact_name, contact, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, company_name, country || 'Chine', platform || 'Alibaba', website_url || '', contact_name || '', contact || '', notes || '');
  logAudit(req.user!.id, 'CREATE_SUPPLIER', 'suppliers', id, null, { company_name, platform }, req.ip || '');
  res.status(201).json({ success: true, data: { id }, request_id: req.requestId });
});

adminRouter.put('/suppliers/:id', requireRoles(['admin', 'manager', 'inventory_manager']), (req: AuthedRequest, res) => {
  const { company_name, country, platform, website_url, contact_name, contact, notes } = req.body || {};
  const existing = db.prepare(`SELECT * FROM suppliers WHERE id = ?`).get(req.params.id);
  if (!existing) {
    res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Fournisseur introuvable', request_id: req.requestId });
    return;
  }
  if (!company_name) {
    res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Nom de fournisseur requis', request_id: req.requestId });
    return;
  }
  db.prepare(
    `UPDATE suppliers SET company_name = ?, country = ?, platform = ?, website_url = ?, contact_name = ?, contact = ?, notes = ? WHERE id = ?`
  ).run(company_name, country || 'Chine', platform || 'Alibaba', website_url || '', contact_name || '', contact || '', notes || '', req.params.id);
  logAudit(req.user!.id, 'UPDATE_SUPPLIER', 'suppliers', req.params.id, existing, { company_name, platform }, req.ip || '');
  res.json({ success: true, message: 'Fournisseur mis à jour', request_id: req.requestId });
});

adminRouter.get('/purchases', (req: AuthedRequest, res) => {
  const orders = db
    .prepare(
      `SELECT po.*, s.company_name AS supplier_name, s.platform
       FROM purchase_orders po
       JOIN suppliers s ON s.id = po.supplier_id
       ORDER BY po.created_at DESC`
    )
    .all() as Array<Record<string, unknown>>;

  const itemsStmt = db.prepare(
    `SELECT poi.*, p.name AS product_name, p.sku
     FROM purchase_order_items poi
     JOIN products p ON p.id = poi.product_id
     WHERE poi.purchase_order_id = ?`
  );
  const enriched = orders.map((o) => ({ ...o, items: itemsStmt.all(String(o.id)) }));
  res.json({ success: true, data: enriched, request_id: req.requestId });
});

const createPurchaseSchema = z.object({
  supplier_id: z.string().min(1),
  allocation_method: z.enum(['value', 'quantity', 'weight']).default('value'),
  transport_cost_xof: z.number().int().min(0).default(0),
  insurance_cost_xof: z.number().int().min(0).default(0),
  customs_cost_xof: z.number().int().min(0).default(0),
  forwarder_cost_xof: z.number().int().min(0).default(0),
  other_costs_xof: z.number().int().min(0).default(0),
  expected_arrival: z.string().optional().default(''),
  items: z
    .array(
      z.object({
        product_id: z.string().min(1),
        supplier_reference: z.string().optional().default(''),
        quantity_ordered: z.number().int().min(1),
        purchase_unit_price: z.number().int().min(0),
        unit_weight_kg: z.number().positive().default(0.5),
      })
    )
    .min(1),
});

adminRouter.post('/purchases', requireRoles(['admin', 'manager', 'inventory_manager']), (req: AuthedRequest, res) => {
  const parsed = createPurchaseSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Données approvisionnement invalides', request_id: req.requestId });
    return;
  }
  const d = parsed.data;
  const purchaseAmount = d.items.reduce((acc, it) => acc + it.purchase_unit_price * it.quantity_ordered, 0);
  const totalCommon = d.transport_cost_xof + d.insurance_cost_xof + d.customs_cost_xof + d.forwarder_cost_xof + d.other_costs_xof;
  const totalCost = purchaseAmount + totalCommon;
  const id = crypto.randomUUID();
  const ref = `PO-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

  runInTransaction(() => {
    db.prepare(
      `INSERT INTO purchase_orders (
        id, supplier_id, reference, status, allocation_method,
        purchase_amount, transport_cost_xof, insurance_cost_xof, customs_cost_xof,
        forwarder_cost_xof, other_costs_xof, total_cost_xof, expected_arrival
      ) VALUES (?, ?, ?, 'ordered', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      d.supplier_id,
      ref,
      d.allocation_method,
      purchaseAmount,
      d.transport_cost_xof,
      d.insurance_cost_xof,
      d.customs_cost_xof,
      d.forwarder_cost_xof,
      d.other_costs_xof,
      totalCost,
      d.expected_arrival
    );

    const insItem = db.prepare(
      `INSERT INTO purchase_order_items (
        id, purchase_order_id, product_id, supplier_reference,
        quantity_ordered, quantity_received, purchase_unit_price, unit_weight_kg, landed_unit_cost_xof
      ) VALUES (?, ?, ?, ?, ?, 0, ?, ?, 0)`
    );
    for (const it of d.items) {
      insItem.run(crypto.randomUUID(), id, it.product_id, it.supplier_reference, it.quantity_ordered, it.purchase_unit_price, it.unit_weight_kg);
    }
  });

  res.status(201).json({ success: true, data: { id, reference: ref }, message: 'Approvisionnement enregistré', request_id: req.requestId });
});

adminRouter.post('/purchases/:id/receive', requireRoles(['admin', 'manager', 'inventory_manager']), (req: AuthedRequest, res) => {
  try {
    runInTransaction(() => {
      const po = db.prepare(`SELECT * FROM purchase_orders WHERE id = ?`).get(req.params.id) as
        | {
            id: string;
            reference: string;
            status: string;
            allocation_method: 'value' | 'quantity' | 'weight';
            transport_cost_xof: number;
            insurance_cost_xof: number;
            customs_cost_xof: number;
            forwarder_cost_xof: number;
            other_costs_xof: number;
          }
        | undefined;
      if (!po) throw Object.assign(new Error('Approvisionnement introuvable'), { status: 404, code: 'NOT_FOUND' });
      if (po.status === 'received') {
        throw Object.assign(new Error('Cet approvisionnement a déjà été réceptionné'), { status: 409, code: 'ALREADY_RECEIVED' });
      }

      const items = db.prepare(`SELECT * FROM purchase_order_items WHERE purchase_order_id = ?`).all(po.id) as Array<{
        id: string;
        product_id: string;
        quantity_ordered: number;
        purchase_unit_price: number;
        unit_weight_kg: number;
      }>;

      const receivedOverrides = (req.body?.received_quantities || {}) as Record<string, number>;
      const totalCommon =
        po.transport_cost_xof + po.insurance_cost_xof + po.customs_cost_xof + po.forwarder_cost_xof + po.other_costs_xof;

      const enriched = items.map((it) => {
        const qtyRec = Number.isInteger(receivedOverrides[it.id]) ? Math.max(0, receivedOverrides[it.id]) : it.quantity_ordered;
        let weight = 0;
        if (po.allocation_method === 'quantity') weight = qtyRec;
        else if (po.allocation_method === 'weight') weight = Math.round(it.unit_weight_kg * 1000) * qtyRec;
        else weight = it.purchase_unit_price * qtyRec;
        return { ...it, qtyRec, weight };
      });

      const sumWeights = enriched.reduce((s, it) => s + it.weight, 0) || 1;
      let allocated = 0;

      enriched.forEach((it, idx) => {
        if (it.qtyRec <= 0) return;
        const share =
          idx === enriched.length - 1 ? totalCommon - allocated : Math.floor((totalCommon * it.weight) / sumWeights);
        if (idx < enriched.length - 1) allocated += share;

        const lineTotalCost = it.purchase_unit_price * it.qtyRec + share;
        const landedUnit = Math.round(lineTotalCost / it.qtyRec);

        db.prepare(`UPDATE purchase_order_items SET quantity_received = ?, landed_unit_cost_xof = ? WHERE id = ?`).run(
          it.qtyRec,
          landedUnit,
          it.id
        );
        db.prepare(
          `UPDATE products SET purchase_cost_xof = ?, landed_cost_xof = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(it.purchase_unit_price, landedUnit, it.product_id);

        db.prepare(
          `UPDATE inventory SET quantity_on_hand = quantity_on_hand + ?, updated_at = datetime('now') WHERE product_id = ? AND variant_id IS NULL`
        ).run(it.qtyRec, it.product_id);

        db.prepare(
          `INSERT INTO stock_movements (id, product_id, movement_type, quantity, reference_type, reference_id, reason, actor_user_id)
           VALUES (?, ?, 'purchase_receipt', ?, 'purchase_order', ?, ?, ?)`
        ).run(crypto.randomUUID(), it.product_id, it.qtyRec, po.id, `Réception approvisionnement ${po.reference}`, req.user!.id);
      });

      db.prepare(`UPDATE purchase_orders SET status = 'received', received_at = datetime('now') WHERE id = ?`).run(po.id);
    });

    res.json({ success: true, message: 'Réception enregistrée, coûts rendus calculés et stocks crédités', request_id: req.requestId });
  } catch (err: unknown) {
    const e = err as { status?: number; code?: string; message?: string };
    res.status(e.status || 500).json({ success: false, code: e.code || 'RECEIVE_ERROR', message: e.message || 'Erreur réception', request_id: req.requestId });
  }
});

// --- Clients ---
adminRouter.get('/customers', (req: AuthedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT c.*,
              COUNT(o.id) AS orders_count,
              COALESCE(SUM(CASE WHEN o.payment_status = 'paid' THEN o.total_xof ELSE 0 END), 0) AS total_paid_xof
       FROM customers c
       LEFT JOIN orders o ON o.customer_id = c.id
       GROUP BY c.id
       ORDER BY c.updated_at DESC`
    )
    .all();
  res.json({ success: true, data: rows, request_id: req.requestId });
});

adminRouter.get('/customers/:id', (req: AuthedRequest, res) => {
  const customer = db.prepare(`SELECT * FROM customers WHERE id = ?`).get(req.params.id);
  if (!customer) {
    res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Client introuvable', request_id: req.requestId });
    return;
  }
  const orders = db
    .prepare(`SELECT id, order_number, total_xof, status, payment_status, delivery_city, delivery_commune, created_at FROM orders WHERE customer_id = ? ORDER BY created_at DESC`)
    .all(req.params.id);
  res.json({ success: true, data: { ...customer, orders }, request_id: req.requestId });
});

// --- Rapports & Rentabilité ---
adminRouter.get('/reports/sales', (req: AuthedRequest, res) => {
  const daily = db
    .prepare(
      `SELECT date(created_at) AS day,
              COUNT(*) AS orders_count,
              COALESCE(SUM(CASE WHEN status NOT IN ('cancelled','refused') THEN total_xof ELSE 0 END), 0) AS ordered_xof,
              COALESCE(SUM(CASE WHEN status = 'delivered' THEN total_xof ELSE 0 END), 0) AS delivered_xof,
              COALESCE(SUM(CASE WHEN payment_status = 'paid' THEN total_xof ELSE 0 END), 0) AS collected_xof
       FROM orders
       GROUP BY date(created_at)
       ORDER BY day DESC
       LIMIT 60`
    )
    .all();

  const byZone = db
    .prepare(
      `SELECT delivery_city, delivery_commune, COUNT(*) AS orders_count,
              COALESCE(SUM(CASE WHEN payment_status = 'paid' THEN total_xof ELSE 0 END), 0) AS collected_xof
       FROM orders
       WHERE status NOT IN ('cancelled','refused')
       GROUP BY delivery_city, delivery_commune
       ORDER BY orders_count DESC`
    )
    .all();

  res.json({ success: true, data: { daily, by_zone: byZone }, request_id: req.requestId });
});

adminRouter.get('/reports/products', (req: AuthedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT p.id, p.sku, p.name, p.status, p.sale_price_xof, p.landed_cost_xof,
              COALESCE(i.quantity_on_hand, 0) AS quantity_on_hand,
              COALESCE(i.quantity_reserved, 0) AS quantity_reserved,
              COALESCE(SUM(CASE WHEN o.status NOT IN ('cancelled','refused') THEN oi.quantity ELSE 0 END), 0) AS ordered_units,
              COALESCE(SUM(CASE WHEN o.payment_status = 'paid' THEN oi.quantity ELSE 0 END), 0) AS paid_units,
              COALESCE(SUM(CASE WHEN o.payment_status = 'paid' THEN oi.total_xof ELSE 0 END), 0) AS paid_revenue_xof
       FROM products p
       LEFT JOIN inventory i ON i.product_id = p.id AND i.variant_id IS NULL
       LEFT JOIN order_items oi ON oi.product_id = p.id
       LEFT JOIN orders o ON o.id = oi.order_id
       GROUP BY p.id
       ORDER BY paid_revenue_xof DESC, ordered_units DESC`
    )
    .all();
  res.json({ success: true, data: rows, request_id: req.requestId });
});

adminRouter.get('/reports/profitability', (req: AuthedRequest, res) => {
  const products = db
    .prepare(
      `SELECT p.id, p.sku, p.name, p.status, p.sale_price_xof, p.suggested_sale_price_xof,
              p.purchase_cost_xof, p.landed_cost_xof,
              (p.sale_price_xof - p.landed_cost_xof) AS estimated_unit_margin_xof,
              COALESCE(SUM(CASE WHEN o.payment_status = 'paid' THEN oi.quantity ELSE 0 END), 0) AS paid_units,
              COALESCE(SUM(CASE WHEN o.payment_status = 'paid' THEN oi.total_xof ELSE 0 END), 0) AS paid_revenue_xof,
              COALESCE(SUM(CASE WHEN o.payment_status = 'paid' THEN oi.unit_cost_snapshot_xof * oi.quantity ELSE 0 END), 0) AS paid_cogs_xof
       FROM products p
       LEFT JOIN order_items oi ON oi.product_id = p.id
       LEFT JOIN orders o ON o.id = oi.order_id
       WHERE p.is_active = 1
       GROUP BY p.id
       ORDER BY paid_revenue_xof DESC, p.name ASC`
    )
    .all();

  const stages = db
    .prepare(
      `SELECT
        COALESCE(SUM(CASE WHEN status NOT IN ('cancelled','refused') THEN total_xof ELSE 0 END), 0) AS ordered_xof,
        COALESCE(SUM(CASE WHEN status IN ('confirmed','preparing','ready_for_delivery','out_for_delivery','delivered') THEN total_xof ELSE 0 END), 0) AS confirmed_xof,
        COALESCE(SUM(CASE WHEN status = 'delivered' THEN total_xof ELSE 0 END), 0) AS delivered_xof,
        COALESCE(SUM(CASE WHEN payment_status = 'paid' THEN total_xof ELSE 0 END), 0) AS collected_xof
       FROM orders`
    )
    .get();

  res.json({ success: true, data: { products, revenue_stages: stages }, request_id: req.requestId });
});

// --- Promotions ---
adminRouter.get('/promotions', (req: AuthedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT pr.*, p.name AS product_name, p.sale_price_xof
       FROM promotions pr JOIN products p ON p.id = pr.product_id
       ORDER BY pr.created_at DESC`
    )
    .all();
  res.json({ success: true, data: rows, request_id: req.requestId });
});

adminRouter.post('/promotions', requireRoles(['admin', 'manager']), (req: AuthedRequest, res) => {
  const { name, product_id, discount_type, discount_value, start_date, end_date } = req.body || {};
  if (!name || !product_id || !['fixed_xof', 'percent'].includes(discount_type) || Number(discount_value) <= 0) {
    res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Paramètres de promotion invalides', request_id: req.requestId });
    return;
  }
  const id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO promotions (id, name, product_id, discount_type, discount_value, start_date, end_date, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
  ).run(id, name, product_id, discount_type, Number(discount_value), start_date || new Date().toISOString(), end_date || '2099-12-31T23:59:59Z');
  logAudit(req.user!.id, 'CREATE_PROMOTION', 'promotions', id, null, { name, product_id, discount_type, discount_value }, req.ip || '');
  res.status(201).json({ success: true, data: { id }, request_id: req.requestId });
});

adminRouter.delete('/promotions/:id', requireRoles(['admin', 'manager']), (req: AuthedRequest, res) => {
  db.prepare(`DELETE FROM promotions WHERE id = ?`).run(req.params.id);
  logAudit(req.user!.id, 'DELETE_PROMOTION', 'promotions', req.params.id, null, null, req.ip || '');
  res.json({ success: true, message: 'Promotion supprimée', request_id: req.requestId });
});

// --- Bannières ---
adminRouter.get('/banners', (req: AuthedRequest, res) => {
  res.json({ success: true, data: db.prepare(`SELECT * FROM banners ORDER BY display_order ASC`).all(), request_id: req.requestId });
});

adminRouter.post('/banners', requireRoles(['admin', 'manager']), (req: AuthedRequest, res) => {
  const { title, subtitle, image_url, target_url, display_order } = req.body || {};
  if (!title || !image_url) {
    res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Titre et image requis', request_id: req.requestId });
    return;
  }
  const id = crypto.randomUUID();
  db.prepare(`INSERT INTO banners (id, title, subtitle, image_url, target_url, display_order, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)`).run(
    id,
    title,
    subtitle || '',
    image_url,
    target_url || '/boutique',
    Number(display_order) || 1
  );
  logAudit(req.user!.id, 'CREATE_BANNER', 'banners', id, null, { title }, req.ip || '');
  res.status(201).json({ success: true, data: { id }, request_id: req.requestId });
});

adminRouter.put('/banners/:id', requireRoles(['admin', 'manager']), (req: AuthedRequest, res) => {
  const { title, subtitle, image_url, target_url, display_order, is_active } = req.body || {};
  const existing = db.prepare(`SELECT * FROM banners WHERE id = ?`).get(req.params.id);
  if (!existing) {
    res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Bannière introuvable', request_id: req.requestId });
    return;
  }
  if (!title || !image_url) {
    res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Titre et image requis', request_id: req.requestId });
    return;
  }
  db.prepare(
    `UPDATE banners SET title = ?, subtitle = ?, image_url = ?, target_url = ?, display_order = ?, is_active = ? WHERE id = ?`
  ).run(title, subtitle || '', image_url, target_url || '/boutique', Number(display_order) || 1, is_active === false ? 0 : 1, req.params.id);
  logAudit(req.user!.id, 'UPDATE_BANNER', 'banners', req.params.id, existing, { title }, req.ip || '');
  res.json({ success: true, message: 'Bannière mise à jour', request_id: req.requestId });
});

adminRouter.delete('/banners/:id', requireRoles(['admin', 'manager']), (req: AuthedRequest, res) => {
  db.prepare(`DELETE FROM banners WHERE id = ?`).run(req.params.id);
  logAudit(req.user!.id, 'DELETE_BANNER', 'banners', req.params.id, null, null, req.ip || '');
  res.json({ success: true, message: 'Bannière supprimée', request_id: req.requestId });
});

// --- Zones de livraison ---
adminRouter.get('/delivery-zones', (req: AuthedRequest, res) => {
  res.json({ success: true, data: db.prepare(`SELECT * FROM delivery_zones ORDER BY city ASC, commune ASC`).all(), request_id: req.requestId });
});

adminRouter.post('/delivery-zones', requireRoles(['admin', 'manager', 'delivery_manager']), (req: AuthedRequest, res) => {
  const { city, commune, neighborhood, delivery_fee_xof, estimated_delivery, instructions } = req.body || {};
  if (!city) {
    res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Ville requise', request_id: req.requestId });
    return;
  }
  const id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO delivery_zones (id, city, commune, neighborhood, delivery_fee_xof, estimated_delivery, instructions, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
  ).run(id, city, commune || '', neighborhood || '', Number(delivery_fee_xof) || 0, estimated_delivery || '24h - 48h', instructions || '');
  logAudit(req.user!.id, 'CREATE_DELIVERY_ZONE', 'delivery_zones', id, null, { city, commune, delivery_fee_xof }, req.ip || '');
  res.status(201).json({ success: true, data: { id }, request_id: req.requestId });
});

adminRouter.put('/delivery-zones/:id', requireRoles(['admin', 'manager', 'delivery_manager']), (req: AuthedRequest, res) => {
  const { city, commune, neighborhood, delivery_fee_xof, estimated_delivery, instructions, is_active } = req.body || {};
  db.prepare(
    `UPDATE delivery_zones SET city = ?, commune = ?, neighborhood = ?, delivery_fee_xof = ?, estimated_delivery = ?, instructions = ?, is_active = ? WHERE id = ?`
  ).run(city, commune || '', neighborhood || '', Number(delivery_fee_xof) || 0, estimated_delivery || '', instructions || '', is_active === false ? 0 : 1, req.params.id);
  logAudit(req.user!.id, 'UPDATE_DELIVERY_ZONE', 'delivery_zones', req.params.id, null, { city, commune, delivery_fee_xof }, req.ip || '');
  res.json({ success: true, message: 'Zone mise à jour', request_id: req.requestId });
});

// --- Utilisateurs & Permissions RBAC ---
adminRouter.get('/users', requireRoles(['owner', 'admin']), (req: AuthedRequest, res) => {
  const users = db
    .prepare(
      `SELECT up.id, up.full_name, up.email, up.phone, up.is_active, up.created_at,
              GROUP_CONCAT(ur.role) AS roles_csv
       FROM user_profiles up
       LEFT JOIN user_roles ur ON ur.user_id = up.id
       GROUP BY up.id
       ORDER BY up.created_at ASC`
    )
    .all() as Array<Record<string, unknown>>;

  res.json({
    success: true,
    data: users.map((u) => ({
      ...u,
      roles: u.roles_csv ? String(u.roles_csv).split(',') : [],
    })),
    request_id: req.requestId,
  });
});

adminRouter.post('/users', requireRoles(['owner']), (req: AuthedRequest, res) => {
  const { full_name, email, password, role } = req.body || {};
  if (!full_name || !email || !password || !['admin', 'manager', 'inventory_manager', 'order_manager', 'delivery_manager'].includes(role)) {
    res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Informations utilisateur ou rôle invalides', request_id: req.requestId });
    return;
  }
  const passwordErr = validateStrongPassword(String(password));
  if (passwordErr) {
    res.status(400).json({ success: false, code: 'WEAK_PASSWORD', message: passwordErr, request_id: req.requestId });
    return;
  }
  const id = crypto.randomUUID();
  try {
    runInTransaction(() => {
      db.prepare(
        `INSERT INTO user_profiles (id, auth_user_id, full_name, email, password_hash, is_active)
         VALUES (?, ?, ?, ?, ?, 1)`
      ).run(id, id, full_name, String(email).toLowerCase(), hashPassword(String(password)));
      db.prepare(`INSERT INTO user_roles (id, user_id, role) VALUES (?, ?, ?)`).run(crypto.randomUUID(), id, role);
      logAudit(req.user!.id, 'CREATE_USER', 'user_profiles', id, null, { email, role }, req.ip || '');
    });
    res.status(201).json({ success: true, data: { id }, message: 'Collaborateur ajouté', request_id: req.requestId });
  } catch {
    res.status(400).json({ success: false, code: 'USER_EXISTS', message: 'Cet email est déjà utilisé', request_id: req.requestId });
  }
});

adminRouter.patch('/users/:id/role', requireRoles(['owner']), (req: AuthedRequest, res) => {
  const { role } = req.body || {};
  const allowed = ['owner', 'admin', 'manager', 'inventory_manager', 'order_manager', 'delivery_manager'];
  if (!allowed.includes(role)) {
    res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Rôle invalide', request_id: req.requestId });
    return;
  }
  if (req.params.id === req.user!.id && role !== 'owner') {
    res.status(409).json({
      success: false,
      code: 'SELF_DEMOTION_FORBIDDEN',
      message: 'Vous ne pouvez pas retirer votre propre rôle de propriétaire.',
      request_id: req.requestId,
    });
    return;
  }
  const target = db.prepare(`SELECT id, email FROM user_profiles WHERE id = ?`).get(req.params.id);
  if (!target) {
    res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Utilisateur introuvable', request_id: req.requestId });
    return;
  }
  runInTransaction(() => {
    const prevRoles = db.prepare(`SELECT role FROM user_roles WHERE user_id = ?`).all(req.params.id);
    db.prepare(`DELETE FROM user_roles WHERE user_id = ?`).run(req.params.id);
    db.prepare(`INSERT INTO user_roles (id, user_id, role) VALUES (?, ?, ?)`).run(crypto.randomUUID(), req.params.id, role);
    logAudit(req.user!.id, 'UPDATE_USER_ROLE', 'user_roles', req.params.id, prevRoles, { role }, req.ip || '');
  });
  res.json({ success: true, message: 'Rôle mis à jour', request_id: req.requestId });
});

// --- Paramètres & Audit ---
adminRouter.get('/settings', (req: AuthedRequest, res) => {
  const rows = db.prepare(`SELECT setting_key, setting_value FROM store_settings`).all() as Array<{
    setting_key: string;
    setting_value: string;
  }>;
  const out: Record<string, string> = {};
  for (const r of rows) out[r.setting_key] = r.setting_value;
  res.json({ success: true, data: out, request_id: req.requestId });
});

adminRouter.put('/settings', requireRoles(['owner', 'admin']), (req: AuthedRequest, res) => {
  const entries = Object.entries((req.body || {}) as Record<string, string>);
  runInTransaction(() => {
    const stmt = db.prepare(
      `INSERT INTO store_settings (id, setting_key, setting_value, updated_at)
       VALUES (?, ?, ?, datetime('now'))
       ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = datetime('now')`
    );
    for (const [k, v] of entries) {
      stmt.run(crypto.randomUUID(), k, String(v));
    }
    logAudit(req.user!.id, 'UPDATE_SETTINGS', 'store_settings', 'global', null, req.body, req.ip || '');
  });
  res.json({ success: true, message: 'Paramètres enregistrés', request_id: req.requestId });
});

adminRouter.get('/audit-logs', requireRoles(['owner', 'admin']), (req: AuthedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT a.*, up.full_name AS actor_name
       FROM audit_logs a LEFT JOIN user_profiles up ON up.id = a.actor_user_id
       ORDER BY a.created_at DESC LIMIT 100`
    )
    .all();
  res.json({ success: true, data: rows, request_id: req.requestId });
});

// --- Médias Supabase Storage (parité backend Go, aucun stockage local) ---
const MEDIA_BUCKET_LIMITS: Record<string, number> = {
  'product-images': 5 * 1024 * 1024,
  'category-images': 5 * 1024 * 1024,
  'banner-images': 8 * 1024 * 1024,
};

function sniffImageMime(buf: Buffer): 'image/jpeg' | 'image/png' | 'image/webp' | '' {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return '';
}

function isSafeStoragePath(objectPath: string): boolean {
  if (!objectPath || objectPath.startsWith('/') || objectPath.includes('\\') || objectPath.includes('..') || objectPath.includes('//')) {
    return false;
  }
  return /^[a-zA-Z0-9._/-]+$/.test(objectPath);
}

adminRouter.post(
  '/media',
  requireRoles(['admin', 'manager']),
  express.raw({ type: 'multipart/form-data', limit: '9mb' }),
  async (req: AuthedRequest, res) => {
    const supabaseUrl = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
    const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
    if (!supabaseUrl || !serviceKey) {
      res.status(503).json({
        success: false,
        code: 'STORAGE_UNCONFIGURED',
        message: 'Stockage Supabase non configuré (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY manquants).',
        request_id: req.requestId,
      });
      return;
    }

    const contentType = req.headers['content-type'] || '';
    if (!Buffer.isBuffer(req.body) || !contentType.includes('multipart/form-data')) {
      res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'Formulaire multipart invalide.',
        request_id: req.requestId,
      });
      return;
    }

    let formData: FormData;
    try {
      formData = await new Response(new Uint8Array(req.body), {
        headers: { 'content-type': contentType },
      }).formData();
    } catch {
      res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'Lecture du formulaire multipart impossible.',
        request_id: req.requestId,
      });
      return;
    }

    const bucket = String(formData.get('bucket') || process.env.SUPABASE_STORAGE_BUCKET || 'product-images').trim();
    const prefix = String(formData.get('prefix') || '').trim().replace(/^\/+|\/+$/g, '');
    const file = formData.get('file');
    const maxBytes = MEDIA_BUCKET_LIMITS[bucket];
    if (!maxBytes) {
      res.status(400).json({
        success: false,
        code: 'INVALID_BUCKET',
        message: 'Bucket de stockage invalide.',
        request_id: req.requestId,
      });
      return;
    }
    if (!(file instanceof File)) {
      res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: "Champ fichier 'file' requis.",
        request_id: req.requestId,
      });
      return;
    }

    const buf = Buffer.from(await file.arrayBuffer());
    if (buf.length === 0) {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Fichier vide.', request_id: req.requestId });
      return;
    }
    if (buf.length > maxBytes) {
      res.status(413).json({
        success: false,
        code: 'FILE_TOO_LARGE',
        message: 'Fichier trop volumineux pour ce bucket.',
        request_id: req.requestId,
      });
      return;
    }

    const detectedMime = sniffImageMime(buf);
    if (!detectedMime) {
      res.status(415).json({
        success: false,
        code: 'INVALID_FILE_TYPE',
        message: 'Type de fichier non autorisé (JPEG, PNG ou WebP uniquement).',
        request_id: req.requestId,
      });
      return;
    }

    const ext = detectedMime === 'image/webp' ? 'webp' : detectedMime === 'image/png' ? 'png' : 'jpg';
    const fileName = `${Date.now()}-${crypto.randomUUID()}.${ext}`;
    const objectPath = prefix ? `${prefix}/${fileName}` : fileName;
    if (!isSafeStoragePath(objectPath)) {
      res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'Préfixe de dossier invalide.',
        request_id: req.requestId,
      });
      return;
    }

    try {
      const upstream = await fetch(`${supabaseUrl}/storage/v1/object/${bucket}/${objectPath}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${serviceKey}`,
          apikey: serviceKey,
          'Content-Type': detectedMime,
          'x-upsert': 'false',
        },
        body: new Uint8Array(buf),
      });
      if (!upstream.ok) {
        res.status(502).json({
          success: false,
          code: 'STORAGE_UPSTREAM_ERROR',
          message: "Échec de l'envoi vers Supabase Storage.",
          request_id: req.requestId,
        });
        return;
      }

      const publicUrl = `${supabaseUrl}/storage/v1/object/public/${bucket}/${objectPath}`;
      logAudit(
        req.user!.id,
        'UPLOAD_MEDIA',
        'storage_objects',
        `${bucket}/${objectPath}`,
        null,
        { bucket, path: objectPath, url: publicUrl, content_type: detectedMime, size: buf.length },
        req.ip || ''
      );
      res.status(201).json({
        success: true,
        data: { url: publicUrl, bucket, path: objectPath, content_type: detectedMime, size: buf.length },
        message: 'Image téléversée',
        request_id: req.requestId,
      });
    } catch {
      res.status(502).json({
        success: false,
        code: 'STORAGE_UPSTREAM_ERROR',
        message: "Échec de l'envoi vers Supabase Storage.",
        request_id: req.requestId,
      });
    }
  }
);

adminRouter.delete('/media', requireRoles(['admin', 'manager']), async (req: AuthedRequest, res) => {
  const supabaseUrl = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!supabaseUrl || !serviceKey) {
    res.status(503).json({
      success: false,
      code: 'STORAGE_UNCONFIGURED',
      message: 'Stockage Supabase non configuré (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY manquants).',
      request_id: req.requestId,
    });
    return;
  }

  const bucket = String(req.body?.bucket || req.query.bucket || process.env.SUPABASE_STORAGE_BUCKET || 'product-images').trim();
  const objectPath = String(req.body?.path || req.query.path || '').trim();
  if (!MEDIA_BUCKET_LIMITS[bucket]) {
    res.status(400).json({ success: false, code: 'INVALID_BUCKET', message: 'Bucket de stockage invalide.', request_id: req.requestId });
    return;
  }
  if (!isSafeStoragePath(objectPath)) {
    res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: "Chemin d'objet invalide.", request_id: req.requestId });
    return;
  }

  try {
    const upstream = await fetch(`${supabaseUrl}/storage/v1/object/${bucket}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${serviceKey}`,
        apikey: serviceKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ prefixes: [objectPath] }),
    });
    if (!upstream.ok) {
      res.status(502).json({
        success: false,
        code: 'STORAGE_UPSTREAM_ERROR',
        message: 'Échec de la suppression dans Supabase Storage.',
        request_id: req.requestId,
      });
      return;
    }
    logAudit(req.user!.id, 'DELETE_MEDIA', 'storage_objects', `${bucket}/${objectPath}`, null, { bucket, path: objectPath }, req.ip || '');
    res.json({ success: true, message: 'Image supprimée du stockage', request_id: req.requestId });
  } catch {
    res.status(502).json({
      success: false,
      code: 'STORAGE_UPSTREAM_ERROR',
      message: 'Échec de la suppression dans Supabase Storage.',
      request_id: req.requestId,
    });
  }
});
