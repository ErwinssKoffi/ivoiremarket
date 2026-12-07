# Migrations SQL avec Goose

Le dossier `backend/migrations/` contient les migrations versionnées compatibles `goose` (avec directives `-- +goose Up` et `-- +goose Down`) :

- `00001_init_products_orders_collections.sql` : tables `categories`, `products` (statut `draft` par défaut et stock nul), `inventory`, `orders`, `order_items` et `collections` (encaissements comptables séparés des commandes).

Les politiques RLS et privilèges Supabase complets sont également disponibles dans `../../supabase/migrations/`.

## Commandes Goose

```bash
export DATABASE_URL="postgres://..."
make migrate-status
make migrate-up
make migrate-down
make migrate-create name=add_feature
```
