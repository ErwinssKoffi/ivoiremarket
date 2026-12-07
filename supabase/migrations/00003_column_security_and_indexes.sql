-- +goose Up
-- Durcissement des privilèges colonnes sur products (masquer les coûts et marges pour PostgREST anon/authenticated)
REVOKE ALL ON products FROM anon, authenticated;
GRANT SELECT (
  id, category_id, sku, slug, name, short_description, description,
  sale_price_xof, compare_at_price_xof, status, is_featured, is_active,
  seo_title, seo_description, created_at, updated_at
) ON products TO anon, authenticated;

GRANT SELECT ON public_catalog_products TO anon, authenticated;
GRANT SELECT ON categories, product_images, banners, delivery_zones TO anon, authenticated;

-- Permissions complètes pour le rôle applicatif Go (app_service, sans BYPASSRLS)
GRANT USAGE ON SCHEMA public TO app_service;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_service;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_service;

-- Index composites complémentaires pour les requêtes dashboard et suivi commande
CREATE INDEX IF NOT EXISTS idx_orders_status_payment ON orders (status, payment_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_customer_created ON orders (customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_stock_movements_product_created ON stock_movements (product_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs (created_at DESC);

-- +goose Down
DROP INDEX IF EXISTS idx_audit_logs_created;
DROP INDEX IF EXISTS idx_stock_movements_product_created;
DROP INDEX IF EXISTS idx_orders_customer_created;
DROP INDEX IF EXISTS idx_orders_status_payment;
