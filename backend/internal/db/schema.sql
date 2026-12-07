-- IvoireMarché — Schéma PostgreSQL canonique (XOF / FCFA en entiers)
-- Exigences métier :
-- 1. Produits créés en état 'draft' par défaut avec stock nul (stock_quantity = 0 / inventory = 0).
-- 2. Commandes (orders, paiement à la livraison uniquement) strictement séparées des encaissements (collections).

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Profils & Rôles Administrateurs
CREATE TABLE IF NOT EXISTS user_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id UUID UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  phone TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN (
    'owner', 'admin', 'manager', 'inventory_manager', 'order_manager', 'delivery_manager'
  )),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, role)
);

-- 2. Catégories
CREATE TABLE IF NOT EXISTS categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_id UUID REFERENCES categories(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL DEFAULT '',
  display_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Produits (brouillon par défaut, stock initial nul, montants XOF entiers)
CREATE TABLE IF NOT EXISTS products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id UUID NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  sku TEXT UNIQUE NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  short_description TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  stock_quantity INTEGER NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
  sale_price_xof BIGINT NOT NULL DEFAULT 0 CHECK (sale_price_xof >= 0),
  suggested_sale_price_xof BIGINT NOT NULL DEFAULT 0 CHECK (suggested_sale_price_xof >= 0),
  purchase_cost_xof BIGINT NOT NULL DEFAULT 0 CHECK (purchase_cost_xof >= 0),
  landed_cost_xof BIGINT NOT NULL DEFAULT 0 CHECK (landed_cost_xof >= 0),
  compare_at_price_xof BIGINT CHECK (compare_at_price_xof IS NULL OR compare_at_price_xof >= 0),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  seo_title TEXT NOT NULL DEFAULT '',
  seo_description TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS product_images (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  image_url TEXT NOT NULL,
  alt_text TEXT NOT NULL DEFAULT '',
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS product_variants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  sku TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  attributes JSONB NOT NULL DEFAULT '{}'::jsonb,
  sale_price_xof BIGINT CHECK (sale_price_xof IS NULL OR sale_price_xof >= 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Stocks & Réservations anti-survente
CREATE TABLE IF NOT EXISTS inventory (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  variant_id UUID REFERENCES product_variants(id) ON DELETE CASCADE,
  quantity_on_hand INTEGER NOT NULL DEFAULT 0 CHECK (quantity_on_hand >= 0),
  quantity_reserved INTEGER NOT NULL DEFAULT 0 CHECK (quantity_reserved >= 0 AND quantity_reserved <= quantity_on_hand),
  low_stock_threshold INTEGER NOT NULL DEFAULT 5 CHECK (low_stock_threshold >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (product_id, variant_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_inventory_product_default
  ON inventory (product_id) WHERE variant_id IS NULL;

-- 5. Clients & Zones de livraison Côte d'Ivoire
CREATE TABLE IF NOT EXISTS customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL,
  phone_normalized TEXT UNIQUE NOT NULL,
  city TEXT NOT NULL,
  neighborhood TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS customer_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID UNIQUE NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  phone_normalized TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  default_zone_id UUID REFERENCES delivery_zones(id) ON DELETE SET NULL,
  default_address TEXT NOT NULL DEFAULT '',
  default_landmark TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS delivery_zones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  city TEXT NOT NULL,
  commune TEXT NOT NULL DEFAULT '',
  neighborhood TEXT NOT NULL DEFAULT '',
  delivery_fee_xof BIGINT NOT NULL DEFAULT 0 CHECK (delivery_fee_xof >= 0),
  estimated_delivery TEXT NOT NULL DEFAULT '24h - 48h',
  instructions TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Commandes (Paiement à la livraison uniquement en V1)
CREATE TABLE IF NOT EXISTS orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number TEXT UNIQUE NOT NULL,
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  delivery_zone_id UUID REFERENCES delivery_zones(id) ON DELETE SET NULL,
  delivery_city TEXT NOT NULL,
  delivery_commune TEXT NOT NULL DEFAULT '',
  delivery_neighborhood TEXT NOT NULL DEFAULT '',
  delivery_address TEXT NOT NULL,
  delivery_landmark TEXT NOT NULL DEFAULT '',
  delivery_notes TEXT NOT NULL DEFAULT '',
  subtotal_xof BIGINT NOT NULL CHECK (subtotal_xof >= 0),
  discount_xof BIGINT NOT NULL DEFAULT 0 CHECK (discount_xof >= 0),
  delivery_fee_xof BIGINT NOT NULL DEFAULT 0 CHECK (delivery_fee_xof >= 0),
  total_xof BIGINT NOT NULL CHECK (total_xof >= 0),
  currency TEXT NOT NULL DEFAULT 'XOF' CHECK (currency = 'XOF'),
  status TEXT NOT NULL DEFAULT 'pending_confirmation' CHECK (status IN (
    'pending_confirmation', 'confirmed', 'preparing', 'ready_for_delivery',
    'out_for_delivery', 'delivered', 'cancelled', 'refused', 'returned'
  )),
  payment_method TEXT NOT NULL DEFAULT 'cash_on_delivery' CHECK (payment_method = 'cash_on_delivery'),
  payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'paid', 'refunded')),
  reservation_status TEXT NOT NULL DEFAULT 'unreserved' CHECK (reservation_status IN ('unreserved', 'reserved', 'released', 'consumed')),
  courier_name TEXT NOT NULL DEFAULT '',
  courier_phone TEXT NOT NULL DEFAULT '',
  dispatched_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  variant_id UUID REFERENCES product_variants(id) ON DELETE SET NULL,
  product_name_snapshot TEXT NOT NULL,
  product_sku_snapshot TEXT NOT NULL,
  unit_price_xof BIGINT NOT NULL CHECK (unit_price_xof >= 0),
  unit_cost_snapshot_xof BIGINT NOT NULL DEFAULT 0 CHECK (unit_cost_snapshot_xof >= 0),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  total_xof BIGINT NOT NULL CHECK (total_xof >= 0)
);

CREATE TABLE IF NOT EXISTS order_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  previous_status TEXT,
  new_status TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  actor_user_id UUID REFERENCES user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Encaissements / Collections (Séparation comptable stricte avec le statut livré)
CREATE TABLE IF NOT EXISTS collections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  method TEXT NOT NULL DEFAULT 'cash_on_delivery' CHECK (method = 'cash_on_delivery'),
  expected_amount_xof BIGINT NOT NULL CHECK (expected_amount_xof >= 0),
  collected_amount_xof BIGINT NOT NULL DEFAULT 0 CHECK (collected_amount_xof >= 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'collected', 'cancelled', 'refunded')),
  collected_by TEXT NOT NULL DEFAULT '',
  verified_by_user_id UUID REFERENCES user_profiles(id) ON DELETE SET NULL,
  collected_at TIMESTAMPTZ,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Compatibilité avec l'alias historique `payments` si référencé
CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  method TEXT NOT NULL DEFAULT 'cash_on_delivery' CHECK (method = 'cash_on_delivery'),
  amount_xof BIGINT NOT NULL CHECK (amount_xof >= 0),
  status TEXT NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid', 'paid', 'refunded')),
  collected_by TEXT NOT NULL DEFAULT '',
  collected_at TIMESTAMPTZ,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Réservations & Mouvements de stock
CREATE TABLE IF NOT EXISTS stock_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  variant_id UUID REFERENCES product_variants(id) ON DELETE SET NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'released', 'consumed')),
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS stock_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  variant_id UUID REFERENCES product_variants(id) ON DELETE SET NULL,
  movement_type TEXT NOT NULL CHECK (movement_type IN (
    'purchase_receipt', 'sale_out', 'reservation', 'release', 'adjustment_in', 'adjustment_out', 'return_in'
  )),
  quantity INTEGER NOT NULL,
  reference_type TEXT NOT NULL DEFAULT '',
  reference_id TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL,
  actor_user_id UUID REFERENCES user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Fournisseurs & Approvisionnements Chine (parité Supabase 00001 §9)
