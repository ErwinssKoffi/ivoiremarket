-- name: CreateDraftProduct :one
INSERT INTO products (
  category_id, sku, slug, name, short_description, description,
  stock_quantity, suggested_sale_price_xof, status
) VALUES (
  $1, $2, $3, $4, $5, $6, 0, $7, 'draft'
)
RETURNING *;

-- name: InitProductZeroInventory :one
INSERT INTO inventory (product_id, variant_id, quantity_on_hand, quantity_reserved, low_stock_threshold)
VALUES ($1, NULL, 0, 0, $2)
RETURNING *;

-- name: ListAdminProducts :many
SELECT
  p.*, c.name AS category_name,
  COALESCE(i.quantity_on_hand, 0) AS quantity_on_hand,
  COALESCE(i.quantity_reserved, 0) AS quantity_reserved
FROM products p
JOIN categories c ON c.id = p.category_id
LEFT JOIN inventory i ON i.product_id = p.id AND i.variant_id IS NULL
ORDER BY p.created_at DESC;

-- name: LockProductInventoryForUpdate :one
SELECT id, product_id, quantity_on_hand, quantity_reserved
FROM inventory
WHERE product_id = $1 AND variant_id IS NULL
FOR UPDATE;

-- name: CreateOrderCOD :one
INSERT INTO orders (
  order_number, customer_id, customer_name, customer_phone,
  delivery_zone_id, delivery_city, delivery_commune, delivery_neighborhood,
  delivery_address, delivery_landmark, delivery_notes,
  subtotal_xof, discount_xof, delivery_fee_xof, total_xof,
  currency, status, payment_method, payment_status, reservation_status
) VALUES (
  $1, $2, $3, $4,
  $5, $6, $7, $8,
  $9, $10, $11,
  $12, $13, $14, $15,
  'XOF', 'pending_confirmation', 'cash_on_delivery', 'unpaid', 'unreserved'
)
RETURNING *;

-- name: CreateOrderCollectionPending :one
INSERT INTO collections (
  order_id, method, expected_amount_xof, collected_amount_xof, status
) VALUES (
  $1, 'cash_on_delivery', $2, 0, 'pending'
)
RETURNING *;

-- name: MarkCollectionCollected :one
UPDATE collections
SET status = 'collected',
    collected_amount_xof = $2,
    collected_by = $3,
    verified_by_user_id = $4,
    collected_at = NOW(),
    notes = $5,
    updated_at = NOW()
WHERE order_id = $1 AND status = 'pending'
RETURNING *;

-- name: SyncOrderPaymentPaid :exec
UPDATE orders
SET payment_status = 'paid', updated_at = NOW()
WHERE id = $1;

-- name: ListCollectionsByOrder :many
SELECT *
FROM collections
WHERE order_id = $1
ORDER BY created_at DESC;
