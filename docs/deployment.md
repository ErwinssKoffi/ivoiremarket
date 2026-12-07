# Architecture & Guide de Déploiement — IvoireMarché

## Architecture Monolithe Modulaire
- **Frontend**: React 19 + TypeScript + Vite + Tailwind CSS 4 + TanStack Query + Zustand + Recharts.
- **API Métier**: Go 1.23+ avec Chi, `pgxpool`, `sqlc`, `goose` (et serveur Express/SQLite intégré pour l'exécution locale/preview).
- **Base & Stockage**: PostgreSQL Supabase (RLS stricte, Auth JWT/JWKS, Storage buckets `product-images`, `category-images`, `banner-images`).

## Procédure de lancement local
1. Copier `.env.example` vers `.env` et renseigner les variables nécessaires.
2. Lancer l'environnement de preview complet : `npm install && npm run dev` (port 3000).
3. Pour l'environnement Go + PostgreSQL Docker : `docker compose up --build`.
4. Appliquer les migrations : `make -C backend migrate-up` et exécuter les tests Go : `make -C backend test-race`.

## Procédure de sauvegarde & restauration
- Vérifier quotidiennement les snapshots automatiques Supabase (PITR sur plan Pro).
- Tester la restauration sur une base de staging avant chaque migration majeure.
- Ne jamais exécuter une migration destructive (`DROP TABLE`/`DROP COLUMN`) automatiquement en CI/CD.
