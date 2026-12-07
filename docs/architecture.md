# Architecture Technique — IvoireMarché

## 1. Vue d'ensemble
IvoireMarché est structuré selon une architecture **monolithe modulaire** pensée pour la fiabilité opérationnelle en Côte d'Ivoire (paiement à la livraison uniquement, devise FCFA / `XOF` entière, aucune survente possible).

- **Frontend (`src/`)** : SPA React 19 + TypeScript + Tailwind CSS 4 + TanStack Query + Zustand.
- **API Production (`backend/`)** : Serveur HTTP Go 1.23+ avec routeur Chi, pool PostgreSQL `pgx/v5` (`pgxpool`), requêtes typées `sqlc` et migrations `goose`.
- **Serveur Preview / Local (`server.ts`, `server/`)** : Serveur Express TypeScript embarqué sur le port `3000` avec base SQLite (`node:sqlite` en mode `WAL` + transactions `BEGIN IMMEDIATE`) reproduisant exactement le modèle relationnel, les règles d'idempotence, le RBAC et les transitions de commandes pour une exécution immédiate sans dépendance externe.
- **Base & Stockage (`supabase/`)** : PostgreSQL Supabase avec politiques RLS strictes (`app_service` sans `BYPASSRLS`), Supabase Auth (JWT/JWKS) et Supabase Storage (`product-images`, `category-images`, `banner-images`).

## 2. Invariants Métier Implémentés
1. **Catalogue progressif à 0 stock initial** : Les 15 références issues de l'étude sont présentes dès l'initialisation en statut `draft` avec `quantity_on_hand = 0`, `sale_price_xof = 0` et `suggested_sale_price_xof` renseigné. Seuls les produits explicitement publiés (`status = 'published'`) avec prix validé apparaissent sur la boutique publique.
2. **Séparation stricte Livraison / Encaissement** :
   - Le cycle logistique (`pending_confirmation → confirmed → preparing → ready_for_delivery → out_for_delivery → delivered`) est indépendant du cycle comptable.
   - Le passage à `delivered` consomme la réservation de stock et décrémente `quantity_on_hand`, **mais laisse `payment_status = 'unpaid'`**.
   - Seul l'endpoint dédié `/admin/orders/:id/collect-payment` passe `payment_status` à `paid` après remise effective des espèces.
3. **Intégrité transactionnelle & Anti-survente** :
   - Lors de `POST /orders`, les prix unitaires, remises actives et frais de zone sont recalculés à 100 % côté serveur (tout prix envoyé par le client est ignoré). L'en-tête `Idempotency-Key` + empreinte SHA-256 du corps empêche toute double création.
   - Lors de `POST /admin/orders/:id/confirm`, la disponibilité est vérifiée sous verrou exclusif (`SELECT ... FOR UPDATE` en PostgreSQL / `BEGIN IMMEDIATE` en SQLite) avant d'incrémenter `quantity_reserved`.
4. **Coût rendu Abidjan (Import Chine → Côte d'Ivoire)** :
   - À la réception d'un approvisionnement (`POST /admin/purchases/:id/receive`), les frais communs (`transport + assurance + douane + transitaire + autres`) sont répartis en **FCFA entiers** selon la méthode choisie (`value`, `quantity` ou `weight`), le reliquat d'arrondi étant affecté à la dernière ligne pour garantir une somme exacte au franc près.

## 3. Sécurité & Isolation
- Aucune donnée sensible (coût d'achat, coût rendu, marge, numéro de téléphone client d'autres commandes, logs d'audit) n'est exposée sur les routes publiques.
- Les jetons d'administration ne sont jamais stockés dans `localStorage` ou `sessionStorage` (mémoire React uniquement via Zustand).
- Tous les rôles back-office (`owner`, `admin`, `manager`, `inventory_manager`, `order_manager`, `delivery_manager`) sont contrôlés côté serveur.
