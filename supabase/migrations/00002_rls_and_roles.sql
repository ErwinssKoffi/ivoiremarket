-- +goose Up
-- Politiques RLS strictes, rôles SQL minimaux (sans BYPASSRLS) et Storage Buckets

-- Rôle applicatif Go (à utiliser avec des permissions explicites)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_service') THEN
    CREATE ROLE app_service NOLOGIN NOBYPASSRLS;
  END IF;
END $$;

-- Activer RLS sur toutes les tables exposées par Supabase PostgREST
ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE delivery_zones ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE supplier_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE promotions ENABLE ROW LEVEL SECURITY;
ALTER TABLE banners ENABLE ROW LEVEL SECURITY;
ALTER TABLE store_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE idempotency_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- Lecture publique uniquement sur les données non sensibles publiées (via API Go ou lecture directe restreinte)
CREATE POLICY "public_read_active_categories" ON categories
  FOR SELECT TO anon, authenticated USING (is_active = TRUE);

CREATE POLICY "public_read_published_products" ON products
  FOR SELECT TO anon, authenticated USING (status = 'published' AND is_active = TRUE);

CREATE POLICY "public_read_published_product_images" ON product_images
  FOR SELECT TO anon, authenticated USING (
    EXISTS (SELECT 1 FROM products p WHERE p.id = product_images.product_id AND p.status = 'published' AND p.is_active = TRUE)
  );

CREATE POLICY "public_read_active_banners" ON banners
  FOR SELECT TO anon, authenticated USING (is_active = TRUE);

CREATE POLICY "public_read_active_delivery_zones" ON delivery_zones
  FOR SELECT TO anon, authenticated USING (is_active = TRUE);

-- Bloquer toute écriture directe depuis le navigateur (anon/authenticated) sur les tables commerciales.
-- Toutes les mutations passent exclusivement par le backend Go authentifié.
-- Les tables sensibles (orders, customers, payments, suppliers, purchase_orders, stock_movements,
-- user_profiles, user_roles, audit_logs, idempotency_keys) n'ont AUCUNE policy anon/authenticated,
-- donc accès 100% refusé par défaut (Deny by Default).

-- Politiques pour le rôle backend Go (app_service)
CREATE POLICY "backend_full_access_categories" ON categories FOR ALL TO app_service USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY "backend_full_access_products" ON products FOR ALL TO app_service USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY "backend_full_access_product_images" ON product_images FOR ALL TO app_service USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY "backend_full_access_product_variants" ON product_variants FOR ALL TO app_service USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY "backend_full_access_inventory" ON inventory FOR ALL TO app_service USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY "backend_full_access_customers" ON customers FOR ALL TO app_service USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY "backend_full_access_delivery_zones" ON delivery_zones FOR ALL TO app_service USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY "backend_full_access_orders" ON orders FOR ALL TO app_service USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY "backend_full_access_order_items" ON order_items FOR ALL TO app_service USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY "backend_full_access_order_history" ON order_status_history FOR ALL TO app_service USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY "backend_full_access_payments" ON payments FOR ALL TO app_service USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY "backend_full_access_reservations" ON stock_reservations FOR ALL TO app_service USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY "backend_full_access_movements" ON stock_movements FOR ALL TO app_service USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY "backend_full_access_suppliers" ON suppliers FOR ALL TO app_service USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY "backend_full_access_supplier_products" ON supplier_products FOR ALL TO app_service USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY "backend_full_access_purchase_orders" ON purchase_orders FOR ALL TO app_service USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY "backend_full_access_purchase_items" ON purchase_order_items FOR ALL TO app_service USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY "backend_full_access_promotions" ON promotions FOR ALL TO app_service USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY "backend_full_access_banners" ON banners FOR ALL TO app_service USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY "backend_full_access_settings" ON store_settings FOR ALL TO app_service USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY "backend_full_access_idempotency" ON idempotency_keys FOR ALL TO app_service USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY "backend_full_access_audit" ON audit_logs FOR ALL TO app_service USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY "backend_full_access_profiles" ON user_profiles FOR ALL TO app_service USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY "backend_full_access_roles" ON user_roles FOR ALL TO app_service USING (TRUE) WITH CHECK (TRUE);

-- Vue sécurisée publique sans coûts ni marges
CREATE OR REPLACE VIEW public_catalog_products AS
SELECT
  p.id,
  p.category_id,
  p.sku,
  p.slug,
  p.name,
  p.short_description,
  p.description,
  p.sale_price_xof,
  p.compare_at_price_xof,
  p.is_featured,
  p.seo_title,
  p.seo_description,
  GREATEST(COALESCE(i.quantity_on_hand, 0) - COALESCE(i.quantity_reserved, 0), 0) AS available_stock,
  p.created_at
FROM products p
LEFT JOIN inventory i ON i.product_id = p.id AND i.variant_id IS NULL
WHERE p.status = 'published' AND p.is_active = TRUE;

-- Buckets Supabase Storage (idempotent)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('product-images', 'product-images', TRUE, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('category-images', 'category-images', TRUE, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('banner-images', 'banner-images', TRUE, 8388608, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

-- +goose Down
DROP VIEW IF EXISTS public_catalog_products;
