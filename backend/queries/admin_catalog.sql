-- Requêtes sqlc — Catalogue admin (produits, variantes, catégories)
-- Parité Express server/routes/admin.ts + docs/openapi.yaml.
-- Génération : `sqlc generate` depuis backend/ (voir sqlc.yaml).

-- name: CreateAdminProduct :one
INSERT INTO products (
  category_id, sku, slug, name, short_description, description,
  sale_price_xof, suggested_sale_price_xof, purchase_cost_xof, landed_cost_xof,
  compare_at_price_xof, status, is_featured, is_active, seo_title, seo_description
) VALUES (
  $1, $2, $3, $4, $5, $6,
  $7, $8, $9, $10,
  $11, 'draft', $12, TRUE, $13, $14
)
RETURNING *;

-- name: GetAdminProductByID :one
SELECT
  p.*, c.name AS category_name,
  COALESCE(i.quantity_on_hand, 0) AS quantity_on_hand,
  COALESCE(i.quantity_reserved, 0) AS quantity_reserved,
  GREATEST(COALESCE(i.quantity_on_hand, 0) - COALESCE(i.quantity_reserved, 0), 0) AS available_stock,
  COALESCE(i.low_stock_threshold, 5) AS low_stock_threshold,
  (SELECT image_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.display_order ASC LIMIT 1) AS image_url
FROM products p
JOIN categories c ON c.id = p.category_id
LEFT JOIN inventory i ON i.product_id = p.id AND i.variant_id IS NULL
WHERE p.id = $1;

-- name: UpdateAdminProduct :one
UPDATE products SET
  category_id = $2, sku = $3, slug = $4, name = $5,
  short_description = $6, description = $7,
  sale_price_xof = $8, suggested_sale_price_xof = $9,
  purchase_cost_xof = $10, landed_cost_xof = $11,
  compare_at_price_xof = $12, is_featured = $13,
  seo_title = $14, seo_description = $15, updated_at = NOW()
WHERE id = $1
RETURNING *;

-- name: ArchiveAdminProduct :exec
UPDATE products
SET status = 'archived', is_active = FALSE, updated_at = NOW()
WHERE id = $1;

-- name: DeleteAdminProduct :exec
DELETE FROM products WHERE id = $1;

-- name: CountProductOrderItems :one
SELECT COUNT(*) FROM order_items WHERE product_id = $1;

-- name: InsertProductImage :one
INSERT INTO product_images (product_id, image_url, alt_text, display_order)
VALUES ($1, $2, $3, $4)
RETURNING *;

-- name: DeleteProductImages :exec
DELETE FROM product_images WHERE product_id = $1;

-- name: ListProductImages :many
SELECT * FROM product_images WHERE product_id = $1 ORDER BY display_order ASC;

-- name: ListProductVariants :many
SELECT * FROM product_variants WHERE product_id = $1 ORDER BY created_at ASC;

-- name: CreateProductVariant :one
INSERT INTO product_variants (product_id, sku, name, attributes, sale_price_xof, is_active)
VALUES ($1, $2, $3, $4::jsonb, $5, TRUE)
RETURNING *;

-- name: DeleteProductVariant :execrows
DELETE FROM product_variants WHERE id = $1 AND product_id = $2;

-- name: ListAdminCategories :many
SELECT c.*, COUNT(p.id) AS product_count
FROM categories c
LEFT JOIN products p ON p.category_id = c.id
GROUP BY c.id
ORDER BY c.display_order ASC, c.name ASC;

-- name: CreateCategory :one
INSERT INTO categories (name, slug, description, image_url, display_order, is_active)
VALUES ($1, $2, $3, $4, $5, TRUE)
RETURNING *;

-- name: UpdateCategory :one
UPDATE categories SET
  name = $2, slug = $3, description = $4, image_url = $5,
  display_order = $6, is_active = $7, updated_at = NOW()
WHERE id = $1
RETURNING *;

-- name: CountCategoryProducts :one
SELECT COUNT(*) FROM products WHERE category_id = $1;

-- name: DeleteCategory :exec
DELETE FROM categories WHERE id = $1;
