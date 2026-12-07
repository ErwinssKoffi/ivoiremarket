import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { db, normalizePhone, runInTransaction } from '../db.ts';
import { type AuthedRequest, rateLimit, requireCustomerAuth } from '../auth.ts';
import { customerAuthRouter } from './customerAuth.ts';

export const publicRouter = Router();

publicRouter.use('/auth', customerAuthRouter);

function getActivePromoPrice(productId: string, basePrice: number, compareAt: number | null) {
  const promo = db
    .prepare(
      `SELECT name, discount_type, discount_value FROM promotions
       WHERE product_id = ? AND is_active = 1 AND datetime(start_date) <= datetime('now') AND datetime(end_date) >= datetime('now')
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(productId) as { name: string; discount_type: 'fixed_xof' | 'percent'; discount_value: number } | undefined;

  if (!promo || basePrice <= 0) {
    return {
      sale_price_xof: basePrice,
      compare_at_price_xof: compareAt,
      promo_label: null as string | null,
    };
  }

  let discounted = basePrice;
  if (promo.discount_type === 'fixed_xof') {
    discounted = Math.max(0, basePrice - promo.discount_value);
  } else {
    discounted = Math.max(0, Math.round((basePrice * (100 - promo.discount_value)) / 100));
  }

  return {
    sale_price_xof: discounted,
    compare_at_price_xof: basePrice,
    promo_label: promo.name,
  };
}

publicRouter.get('/categories', (req: AuthedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT c.id, c.name, c.slug, c.description, c.image_url, c.display_order,
              COUNT(p.id) AS product_count
       FROM categories c
       LEFT JOIN products p ON p.category_id = c.id AND p.status = 'published' AND p.is_active = 1
       WHERE c.is_active = 1
       GROUP BY c.id
       ORDER BY c.display_order ASC, c.name ASC`
    )
    .all();
  res.json({ success: true, data: rows, request_id: req.requestId });
});

publicRouter.get('/categories/:slug', (req: AuthedRequest, res) => {
  const category = db
    .prepare(
      `SELECT id, name, slug, description, image_url, display_order FROM categories WHERE slug = ? AND is_active = 1`
    )
    .get(req.params.slug);
  if (!category) {
    res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Catégorie introuvable', request_id: req.requestId });
    return;
  }
  res.json({ success: true, data: category, request_id: req.requestId });
});

publicRouter.get('/banners', (req: AuthedRequest, res) => {
  const rows = db
    .prepare(`SELECT id, title, subtitle, image_url, target_url, display_order FROM banners WHERE is_active = 1 ORDER BY display_order ASC`)
    .all();
  res.json({ success: true, data: rows, request_id: req.requestId });
});

publicRouter.get('/store/settings', (req: AuthedRequest, res) => {
  const rows = db.prepare(`SELECT setting_key, setting_value FROM store_settings`).all() as Array<{
    setting_key: string;
    setting_value: string;
  }>;
  const settings: Record<string, string> = {};
  for (const r of rows) settings[r.setting_key] = r.setting_value;
  res.json({ success: true, data: settings, request_id: req.requestId });
});

