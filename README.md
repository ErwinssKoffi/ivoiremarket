# IvoireMarché — Marketplace E-Commerce Côte d'Ivoire (Cash on Delivery)

Plateforme e-commerce complète dédiée au marché ivoirien (prix en Francs CFA `XOF` entiers, paiement exclusivement en espèces à la livraison, back-office complet avec gestion des importations Chine → Abidjan et comptabilité séparée entre livraison et encaissement).

## Démarrage local (API Go + PostgreSQL + frontend)
Prérequis : Go 1.27+, Node.js 22+ et Docker Compose.

```bash
cp .env.example .env
npm install
npm run db:up
npm run dev
```
Le frontend Vite est disponible sur `http://localhost:3000`; l'API Go sur `http://localhost:8080`.
Vite relaie `/api/v1`, `/health` et `/ready` vers l'API Go. `npm run dev` démarre les deux processus.
Les variables Supabase sont requises pour la connexion administrateur; le JWT client est validé par Go.

## Assistant Telegram

L'assistant est géré par l'API Go et reçoit les mises à jour via webhook (aucun service Bun/Node côté bot). Configurez `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `TELEGRAM_WEBHOOK_SECRET` (32 à 256 caractères alphanumériques, `_` ou `-`), `TELEGRAM_SUPPORT_CHAT_ID`, `TELEGRAM_SUPPORT_USER_IDS` et `GEMINI_API_KEY`. Le groupe de support doit être privé et le bot doit en être membre. Les identifiants Telegram autorisés dans `TELEGRAM_SUPPORT_USER_IDS` peuvent répondre avec `/reply <telegram_user_id> <message>` et fermer une conversation avec `/resolve <telegram_user_id>`.

Déployez d'abord l'API sur une URL HTTPS publique et renseignez `TELEGRAM_WEBHOOK_URL` dans `.env` avec une adresse de la forme `https://api.example.com/webhooks/telegram` (sans `/api/v1`). Chargez ensuite les variables et configurez Telegram :

```bash
set -a
. ./.env
set +a
curl --fail-with-body "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/setWebhook" \
  -H 'Content-Type: application/json' \
  --data "{\"url\":\"${TELEGRAM_WEBHOOK_URL}\",\"secret_token\":\"${TELEGRAM_WEBHOOK_SECRET}\",\"allowed_updates\":[\"message\",\"callback_query\"]}"
```

Le bouton flottant du site crée un code de liaison à usage unique, valable 10 minutes, pour le client connecté. Les messages et demandes stockés par l'API sont séparés par compte et supprimés après 90 jours; Telegram et Google appliquent leurs propres politiques aux échanges qui y sont transmis. Les demandes de commande sont confirmées dans Telegram avant création; l'annulation est transmise au support et ne modifie pas directement la commande. Les questions libres sont traitées par Gemini; les commandes et données de compte n'entrent pas dans son contexte. Les clients peuvent délier leur compte avec `/deconnecter`.

## Stack & Structure
- `src/` : Frontend React 19 + TypeScript + Tailwind CSS 4 + TanStack Query + Zustand + Recharts.
- `backend/` : API métier **Go uniquement** (Chi, `pgxpool`), configuration PostgreSQL et tests.
- `supabase/migrations/` : source canonique du schéma PostgreSQL, des politiques RLS et des évolutions de base. Docker local applique ces mêmes migrations avec un bootstrap de compatibilité Supabase.
- `supabase/` : Auth/Storage, catalogue initial et tests RLS.
- `tests/` : Tests E2E Playwright (`tests/e2e/storefront-admin.spec.mjs`) et charge k6 (`tests/load/k6-checkout.js`).
- `docs/` : Spécification OpenAPI (`openapi.yaml`), architecture, base de données, API, sécurité, audit Supabase, déploiement et guide utilisateur.

## Commandes de vérification & tests
```bash
# Frontend
npm run build
npm run lint
npm test

# Backend Go
npm run test:go
npm run test:race
npm run lint:go

# API Go + PostgreSQL en conteneurs
docker compose up --build

# Tests PostgreSQL RLS Supabase
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls_security.test.sql
```
