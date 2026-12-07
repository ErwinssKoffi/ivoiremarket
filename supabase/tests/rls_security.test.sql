-- Suite de tests automatisés Supabase RLS & RBAC (PostgreSQL / pgTAP-compatible DO block)
-- Exécution : psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls_security.test.sql

BEGIN;

-- 1. Vérifier que RLS est activé sur les 25 tables critiques
DO $$
DECLARE
  missing_rls text;
  table_count integer;
BEGIN
  SELECT COUNT(*)
  INTO table_count
  FROM pg_tables
  WHERE schemaname = 'public'
    AND tablename IN (
      'user_profiles', 'user_roles', 'categories', 'products', 'product_images',
      'product_variants', 'inventory', 'customers', 'customer_accounts', 'delivery_zones', 'orders',
      'order_items', 'order_status_history', 'payments', 'stock_reservations',
      'stock_movements', 'suppliers', 'supplier_products', 'purchase_orders',
      'purchase_order_items', 'promotions', 'banners', 'store_settings',
      'idempotency_keys', 'audit_logs'
    );

  IF table_count < 25 THEN
    RAISE EXCEPTION 'Schéma incomplet : % / 25 tables trouvées', table_count;
  END IF;

  SELECT string_agg(tablename, ', ')
  INTO missing_rls
  FROM pg_tables
  WHERE schemaname = 'public'
    AND tablename IN (
      'user_profiles', 'user_roles', 'categories', 'products', 'product_images',
      'product_variants', 'inventory', 'customers', 'customer_accounts', 'delivery_zones', 'orders',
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

-- 2. Vérifier que app_service existe et n'a pas BYPASSRLS ni SUPERUSER
DO $$
DECLARE
  has_bypass boolean;
  is_super boolean;
BEGIN
  SELECT rolbypassrls, rolsuper
  INTO has_bypass, is_super
  FROM pg_roles
  WHERE rolname = 'app_service';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Le rôle app_service est introuvable';
  END IF;

  IF has_bypass IS TRUE OR is_super IS TRUE THEN
    RAISE EXCEPTION 'app_service ne doit pas posséder BYPASSRLS ou SUPERUSER';
  END IF;
END $$;

-- 3. Insérer un enregistrement témoin dans orders/customers/suppliers (annulé au ROLLBACK)
--    afin de prouver que RLS bloque même lorsque des lignes existent réellement.
DO $$
DECLARE
  v_cust_id uuid := gen_random_uuid();
  v_order_id uuid := gen_random_uuid();
BEGIN
  INSERT INTO customers (id, full_name, phone_normalized, city, neighborhood)
  VALUES (v_cust_id, 'Client Audit RLS', '+2250799999999', 'Abidjan', 'Cocody');

  INSERT INTO customer_accounts (
    customer_id, first_name, last_name, email, phone_normalized, password_hash
  ) VALUES (
    v_cust_id, 'Client', 'Audit RLS', 'rls-audit@ivoiremarche.ci', '+2250799999999', 'salt:dummyhash'
  );

  INSERT INTO orders (
    id, order_number, customer_id, customer_name, customer_phone,
    delivery_city, delivery_address, subtotal_xof, total_xof
  ) VALUES (
    v_order_id, 'IVM-RLS-AUDIT-001', v_cust_id, 'Client Audit RLS', '+2250799999999',
    'Abidjan', 'Rue Test Audit', 10000, 11500
  );

  INSERT INTO suppliers (company_name, country, platform)
  VALUES ('Fournisseur Audit RLS', 'Chine', 'Alibaba');

  -- Produit témoin en brouillon (annulé par le ROLLBACK final) pour prouver que 4b masque bien les non-publiés
  INSERT INTO products (
    category_id, sku, slug, name, short_description, sale_price_xof, status, is_active
  )
  SELECT id, 'IVM-RLS-DRAFT-999', 'rls-audit-draft-witness', 'Produit Témoin Brouillon RLS',
         'Ne doit jamais être visible par anon/authenticated.', 10000, 'draft', TRUE
  FROM categories
  LIMIT 1;
END $$;

-- 4. Vérifier l'isolation stricte pour anon ET authenticated
DO $$
DECLARE
  r text;
  tbl text;
  col text;
  cnt integer;
  sensitive_tables text[] := ARRAY[
    'orders', 'order_items', 'order_status_history', 'customers', 'customer_accounts', 'payments',
    'suppliers', 'supplier_products', 'purchase_orders', 'purchase_order_items',
    'stock_movements', 'stock_reservations', 'inventory',
    'user_profiles', 'user_roles', 'audit_logs', 'idempotency_keys'
  ];
  secret_columns text[] := ARRAY[
    'purchase_cost_xof', 'landed_cost_xof', 'suggested_sale_price_xof'
  ];
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    EXECUTE format('SET LOCAL ROLE %I', r);

    -- 4a. Tables sensibles : accès refusé ou 0 ligne retournée
    FOREACH tbl IN ARRAY sensitive_tables LOOP
      BEGIN
        EXECUTE format('SELECT COUNT(*) FROM %I', tbl) INTO cnt;
        IF cnt > 0 THEN
          RAISE EXCEPTION '% a pu lire % (% ligne(s))', r, tbl, cnt;
        END IF;
      EXCEPTION WHEN insufficient_privilege THEN
        NULL;
      END;
    END LOOP;

    -- 4b. Aucun produit brouillon / archivé ne doit être visible
    SELECT COUNT(*) INTO cnt FROM products WHERE status <> 'published';
    IF cnt > 0 THEN
      RAISE EXCEPTION '% a pu lire % produit(s) non publiés', r, cnt;
    END IF;

    -- 4c. Aucune colonne de coût ou prix suggéré ne doit être lisible sur products
    FOREACH col IN ARRAY secret_columns LOOP
      BEGIN
        EXECUTE format('SELECT %I FROM products LIMIT 1', col);
        RAISE EXCEPTION '% a pu sélectionner products.%', r, col;
      EXCEPTION WHEN insufficient_privilege THEN
        NULL;
      END;
    END LOOP;

    -- 4d. Toute mutation directe doit être refusée
    BEGIN
      INSERT INTO delivery_zones (id, city, delivery_fee_xof) VALUES (gen_random_uuid(), 'PirateCity', 0);
      RAISE EXCEPTION '% a pu insérer dans delivery_zones', r;
    EXCEPTION WHEN insufficient_privilege THEN
      NULL;
    END;

    BEGIN
      INSERT INTO categories (id, name, slug) VALUES (gen_random_uuid(), 'PirateCat', 'pirate-cat');
      RAISE EXCEPTION '% a pu insérer dans categories', r;
    EXCEPTION WHEN insufficient_privilege THEN
      NULL;
    END;

    RESET ROLE;
  END LOOP;
END $$;

-- 5. Vérifier que la vue public_catalog_products n'expose aucune colonne de coût
DO $$
DECLARE
  leaked text;
BEGIN
  SELECT string_agg(column_name, ', ')
  INTO leaked
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'public_catalog_products'
    AND column_name IN ('purchase_cost_xof', 'landed_cost_xof', 'suggested_sale_price_xof');

  IF leaked IS NOT NULL THEN
    RAISE EXCEPTION 'Colonnes sensibles exposées dans public_catalog_products : %', leaked;
  END IF;
END $$;

-- 6. Vérifier les 30 produits initiaux (6 par catégorie) et les 3 buckets Storage
DO $$
DECLARE
  total_prods integer;
  total_cats integer;
  total_zones integer;
  bucket_count integer;
BEGIN
  SELECT COUNT(*) INTO total_prods FROM products WHERE sku <> 'IVM-RLS-DRAFT-999';
  IF total_prods < 30 THEN
    RAISE EXCEPTION 'Le catalogue initial doit contenir au moins 30 références (trouvé: %)', total_prods;
  END IF;

  SELECT COUNT(*) INTO total_cats FROM categories;
  IF total_cats < 5 THEN
    RAISE EXCEPTION 'Le catalogue initial doit contenir au moins 5 catégories (trouvé: %)', total_cats;
  END IF;

  SELECT COUNT(*) INTO total_zones FROM delivery_zones;
  IF total_zones < 20 THEN
    RAISE EXCEPTION 'Au moins 20 zones de livraison CI attendues (trouvé: %)', total_zones;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'buckets'
  ) THEN
    SELECT COUNT(*) INTO bucket_count
    FROM storage.buckets
    WHERE id IN ('product-images', 'category-images', 'banner-images');
    IF bucket_count <> 3 THEN
      RAISE EXCEPTION 'Les 3 buckets Supabase Storage requis sont incomplets (trouvé: % / 3)', bucket_count;
    END IF;
  END IF;
END $$;

ROLLBACK;
