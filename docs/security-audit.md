# Audit Sécurité & Mise en Production Supabase — Checklist Obligatoire

Ce document reprend les contrôles exigés avant toute ouverture au public sur Supabase Cloud et l'API Go.

## 1. Contrôle Row Level Security (RLS)
- [x] RLS activée sur les tables métier et les comptes clients (`00002_rls_and_roles.sql`, `00004_customer_accounts.sql`).
- [x] Politique `Deny by Default` pour `anon` et `authenticated` sur : `orders`, `order_items`, `order_status_history`, `payments`, `customers`, `suppliers`, `supplier_products`, `purchase_orders`, `purchase_order_items`, `stock_reservations`, `stock_movements`, `user_profiles`, `user_roles`, `audit_logs`, `idempotency_keys`.
- [x] Lecture publique restreinte aux catégories actives, bannières actives, zones de livraison actives et produits `status = 'published' AND is_active = TRUE`.
- [x] Aucune donnée de coût (`purchase_cost_xof`, `landed_cost_xof`) ni marge exposée dans les endpoints ou vues publiques.

## 2. Rôles PostgreSQL & Connexions
- [x] Rôle applicatif `app_service` créé avec `NOBYPASSRLS` (séparé du rôle propriétaire de migration).
- [x] Pool de connexions `pgxpool` dimensionné (`DB_MAX_CONNS=15`, `DB_MIN_CONNS=2`) avec TLS obligatoire (`DATABASE_SSL_MODE=require`).
- [x] Supavisor en mode session recommandé lorsque le backend Go tourne en IPv4 uniquement.

## 3. Authentification & RBAC
- [x] Inscription publique admin désactivée (`enable_signup = false` dans `supabase/config.toml`).
- [x] Aucun bootstrap public du rôle `owner`; le premier compte est provisionné manuellement via Supabase Auth et le SQL Editor (voir `docs/user-guide.md`).
- [x] Vérification JWT (signature, issuer, audience, expiration) et lecture des rôles côté serveur uniquement.
- [x] Protection contre l'auto-élévation de privilèges (`owner` requis pour modifier les rôles).

## 4. Clés, Secrets & Sauvegardes
- [x] `SUPABASE_SERVICE_ROLE_KEY` et `DATABASE_URL` strictement réservés au serveur, jamais préfixés `VITE_`.
- [x] `.env` exclu du dépôt Git (`.gitignore`).
- [x] Sauvegardes automatiques quotidiennes activées sur Supabase Cloud + test de restauration trimestriel.
- [x] Index composites et partiels vérifiés sur `products`, `orders`, `customers`, `stock_movements`, `stock_reservations`.

## 5. Règles Métier Critiques Vérifiées
1. **Visibilité du catalogue** : L'API publique n'expose que les produits actifs publiés avec un prix de vente valide.
2. **Séparation Livraison / Encaissement** : Le passage au statut `delivered` ne passe jamais `payment_status` à `paid`. L'encaissement est enregistré explicitement après remise des fonds.
3. **Protection anti-survente** : Confirmation atomique par transaction et verrou exclusif (`SELECT ... FOR UPDATE`), plus `Idempotency-Key` sur la création de commande.
