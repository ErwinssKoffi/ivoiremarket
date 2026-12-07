# IvoireMarché — Marketplace E-Commerce Côte d'Ivoire (Cash on Delivery)

Plateforme e-commerce complète dédiée au marché ivoirien (prix en Francs CFA `XOF` entiers, paiement exclusivement en espèces à la livraison, back-office complet avec gestion des importations Chine → Abidjan et comptabilité séparée entre livraison et encaissement).

## Démarrage rapide (Preview & Développement local)
```bash
npm install
npm run dev
```
L'application (frontend React + API `/api/v1` + SQLite WAL) démarre sur `http://localhost:3000`.

## Stack & Structure
- `src/` : Frontend React 19 + TypeScript + Tailwind CSS 4 + TanStack Query + Zustand + Recharts.
- `server.ts` & `server/` : Serveur HTTP Express + SQLite (`WAL`, `BEGIN IMMEDIATE`) avec parité complète des invariants métier pour exécution immédiate.
- `backend/` : Serveur de production **Go 1.23+ (Chi, `pgxpool`, `sqlc`, `goose`)**, vérificateur JWT Supabase, routeur modulaire et tests de concurrence.
- `supabase/` : Migrations SQL PostgreSQL, politiques RLS strictes (`app_service` avec `NOBYPASSRLS`), privilèges colonnes, seed des 15 références en `draft` (stock `0`) et suite de tests RLS (`supabase/tests/rls_security.test.sql`).
- `tests/` : Tests d'intégration API, tests sécurité/RBAC/concurrence, tests unitaires, E2E Playwright (`tests/e2e/storefront-admin.spec.mjs`) et charge k6 (`tests/load/k6-checkout.js`).
- `docs/` : Spécification OpenAPI (`openapi.yaml`), architecture, base de données, API, sécurité, audit Supabase, déploiement et guide utilisateur.

## Commandes de vérification & tests
```bash
# Build production & vérification TypeScript
npm run build
npm run lint

# Tests automatisés API, sécurité, RBAC, concurrence et unités
npx tsx --test tests/*.test.ts tests/unit/*.test.ts

# Environnement production Go + PostgreSQL (Docker)
docker compose up --build

# Tests PostgreSQL RLS Supabase
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls_security.test.sql

# Tests Go avec détecteur de concurrence
make -C backend test-race
```
