# Architecture & Guide de Déploiement — IvoireMarché

## Architecture Monolithe Modulaire
- **Frontend**: React 19 + TypeScript + Vite + Tailwind CSS 4 + TanStack Query + Zustand + Recharts.
- **API Métier**: Go avec Chi et `pgxpool`. Le frontend est une SPA React statique; aucune API Express/TypeScript n'est utilisée.
- **Base & Stockage**: PostgreSQL Supabase (RLS stricte, Auth JWT/JWKS, Storage buckets `product-images`, `category-images`, `banner-images`).

## Procédure de lancement local
Prérequis : Go 1.27+, Node.js 22+ et Docker Compose. La version Go est fixée par `backend/go.mod` et utilisée par l'image et la CI.

1. Copier `.env.example` vers `.env`; renseigner `DATABASE_URL` et les variables Supabase pour l'authentification administrateur.
2. Démarrer PostgreSQL local : `npm run db:up`.
3. Démarrer l'API Go et le frontend : `npm run dev`.
4. Lancer les validations : `npm run lint`, `npm test` et `npm run test:go`.
5. Pour conteneuriser l'API avec PostgreSQL : `docker compose up --build`.

Les évolutions du schéma sont ajoutées dans `supabase/migrations/`; cette même séquence est utilisée par Supabase, Docker local et la CI. Le bootstrap local ne s'exécute que pour un volume PostgreSQL neuf.

Le proxy Vite relaie `/api/v1`, `/health` et `/ready` au backend Go. En production, héberger le frontend statique et configurer `VITE_API_BASE_URL` si l'API utilise un domaine distinct.
La connexion administrateur nécessite Supabase Auth, `SUPABASE_URL` et le rôle JWT; l'identifiant Supabase doit aussi avoir un profil correspondant dans `user_profiles` et une entrée dans `user_roles`.

## Procédure de sauvegarde & restauration
- Vérifier quotidiennement les snapshots automatiques Supabase (PITR sur plan Pro).
- Tester la restauration sur une base de staging avant chaque migration majeure.
- Ne jamais exécuter une migration destructive (`DROP TABLE`/`DROP COLUMN`) automatiquement en CI/CD.
