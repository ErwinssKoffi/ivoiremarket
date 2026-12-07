-- +goose Up
-- Migration initiale Goose : produits en brouillon par défaut, commandes COD et encaissements (collections) séparés

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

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

CREATE TABLE IF NOT EXISTS inventory (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  quantity_on_hand INTEGER NOT NULL DEFAULT 0 CHECK (quantity_on_hand >= 0),
  quantity_reserved INTEGER NOT NULL DEFAULT 0 CHECK (quantity_reserved >= 0 AND quantity_reserved <= quantity_on_hand),
  low_stock_threshold INTEGER NOT NULL DEFAULT 5 CHECK (low_stock_threshold >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (product_id)
);

CREATE TABLE IF NOT EXISTS orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number TEXT UNIQUE NOT NULL,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  delivery_city TEXT NOT NULL,
  delivery_commune TEXT NOT NULL DEFAULT '',
  delivery_neighborhood TEXT NOT NULL DEFAULT '',
  delivery_address TEXT NOT NULL,
  delivery_landmark TEXT NOT NULL DEFAULT '',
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
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  product_name_snapshot TEXT NOT NULL,
  product_sku_snapshot TEXT NOT NULL,
  unit_price_xof BIGINT NOT NULL CHECK (unit_price_xof >= 0),
  unit_cost_snapshot_xof BIGINT NOT NULL DEFAULT 0 CHECK (unit_cost_snapshot_xof >= 0),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  total_xof BIGINT NOT NULL CHECK (total_xof >= 0)
);

CREATE TABLE IF NOT EXISTS collections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  method TEXT NOT NULL DEFAULT 'cash_on_delivery' CHECK (method = 'cash_on_delivery'),
  expected_amount_xof BIGINT NOT NULL CHECK (expected_amount_xof >= 0),
  collected_amount_xof BIGINT NOT NULL DEFAULT 0 CHECK (collected_amount_xof >= 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'collected', 'cancelled', 'refunded')),
  collected_by TEXT NOT NULL DEFAULT '',
  collected_at TIMESTAMPTZ,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_products_status_active ON products (status, is_active, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_status_payment ON orders (status, payment_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_collections_order_status ON collections (order_id, status, created_at DESC);

-- +goose Down
DROP TABLE IF EXISTS collections;
DROP TABLE IF EXISTS order_items;
DROP TABLE IF EXISTS orders;
DROP TABLE IF EXISTS inventory;
DROP TABLE IF EXISTS products;
DROP TABLE IF EXISTS categories;