publicRouter.get('/delivery/zones', (req: AuthedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT id, city, commune, neighborhood, delivery_fee_xof, estimated_delivery, instructions
       FROM delivery_zones WHERE is_active = 1 ORDER BY city ASC, commune ASC`
    )
    .all();
  res.json({ success: true, data: rows, request_id: req.requestId });
});

publicRouter.get('/products', (req: AuthedRequest, res) => {
  const categorySlug = typeof req.query.category === 'string' ? req.query.category.trim() : '';
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const sort = typeof req.query.sort === 'string' ? req.query.sort : 'newest';
  const inStockOnly = req.query.in_stock === 'true';
  const featuredOnly = req.query.featured === 'true';
  const promoOnly = req.query.promo === 'true';
  const minPrice = Number(req.query.min_price) || 0;
  const maxPrice = Number(req.query.max_price) || 0;
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(48, Math.max(1, Number(req.query.limit) || 24));
  const offset = (page - 1) * limit;

  const where: string[] = ["p.status = 'published'", 'p.is_active = 1', 'p.sale_price_xof > 0'];
  const params: Array<string | number> = [];

  if (categorySlug) {
    where.push('c.slug = ?');
    params.push(categorySlug);
  }
  if (q) {
    where.push('(p.name LIKE ? OR p.short_description LIKE ? OR p.sku LIKE ? OR c.name LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  if (inStockOnly) {
    where.push('(COALESCE(i.quantity_on_hand, 0) - COALESCE(i.quantity_reserved, 0)) > 0');
  }
  if (featuredOnly) {
    where.push('p.is_featured = 1');
  }
  if (promoOnly) {
    where.push(
      `((p.compare_at_price_xof IS NOT NULL AND p.compare_at_price_xof > p.sale_price_xof) OR EXISTS (
        SELECT 1 FROM promotions pr
        WHERE pr.product_id = p.id AND pr.is_active = 1
          AND datetime(pr.start_date) <= datetime('now') AND datetime(pr.end_date) >= datetime('now')
      ))`
    );
  }
  if (minPrice > 0) {
    where.push('p.sale_price_xof >= ?');
    params.push(minPrice);
  }
  if (maxPrice > 0) {
    where.push('p.sale_price_xof <= ?');
    params.push(maxPrice);
  }

  let orderBy = 'p.is_featured DESC, p.created_at DESC';
  if (sort === 'price_asc') orderBy = 'p.sale_price_xof ASC';
  else if (sort === 'price_desc') orderBy = 'p.sale_price_xof DESC';
  else if (sort === 'popular') orderBy = 'sold_qty DESC, p.created_at DESC';

  const whereSQL = where.join(' AND ');
  const totalRow = db
    .prepare(
      `SELECT COUNT(*) AS total
       FROM products p
       JOIN categories c ON c.id = p.category_id
       LEFT JOIN inventory i ON i.product_id = p.id AND i.variant_id IS NULL
       WHERE ${whereSQL}`
    )
    .get(...params) as { total: number };

  const rows = db
    .prepare(
      `SELECT p.id, p.category_id, c.name AS category_name, c.slug AS category_slug,
              p.sku, p.slug, p.name, p.short_description, p.sale_price_xof,
              p.compare_at_price_xof, p.is_featured, p.created_at,
              MAX(0, COALESCE(i.quantity_on_hand, 0) - COALESCE(i.quantity_reserved, 0)) AS available_stock,
              (SELECT image_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.display_order ASC LIMIT 1) AS image_url,
              COALESCE((SELECT SUM(oi.quantity) FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE oi.product_id = p.id AND o.status NOT IN ('cancelled','refused')), 0) AS sold_qty
       FROM products p
       JOIN categories c ON c.id = p.category_id
       LEFT JOIN inventory i ON i.product_id = p.id AND i.variant_id IS NULL
       WHERE ${whereSQL}
       ORDER BY ${orderBy}
       LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset) as Array<Record<string, unknown>>;

  const enriched = rows.map((r) => {
    const pricing = getActivePromoPrice(String(r.id), Number(r.sale_price_xof), r.compare_at_price_xof as number | null);
    return {
      ...r,
      ...pricing,
    };
  });

  res.json({
    success: true,
    data: {
      items: enriched,
      pagination: {
        page,
        limit,
        total: totalRow.total,
        total_pages: Math.max(1, Math.ceil(totalRow.total / limit)),
      },
    },
    request_id: req.requestId,
  });
});

publicRouter.get('/products/:slug', (req: AuthedRequest, res) => {
  const row = db
    .prepare(
      `SELECT p.id, p.category_id, c.name AS category_name, c.slug AS category_slug,
              p.sku, p.slug, p.name, p.short_description, p.description,
              p.sale_price_xof, p.compare_at_price_xof, p.is_featured,
              p.seo_title, p.seo_description,
              MAX(0, COALESCE(i.quantity_on_hand, 0) - COALESCE(i.quantity_reserved, 0)) AS available_stock
       FROM products p
       JOIN categories c ON c.id = p.category_id
       LEFT JOIN inventory i ON i.product_id = p.id AND i.variant_id IS NULL
       WHERE p.slug = ? AND p.status = 'published' AND p.is_active = 1 AND p.sale_price_xof > 0`
    )
    .get(req.params.slug) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Produit introuvable ou non publié', request_id: req.requestId });
    return;
  }

  const images = db
    .prepare('SELECT id, image_url, alt_text, display_order FROM product_images WHERE product_id = ? ORDER BY display_order ASC')
    .all(String(row.id));

  const variants = db
    .prepare('SELECT id, sku, name, attributes, sale_price_xof FROM product_variants WHERE product_id = ? AND is_active = 1')
    .all(String(row.id));

  const similar = db
    .prepare(
      `SELECT p.id, p.slug, p.name, p.sale_price_xof, p.compare_at_price_xof,
              MAX(0, COALESCE(i.quantity_on_hand, 0) - COALESCE(i.quantity_reserved, 0)) AS available_stock,
              (SELECT image_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.display_order ASC LIMIT 1) AS image_url
       FROM products p
       LEFT JOIN inventory i ON i.product_id = p.id AND i.variant_id IS NULL
       WHERE p.category_id = ? AND p.id != ? AND p.status = 'published' AND p.is_active = 1 AND p.sale_price_xof > 0
       LIMIT 4`
    )
    .all(String(row.category_id), String(row.id)) as Array<Record<string, unknown>>;

  const pricing = getActivePromoPrice(String(row.id), Number(row.sale_price_xof), row.compare_at_price_xof as number | null);

  res.json({
    success: true,
    data: {
      ...row,
      ...pricing,
      images,
      variants,
      similar: similar.map((s) => ({
        ...s,
        ...getActivePromoPrice(String(s.id), Number(s.sale_price_xof), s.compare_at_price_xof as number | null),
      })),
    },
    request_id: req.requestId,
  });
});

