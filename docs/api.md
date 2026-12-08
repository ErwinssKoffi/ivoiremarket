# Documentation API REST (`/api/v1`)

La spécification OpenAPI complète est disponible dans `docs/openapi.yaml`.

## 1. Format de réponse standard
Toutes les réponses JSON respectent une enveloppe uniforme avec identifiant de corrélation (`X-Request-Id`) :
```json
{
  "success": true,
  "data": {},
  "message": "Optionnel",
  "request_id": "uuid"
}
```
En cas d'erreur :
```json
{
  "success": false,
  "code": "INSUFFICIENT_STOCK",
  "message": "Stock insuffisant pour Hachoir manuel multifonction",
  "request_id": "uuid"
}
```

## 2. Sécurité des endpoints publics
- `POST /api/v1/orders` exige l'en-tête `Idempotency-Key`. Une clé réutilisée avec le même corps renvoie la commande existante ; une clé réutilisée avec un corps différent renvoie `409 Conflict`.
- `GET /api/v1/orders/track?order_number=...&phone=...` normalise les numéros ivoiriens (`0701020304`, `+2250701020304`, `00225...`), applique une limite de débit par IP et renvoie une réponse `404` générique en cas d'écart pour prévenir toute énumération.

## 3. Matrice RBAC Admin
La connexion administrateur est assurée par Supabase Auth côté client. Les appels `/api/v1/admin/*` transmettent le JWT; l'API Go en vérifie la signature puis charge le profil et les rôles depuis PostgreSQL. Il n'existe pas de route de login ou de bootstrap administrateur dans l'API métier.

| Rôle | Accès autorisé |
| --- | --- |
| `owner` | Accès intégral + création/modification de rôles + journal d'audit + paramètres |
| `admin` | Gestion opérationnelle complète, lecture utilisateurs, suppression produit, audit logs |
| `manager` | Produits, catégories, promotions, bannières, stocks, achats, commandes, livraisons |
| `order_manager` | Commandes, confirmation/réservation, annulation, encaissement |
| `inventory_manager` | Stocks, mouvements manuels, fournisseurs, approvisionnements et réceptions |
| `delivery_manager` | Statuts de livraison, affectation livreurs, zones de livraison, encaissement |
