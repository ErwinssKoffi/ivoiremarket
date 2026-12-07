-- +goose Up
-- Comptes clients dédiés (strictement isolés des rôles administrateurs user_profiles / user_roles)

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

CREATE INDEX IF NOT EXISTS idx_customer_accounts_email ON customer_accounts (email);
CREATE INDEX IF NOT EXISTS idx_customer_accounts_phone ON customer_accounts (phone_normalized);

-- RLS strict (Deny by Default pour anon et authenticated — aucun accès direct PostgREST aux hash de mots de passe)
ALTER TABLE customer_accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON customer_accounts FROM anon, authenticated;

CREATE POLICY "backend_full_access_customer_accounts" ON customer_accounts
  FOR ALL TO app_service USING (TRUE) WITH CHECK (TRUE);

GRANT SELECT, INSERT, UPDATE, DELETE ON customer_accounts TO app_service;

-- +goose Down
DROP POLICY IF EXISTS "backend_full_access_customer_accounts" ON customer_accounts;
DROP TABLE IF EXISTS customer_accounts;