publicRouter.get('/search', (req: AuthedRequest, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (!q) {
    res.json({ success: true, data: [], request_id: req.requestId });
    return;
  }
  const like = `%${q}%`;
  const rows = db
    .prepare(
      `SELECT p.id, p.slug, p.sku, p.name, p.short_description, p.sale_price_xof, p.compare_at_price_xof,
              c.name AS category_name, c.slug AS category_slug,
              MAX(0, COALESCE(i.quantity_on_hand, 0) - COALESCE(i.quantity_reserved, 0)) AS available_stock,
              (SELECT image_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.display_order ASC LIMIT 1) AS image_url
       FROM products p
       JOIN categories c ON c.id = p.category_id
       LEFT JOIN inventory i ON i.product_id = p.id AND i.variant_id IS NULL
       WHERE p.status = 'published' AND p.is_active = 1 AND p.sale_price_xof > 0
         AND (p.name LIKE ? OR p.short_description LIKE ? OR p.sku LIKE ? OR c.name LIKE ?)
       ORDER BY p.is_featured DESC, p.name ASC
       LIMIT 24`
    )
    .all(like, like, like, like) as Array<Record<string, unknown>>;

  res.json({
    success: true,
    data: rows.map((r) => ({
      ...r,
      ...getActivePromoPrice(String(r.id), Number(r.sale_price_xof), r.compare_at_price_xof as number | null),
    })),
    request_id: req.requestId,
  });
});

const createOrderSchema = z.object({
  first_name: z.string().trim().min(2, 'Prénom requis'),
  last_name: z.string().trim().min(2, 'Nom requis'),
  customer_phone: z.string().trim().min(8, 'Numéro de téléphone valide requis'),
  delivery_zone_id: z.string().min(1, 'Zone de livraison requise'),
  delivery_address: z.string().trim().min(4, 'Adresse de livraison requise'),
  delivery_landmark: z.string().trim().min(2, 'Point de repère requis'),
  delivery_notes: z.string().trim().optional().default(''),
  items: z
    .array(
      z.object({
        product_id: z.string().min(1),
        variant_id: z.string().nullable().optional(),
        quantity: z.number().int().min(1).max(50),
      })
    )
    .min(1, 'Votre panier est vide'),
});

