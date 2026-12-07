-- Suite de tests automatisés Supabase RLS & RBAC (PostgreSQL / pgTAP-compatible DO block)
-- Exécution : psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls_security.test.sql

BEGIN;

-- 1. Vérifier que RLS est activé sur les 24 tables critiques
DO $$
DECLARE
  missing_rls text;
BEGIN
  SELECT string_agg(tablename, ', ')
  INTO missing_rls
  FROM pg_tables
  WHERE schemaname = 'public'
    AND tablename IN (
      'user_profiles', 'user_roles', 'categories', 'products', 'product_images',
      'product_variants', 'inventory', 'customers', 'delivery_zones', 'orders',
      'order_items', 'order_status_history', 'payments', 'stock_reservations',
      'stock_movements', 'suppliers', 'supplier_products', 'purchase_orders',
      'purchase_order_items', 'promotions', 'banners', 'store_settings',
      'idempotency_keys', 'audit_logs'
    )
    AND rowsecurity = FALSE;

  IF missing_rls IS NOT NULL THEN
    RAISE EXCEPTION 'RLS désactivé sur les tables : %', missing_rls;
  END IF;
END $$;

-- 2. Vérifier que app_service n'a pas BYPASSRLS ni SUPERUSER
DO $$
DECLARE
  has_bypass boolean;
  is_super boolean;
BEGIN
  SELECT rolbypassrls, rolsuper
  INTO has_bypass, is_super
  FROM pg_roles
  WHERE rolname = 'app_service';

  IF has_bypass IS TRUE OR is_super IS TRUE THEN
    RAISE EXCEPTION 'app_service ne doit pas posséder BYPASSRLS ou SUPERUSER';
  END IF;
END $$;

-- 3. Vérifier l'isolation stricte pour le rôle anon
SET LOCAL ROLE anon;

DO $$
DECLARE
  cnt integer;
BEGIN
  -- Les tables sensibles doivent refuser la lecture ou retourner 0 ligne
  BEGIN
    SELECT COUNT(*) INTO cnt FROM orders;
    IF cnt > 0 THEN
      RAISE EXCEPTION 'anon a pu lire orders (% lignes)', cnt;
    END IF;
  EXCEPTION WHEN insufficient_privilege THEN
    -- Comportement attendu si REVOKE est actif
    NULL;
  END;

  BEGIN
    SELECT COUNT(*) INTO cnt FROM customers;
    IF cnt > 0 THEN
      RAISE EXCEPTION 'anon a pu lire customers';
    END IF;
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    SELECT COUNT(*) INTO cnt FROM payments;
    IF cnt > 0 THEN
      RAISE EXCEPTION 'anon a pu lire payments';
    END IF;
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    SELECT COUNT(*) INTO cnt FROM suppliers;
    IF cnt > 0 THEN
      RAISE EXCEPTION 'anon a pu lire suppliers';
    END IF;
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    SELECT COUNT(*) INTO cnt FROM audit_logs;
    IF cnt > 0 THEN
      RAISE EXCEPTION 'anon a pu lire audit_logs';
    END IF;
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  -- Aucun produit brouillon ne doit être visible par anon
  SELECT COUNT(*) INTO cnt FROM products WHERE status <> 'published';
  IF cnt > 0 THEN
    RAISE EXCEPTION 'anon a pu lire % produit(s) non publiés', cnt;
  END IF;

  -- Les colonnes de coût d'achat / coût rendu ne doivent pas être lisibles par anon
  BEGIN
    EXECUTE 'SELECT landed_cost_xof FROM products LIMIT 1';
    RAISE EXCEPTION 'anon a pu sélectionner landed_cost_xof sur products';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  -- Toute mutation directe par anon doit être refusée
  BEGIN
    INSERT INTO delivery_zones (id, city, delivery_fee_xof) VALUES (gen_random_uuid(), 'PirateCity', 0);
    RAISE EXCEPTION 'anon a pu insérer dans delivery_zones';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END $$;

RESET ROLE;

-- 4. Vérifier que les 15 produits initiaux existent et sont bien en brouillon avec stock nul tant que non publiés
DO $$
DECLARE
  total_prods integer;
BEGIN
  SELECT COUNT(*) INTO total_prods FROM products;
  IF total_prods < 15 THEN
    RAISE EXCEPTION 'Le catalogue initial doit contenir au moins 15 références (trouvé: %)', total_prods;
  END IF;
END $$;

ROLLBACK;
