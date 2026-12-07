-- name: ListPublishedProducts :many
SELECT
  p.id, p.category_id, p.sku, p.slug, p.name, p.short_description,
  p.sale_price_xof, p.compare_at_price_xof, p.is_featured, p.created_at,
  GREATEST(COALESCE(i.quantity_on_hand, 0) - COALESCE(i.quantity_reserved, 0), 0) AS available_stock
FROM products p
LEFT JOIN inventory i ON i.product_id = p.id AND i.variant_id IS NULL
WHERE p.status = 'published' AND p.is_active = TRUE
ORDER BY p.is_featured DESC, p.created_at DESC
LIMIT $1 OFFSET $2;

-- name: GetPublishedProductBySlug :one
SELECT
  p.id, p.category_id, p.sku, p.slug, p.name, p.short_description, p.description,
  p.sale_price_xof, p.compare_at_price_xof, p.is_featured, p.seo_title, p.seo_description,
  GREATEST(COALESCE(i.quantity_on_hand, 0) - COALESCE(i.quantity_reserved, 0), 0) AS available_stock
FROM products p
LEFT JOIN inventory i ON i.product_id = p.id AND i.variant_id IS NULL
WHERE p.slug = $1 AND p.status = 'published' AND p.is_active = TRUE;

-- name: TrackOrderByNumberAndPhone :one
SELECT
  id, order_number, delivery_city, delivery_commune, subtotal_xof, delivery_fee_xof, total_xof,
  status, payment_method, payment_status, created_at, updated_at
FROM orders
WHERE order_number = $1 AND customer_phone = $2;