publicRouter.post('/orders', requireCustomerAuth, rateLimit('create_order', 20, 60_000), (req: AuthedRequest, res) => {
  const authedCustomer = req.customer!;
  const parsed = createOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      code: 'VALIDATION_ERROR',
      message: parsed.error.issues[0]?.message || 'Données de commande invalides',
      request_id: req.requestId,
    });
    return;
  }

  const input = parsed.data;
  const phoneNormalized = normalizePhone(input.customer_phone);
  const fullName = `${input.first_name} ${input.last_name}`.trim();
  const idempotencyKey = (req.headers['idempotency-key'] as string | undefined)?.trim() || '';
  const reqHash = crypto.createHash('sha256').update(`${authedCustomer.id}:${JSON.stringify(input)}`).digest('hex');

  try {
    const created = runInTransaction(() => {
      if (idempotencyKey) {
        const existingKey = db
          .prepare(`SELECT request_hash, response_reference FROM idempotency_keys WHERE key = ? AND datetime(expires_at) > datetime('now')`)
          .get(idempotencyKey) as { request_hash: string; response_reference: string } | undefined;

        if (existingKey) {
          if (existingKey.request_hash !== reqHash) {
            throw Object.assign(new Error("Conflit de clé d'idempotence"), { status: 409, code: 'IDEMPOTENCY_CONFLICT' });
          }
          const existingOrder = db
            .prepare(`SELECT id, order_number, subtotal_xof, delivery_fee_xof, total_xof, status, payment_method, payment_status FROM orders WHERE order_number = ? AND customer_id = ?`)
            .get(existingKey.response_reference, authedCustomer.customer_id);
          if (existingOrder) {
            return { order: existingOrder, reused: true };
          }
        }
      }

      const zone = db
        .prepare(`SELECT id, city, commune, neighborhood, delivery_fee_xof FROM delivery_zones WHERE id = ? AND is_active = 1`)
        .get(input.delivery_zone_id) as
        | { id: string; city: string; commune: string; neighborhood: string; delivery_fee_xof: number }
        | undefined;
      if (!zone) {
        throw Object.assign(new Error('Zone de livraison invalide ou inactive'), { status: 400, code: 'INVALID_ZONE' });
      }

      // Rattachement strict de la commande au compte client authentifié
      const customerId = authedCustomer.customer_id;
      db.prepare(`UPDATE customers SET city = ?, neighborhood = ?, updated_at = datetime('now') WHERE id = ?`).run(
        zone.city,
        zone.neighborhood,
        customerId
      );
      db.prepare(
        `UPDATE customer_accounts
         SET default_zone_id = COALESCE(default_zone_id, ?),
             default_address = CASE WHEN default_address = '' THEN ? ELSE default_address END,
             default_landmark = CASE WHEN default_landmark = '' THEN ? ELSE default_landmark END,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(zone.id, input.delivery_address, input.delivery_landmark, authedCustomer.id);

      let subtotal = 0;
      const lineItems: Array<{
        productId: string;
        variantId: string | null;
        name: string;
        sku: string;
        unitPrice: number;
        unitCost: number;
        qty: number;
        lineTotal: number;
      }> = [];

      for (const item of input.items) {
        const prod = db
          .prepare(
            `SELECT p.id, p.name, p.sku, p.sale_price_xof, p.compare_at_price_xof, p.landed_cost_xof,
                    COALESCE(i.quantity_on_hand, 0) AS on_hand,
                    COALESCE(i.quantity_reserved, 0) AS reserved
             FROM products p
             LEFT JOIN inventory i ON i.product_id = p.id AND i.variant_id IS NULL
             WHERE p.id = ? AND p.status = 'published' AND p.is_active = 1 AND p.sale_price_xof > 0`
          )
          .get(item.product_id) as
          | {
              id: string;
              name: string;
              sku: string;
              sale_price_xof: number;
              compare_at_price_xof: number | null;
              landed_cost_xof: number;
              on_hand: number;
              reserved: number;
            }
          | undefined;

        if (!prod) {
          throw Object.assign(new Error('Un produit sélectionné est indisponible'), { status: 400, code: 'PRODUCT_UNAVAILABLE' });
        }
        const available = prod.on_hand - prod.reserved;
        if (available < item.quantity) {
          throw Object.assign(new Error(`Stock disponible insuffisant pour ${prod.name} (${available} restant)`), {
            status: 409,
            code: 'INSUFFICIENT_STOCK',
          });
        }

        let basePrice = prod.sale_price_xof;
        let sku = prod.sku;
        let name = prod.name;
        if (item.variant_id) {
          const variant = db
            .prepare(`SELECT id, name, sku, sale_price_xof FROM product_variants WHERE id = ? AND product_id = ? AND is_active = 1`)
            .get(item.variant_id, prod.id) as
            | { id: string; name: string; sku: string; sale_price_xof: number | null }
            | undefined;
          if (!variant) {
            throw Object.assign(new Error('Variante produit invalide'), { status: 400, code: 'INVALID_VARIANT' });
          }
          if (variant.sale_price_xof && variant.sale_price_xof > 0) basePrice = variant.sale_price_xof;
          sku = variant.sku;
          name = `${prod.name} — ${variant.name}`;
        }

        const pricing = getActivePromoPrice(prod.id, basePrice, prod.compare_at_price_xof);
        const lineTotal = pricing.sale_price_xof * item.quantity;
        subtotal += lineTotal;

        lineItems.push({
          productId: prod.id,
          variantId: item.variant_id || null,
          name,
          sku,
          unitPrice: pricing.sale_price_xof,
          unitCost: prod.landed_cost_xof,
          qty: item.quantity,
          lineTotal,
        });
      }

      const deliveryFee = zone.delivery_fee_xof;
      const total = subtotal + deliveryFee;
      const orderId = crypto.randomUUID();
      const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      const orderNumber = `IVM-${dateStr}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

      db.prepare(
        `INSERT INTO orders (
          id, order_number, customer_id, customer_name, customer_phone,
          delivery_zone_id, delivery_city, delivery_commune, delivery_neighborhood,
          delivery_address, delivery_landmark, delivery_notes,
          subtotal_xof, discount_xof, delivery_fee_xof, total_xof,
          currency, status, payment_method, payment_status, reservation_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 'XOF', 'pending_confirmation', 'cash_on_delivery', 'unpaid', 'unreserved')`
      ).run(
        orderId,
        orderNumber,
        customerId,
        fullName,
        phoneNormalized,
        zone.id,
        zone.city,
        zone.commune,
        zone.neighborhood,
        input.delivery_address,
        input.delivery_landmark,
        input.delivery_notes || '',
        subtotal,
        deliveryFee,
        total
      );

      const insertItem = db.prepare(
        `INSERT INTO order_items (id, order_id, product_id, variant_id, product_name_snapshot, product_sku_snapshot, unit_price_xof, unit_cost_snapshot_xof, quantity, total_xof)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const l of lineItems) {
        insertItem.run(crypto.randomUUID(), orderId, l.productId, l.variantId, l.name, l.sku, l.unitPrice, l.unitCost, l.qty, l.lineTotal);
      }

      db.prepare(`INSERT INTO payments (id, order_id, method, amount_xof, status) VALUES (?, ?, 'cash_on_delivery', ?, 'unpaid')`).run(
        crypto.randomUUID(),
        orderId,
        total
      );

      db.prepare(
        `INSERT INTO order_status_history (id, order_id, previous_status, new_status, reason) VALUES (?, ?, NULL, 'pending_confirmation', 'Commande créée par le client (paiement à la livraison)')`
      ).run(crypto.randomUUID(), orderId);

      if (idempotencyKey) {
        db.prepare(
          `INSERT INTO idempotency_keys (id, key, request_hash, response_reference, expires_at) VALUES (?, ?, ?, ?, datetime('now', '+24 hours'))`
        ).run(crypto.randomUUID(), idempotencyKey, reqHash, orderNumber);
      }

      const createdOrder = db
        .prepare(
          `SELECT id, order_number, customer_name, customer_phone, delivery_city, delivery_commune, delivery_neighborhood,
                  delivery_address, delivery_landmark, subtotal_xof, delivery_fee_xof, total_xof,
                  status, payment_method, payment_status, created_at
           FROM orders WHERE id = ?`
        )
        .get(orderId);

      return { order: createdOrder, items: lineItems, reused: false };
    });

    res.status(created.reused ? 200 : 201).json({
      success: true,
      data: created.order,
      message: 'Commande enregistrée avec paiement à la livraison',
      request_id: req.requestId,
    });
  } catch (err: unknown) {
    const e = err as { status?: number; code?: string; message?: string };
    res.status(e.status || 500).json({
      success: false,
      code: e.code || 'ORDER_ERROR',
      message: e.message || 'Impossible de créer la commande',
      request_id: req.requestId,
    });
  }
});

// Suivi de commande anti-énumération (vérifie numéro + téléphone normalisé + rate limit)
publicRouter.get('/orders/track', rateLimit('track_order', 12, 60_000), (req: AuthedRequest, res) => {
  const orderNumber = typeof req.query.order_number === 'string' ? req.query.order_number.trim().toUpperCase() : '';
  const phone = typeof req.query.phone === 'string' ? normalizePhone(req.query.phone.trim()) : '';

  if (!orderNumber || !phone) {
    res.status(400).json({
      success: false,
      code: 'MISSING_PARAMS',
      message: 'Veuillez renseigner le numéro de commande et le numéro de téléphone.',
      request_id: req.requestId,
    });
    return;
  }

  const order = db
    .prepare(
      `SELECT id, order_number, delivery_city, delivery_commune, subtotal_xof, delivery_fee_xof, total_xof,
              status, payment_method, payment_status, created_at, updated_at
       FROM orders
       WHERE order_number = ? AND customer_phone = ?`
    )
    .get(orderNumber, phone) as { id: string } | undefined;

  if (!order) {
    res.status(404).json({
      success: false,
      code: 'ORDER_NOT_FOUND',
      message: 'Aucune commande ne correspond à ces informations.',
      request_id: req.requestId,
    });
    return;
  }

  const items = db
    .prepare(`SELECT product_name_snapshot, product_sku_snapshot, unit_price_xof, quantity, total_xof FROM order_items WHERE order_id = ?`)
    .all(order.id);

  const history = db
    .prepare(`SELECT new_status, reason, created_at FROM order_status_history WHERE order_id = ? ORDER BY created_at ASC`)
    .all(order.id);

  res.json({
    success: true,
    data: {
      ...order,
      items,
      history,
    },
    request_id: req.requestId,
  });
});
