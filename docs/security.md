# Guide de Sécurité & Durcissement — IvoireMarché

Ce guide complète la checklist d'audit Supabase (`docs/security-audit.md`) avec les mesures appliquées dans le code.

## 1. Contrôles côté API & Navigateur
- **Zéro secret côté client** : Seules les clés publiques Supabase (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) peuvent être exposées au navigateur. `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL` et `CUSTOMER_SESSION_SECRET` restent strictement côté serveur.
- **Authentification administrateur** : Le frontend se connecte via Supabase Auth; Go vérifie le JWT et charge le profil et les rôles depuis PostgreSQL. La session Supabase utilise `sessionStorage`, jamais `localStorage`.
- **Recalcul serveur des prix** : Les montants de commande (`subtotal_xof`, `discount_xof`, `delivery_fee_xof`, `total_xof`) sont calculés à 100 % sur le serveur à partir de la base de données.
- **Protection contre l'auto-élévation** : Seul le rôle `owner` peut créer un compte ou modifier les rôles d'un collaborateur, et l'auto-rétrogradation du propriétaire est bloquée (`409 SELF_DEMOTION_FORBIDDEN`).

## 2. Contrôles PostgreSQL & Supabase
- **RLS activé** dans les migrations Supabase avec politique *Deny by Default* pour `anon` et `authenticated` sur les données commerciales, clients, paiements et approvisionnements.
- **Privilèges colonnes sur `products`** (`00003_column_security_and_indexes.sql`) : `purchase_cost_xof`, `landed_cost_xof` et `suggested_sale_price_xof` sont révoqués pour `anon`/`authenticated`.
- **Rôle applicatif non privilégié** : Le backend Go utilise `app_service` (`NOBYPASSRLS`) plutôt que `postgres` ou `superuser`.

## 3. Vérification continue
- Tests Go, y compris les tests ciblés RBAC/concurrence : `npm run test:go` et `npm run test:race`
- Test RLS SQL Supabase : `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls_security.test.sql`
- Tests concurrence Go avec détecteur de race : `make -C backend test-race`
