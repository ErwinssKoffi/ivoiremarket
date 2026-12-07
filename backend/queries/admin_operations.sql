-- Requêtes sqlc — Opérations admin (fournisseurs, approvisionnements, clients,
-- rapports, zones, promotions, bannières, utilisateurs)
-- Parité Express server/routes/admin.ts + docs/openapi.yaml.
-- Génération : `sqlc generate` depuis backend/ (voir sqlc.yaml).

-- name: UpdateSupplier :one
UPDATE suppliers SET
  company_name = $2, country = $3, platform = $4, website_url = $5,
  contact_name = $6, contact = $7, notes = $8
WHERE id = $1
RETURNING *;

-- name: ListPurchaseOrders :many
SELECT po.*, s.company_name AS supplier_name, s.platform AS supplier_platform
FROM purchase_orders po
JOIN suppliers s ON s.id = po.supplier_id
ORDER BY po.created_at DESC;

-- name: ListPurchaseOrderItems :many
SELECT poi.*, p.name AS product_name, p.sku AS product_sku
FROM purchase_order_items poi
JOIN products p ON p.id = poi.product_id
WHERE poi.purchase_order_id = $1;

-- name: ListAdminCustomers :many
SELECT c.*,
       COUNT(o.id) AS orders_count,
       COALESCE(SUM(CASE WHEN o.payment_status = 'paid' THEN o.total_xof ELSE 0 END), 0) AS total_paid_xof
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.id
GROUP BY c.id
ORDER BY c.updated_at DESC;

-- name: GetAdminCustomerByID :one
SELECT * FROM customers WHERE id = $1;

-- name: ListCustomerOrders :many
SELECT id, order_number, total_xof, status, payment_status, delivery_city, delivery_commune, created_at
FROM orders
WHERE customer_id = $1
ORDER BY created_at DESC;

-- name: SalesReportDaily :many
SELECT
  created_at::date AS day,
  COUNT(*) AS orders_count,
  COALESCE(SUM(CASE WHEN status NOT IN ('cancelled', 'refused') THEN total_xof ELSE 0 END), 0) AS ordered_xof,
  COALESCE(SUM(CASE WHEN status = 'delivered' THEN total_xof ELSE 0 END), 0) AS delivered_xof,
  COALESCE(SUM(CASE WHEN payment_status = 'paid' THEN total_xof ELSE 0 END), 0) AS collected_xof
FROM orders
GROUP BY created_at::date
ORDER BY day DESC
LIMIT 60;

-- name: SalesReportByZone :many
SELECT
  delivery_city, delivery_commune,
  COUNT(*) AS orders_count,
  COALESCE(SUM(CASE WHEN payment_status = 'paid' THEN total_xof ELSE 0 END), 0) AS collected_xof
FROM orders
WHERE status NOT IN ('cancelled', 'refused')
GROUP BY delivery_city, delivery_commune
ORDER BY orders_count DESC;

-- name: ProductsReport :many
SELECT
  p.id, p.sku, p.name, p.status, p.sale_price_xof, p.landed_cost_xof,
  COALESCE(i.quantity_on_hand, 0) AS quantity_on_hand,
  COALESCE(i.quantity_reserved, 0) AS quantity_reserved,
  COALESCE(SUM(CASE WHEN o.status NOT IN ('cancelled', 'refused') THEN oi.quantity ELSE 0 END), 0) AS ordered_units,
  COALESCE(SUM(CASE WHEN o.payment_status = 'paid' THEN oi.quantity ELSE 0 END), 0) AS paid_units,
  COALESCE(SUM(CASE WHEN o.payment_status = 'paid' THEN oi.total_xof ELSE 0 END), 0) AS paid_revenue_xof
FROM products p
LEFT JOIN inventory i ON i.product_id = p.id AND i.variant_id IS NULL
LEFT JOIN order_items oi ON oi.product_id = p.id
LEFT JOIN orders o ON o.id = oi.order_id
GROUP BY p.id, i.quantity_on_hand, i.quantity_reserved
ORDER BY paid_revenue_xof DESC, ordered_units DESC;

-- name: ListAdminDeliveryZones :many
SELECT * FROM delivery_zones ORDER BY city ASC, commune ASC;

-- name: CreateDeliveryZone :one
INSERT INTO delivery_zones (city, commune, neighborhood, delivery_fee_xof, estimated_delivery, instructions, is_active)
VALUES ($1, $2, $3, $4, $5, $6, TRUE)
RETURNING *;

-- name: UpdateDeliveryZone :one
UPDATE delivery_zones SET
  city = $2, commune = $3, neighborhood = $4, delivery_fee_xof = $5,
  estimated_delivery = $6, instructions = $7, is_active = $8
WHERE id = $1
RETURNING *;

-- name: ListAdminPromotions :many
SELECT pr.*, p.name AS product_name, p.sale_price_xof AS product_sale_price_xof
FROM promotions pr
JOIN products p ON p.id = pr.product_id
ORDER BY pr.created_at DESC;

-- name: CreatePromotion :one
INSERT INTO promotions (name, product_id, discount_type, discount_value, start_date, end_date, is_active)
VALUES ($1, $2, $3, $4, $5, $6, TRUE)
RETURNING *;

-- name: DeletePromotion :exec
DELETE FROM promotions WHERE id = $1;

-- name: ListAdminBanners :many
SELECT * FROM banners ORDER BY display_order ASC;

-- name: CreateBanner :one
INSERT INTO banners (title, subtitle, image_url, target_url, display_order, is_active)
VALUES ($1, $2, $3, $4, $5, TRUE)
RETURNING *;

-- name: UpdateBanner :one
UPDATE banners SET
  title = $2, subtitle = $3, image_url = $4, target_url = $5,
  display_order = $6, is_active = $7
WHERE id = $1
RETURNING *;

-- name: DeleteBanner :exec
DELETE FROM banners WHERE id = $1;

-- name: CreateUserProfile :one
INSERT INTO user_profiles (auth_user_id, full_name, email, is_active)
VALUES ($1, $2, $3, TRUE)
RETURNING *;

-- name: InsertUserRole :exec
INSERT INTO user_roles (user_id, role) VALUES ($1, $2);

-- name: InsertAuditLog :one
INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, old_values, new_values, ip_address)
VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7)
RETURNING *;
