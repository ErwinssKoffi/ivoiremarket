# Documentation Base de Données — IvoireMarché

## 1. Conventions SQL
- **Identifiants** : UUID (`uuid` sous PostgreSQL, `TEXT` sous SQLite).
- **Montants financiers** : Entiers 64 bits (`BIGINT` / `INTEGER`) en **Francs CFA (`XOF`)**. Aucun type flottant pour les prix ou totaux.
- **Horodatage** : UTC (`TIMESTAMPTZ` sous PostgreSQL, ISO-8601 sous SQLite).
- **Contraintes d'intégrité** : `CHECK (quantity_reserved >= 0 AND quantity_reserved <= quantity_on_hand)`, `CHECK (currency = 'XOF')`, `CHECK (payment_method = 'cash_on_delivery')`.

## 2. Tables principales
| Domaine | Tables | Rôle |
| --- | --- | --- |
| Sécurité & RBAC | `user_profiles`, `user_roles`, `audit_logs` | Comptes back-office, rôles granulaires, traçabilité des actions |
| Catalogue | `categories`, `products`, `product_images`, `product_variants`, `promotions` | Arborescence, fiches produits, variantes, coûts et prix validés |
| Stocks | `inventory`, `stock_reservations`, `stock_movements` | Stock physique, réservations liées aux commandes, journal immuable |
| Commandes COD | `customers`, `delivery_zones`, `orders`, `order_items`, `order_status_history`, `payments`, `idempotency_keys` | Clients sans compte, tarifs par commune, commandes, paiements encaissés séparément |
| Import Chine | `suppliers`, `supplier_products`, `purchase_orders`, `purchase_order_items` | Sourcing Alibaba/1688/AliExpress et calcul du coût rendu Abidjan |
| CMS Boutique | `banners`, `store_settings` | Bannières d'accueil et coordonnées commerciales |

## 3. Migrations & Seed
- `supabase/migrations/00001_initial_schema.sql` : Création des 24 tables, types `ENUM` et index de base.
- `supabase/migrations/00002_rls_and_roles.sql` : Activation RLS sur toutes les tables, création du rôle `app_service` (`NOBYPASSRLS`), politiques *Deny by Default*, vue publique `public_catalog_products` et buckets Storage.
- `supabase/migrations/00003_column_security_and_indexes.sql` : Révocation des privilèges `SELECT` sur les colonnes de coûts (`purchase_cost_xof`, `landed_cost_xof`) pour `anon`/`authenticated` et ajout d'index composites.
- `supabase/seed/001_initial_catalog.sql` : 5 catégories, 15 références en `draft` (stock `0`), 20 zones de livraison Côte d'Ivoire, bannière et paramètres initiaux.

## 4. Tests RLS PostgreSQL
Exécuter la vérification automatisée avant toute mise en production :
```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls_security.test.sql
```