CREATE TABLE IF NOT EXISTS suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_name TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT 'Chine',
  platform TEXT NOT NULL DEFAULT 'Alibaba' CHECK (platform IN ('Alibaba', 'AliExpress', '1688', 'Autre')),
  website_url TEXT NOT NULL DEFAULT '',
  contact_name TEXT NOT NULL DEFAULT '',
  contact TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS supplier_products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id UUID NOT NULL REFERENCES suppliers(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  supplier_reference TEXT NOT NULL DEFAULT '',
  purchase_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
  purchase_currency TEXT NOT NULL DEFAULT 'CNY',
  minimum_order_quantity INTEGER NOT NULL DEFAULT 1,
  unit_weight_kg NUMERIC(10, 3) NOT NULL DEFAULT 0.5,
  product_url TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS purchase_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id UUID NOT NULL REFERENCES suppliers(id) ON DELETE RESTRICT,
  reference TEXT UNIQUE NOT NULL,
  status TEXT NOT NULL DEFAULT 'ordered' CHECK (status IN ('draft', 'ordered', 'in_transit', 'received', 'cancelled')),
  allocation_method TEXT NOT NULL DEFAULT 'value' CHECK (allocation_method IN ('value', 'quantity', 'weight')),
  purchase_amount BIGINT NOT NULL DEFAULT 0 CHECK (purchase_amount >= 0),
  transport_cost_xof BIGINT NOT NULL DEFAULT 0 CHECK (transport_cost_xof >= 0),
  insurance_cost_xof BIGINT NOT NULL DEFAULT 0 CHECK (insurance_cost_xof >= 0),
  customs_cost_xof BIGINT NOT NULL DEFAULT 0 CHECK (customs_cost_xof >= 0),
  forwarder_cost_xof BIGINT NOT NULL DEFAULT 0 CHECK (forwarder_cost_xof >= 0),
  other_costs_xof BIGINT NOT NULL DEFAULT 0 CHECK (other_costs_xof >= 0),
  total_cost_xof BIGINT NOT NULL DEFAULT 0 CHECK (total_cost_xof >= 0),
  expected_arrival DATE,
  received_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS purchase_order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_order_id UUID NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  supplier_reference TEXT NOT NULL DEFAULT '',
  quantity_ordered INTEGER NOT NULL CHECK (quantity_ordered > 0),
  quantity_received INTEGER NOT NULL DEFAULT 0 CHECK (quantity_received >= 0),
  purchase_unit_price BIGINT NOT NULL CHECK (purchase_unit_price >= 0),
  unit_weight_kg NUMERIC(10, 3) NOT NULL DEFAULT 0.5,
  landed_unit_cost_xof BIGINT NOT NULL DEFAULT 0 CHECK (landed_unit_cost_xof >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Promotions, Bannières, Paramètres, Idempotence & Audit (parité Supabase 00001 §10)
CREATE TABLE IF NOT EXISTS promotions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  discount_type TEXT NOT NULL CHECK (discount_type IN ('fixed_xof', 'percent')),
  discount_value BIGINT NOT NULL CHECK (discount_value > 0),
  start_date TIMESTAMPTZ NOT NULL,
  end_date TIMESTAMPTZ NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS banners (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL,
  target_url TEXT NOT NULL DEFAULT '/boutique',
  display_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS store_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  setting_key TEXT UNIQUE NOT NULL,
  setting_value TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key TEXT UNIQUE NOT NULL,
  request_hash TEXT NOT NULL,
  response_reference TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES user_profiles(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  old_values JSONB,
  new_values JSONB,
  ip_address TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. Indexation ciblée
CREATE INDEX IF NOT EXISTS idx_products_published_active
  ON products (category_id, created_at DESC)
  WHERE status = 'published' AND is_active = TRUE;

CREATE INDEX IF NOT EXISTS idx_products_slug ON products (slug);
CREATE INDEX IF NOT EXISTS idx_products_sku ON products (sku);
CREATE INDEX IF NOT EXISTS idx_categories_slug ON categories (slug);
CREATE INDEX IF NOT EXISTS idx_orders_status_created ON orders (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_payment_status ON orders (payment_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_number_phone ON orders (order_number, customer_phone);
CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers (phone_normalized);
CREATE INDEX IF NOT EXISTS idx_stock_movements_product_date ON stock_movements (product_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_stock_reservations_order_active ON stock_reservations (order_id) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS idx_purchase_orders_supplier ON purchase_orders (supplier_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs (entity_type, entity_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_collections_order_status ON collections (order_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_collections_collected_at ON collections (collected_at DESC);
