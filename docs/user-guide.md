# Guide Utilisateur & Exploitation — IvoireMarché

## 1. Parcours Client (Boutique Publique)
1. **Catalogue & Recherche** : Naviguez par catégorie, filtrez par prix ou disponibilité réelle, et consultez la fiche produit détaillée (délais estimés, prix en FCFA).
2. **Panier & commande** : Ajoutez vos articles au panier, connectez-vous ou créez un compte client, puis renseignez votre prénom, nom, numéro de téléphone ivoirien, commune/ville de livraison et repère d'adresse.
3. **Paiement à la livraison** : Aucune carte bancaire n'est demandée. Vous recevez un numéro de commande (`IVM-YYYYMMDD-XXXX`) pour suivre l'avancement sur `/suivi-commande` avec votre numéro de téléphone.

## 2. Parcours Administrateur (`/admin`)
### Étape A — Première connexion & Équipe
- Créez le compte administrateur dans Supabase Auth, puis associez son UUID à un profil `user_profiles` et au rôle `owner` dans `user_roles`. La connexion à `/admin` utilise le JWT Supabase, vérifié par l'API Go.
- Créez ensuite vos collaborateurs dans **Utilisateurs** (`manager`, `order_manager`, `inventory_manager`, `delivery_manager`).

### Étape B — Approvisionnement Chine → Abidjan & Publication progressive
Le seed initial charge le catalogue et les zones de livraison de la boutique; vérifiez le statut et le stock de chaque produit dans **Produits** et **Stocks** avant toute opération commerciale.
1. Enregistrez votre fournisseur chinois dans **Fournisseurs** (Alibaba, 1688, AliExpress).
2. Créez une commande d'achat dans **Approvisionnements** en renseignant le prix d'achat unitaire et les frais communs (transport, douane, transitaire).
3. Cliquez sur **Réceptionner & Créditer stock** à l'arrivée à Abidjan : le coût rendu unitaire est calculé automatiquement en FCFA entiers et le stock physique est crédité.
4. Dans **Produits**, vérifiez la marge estimée, saisissez le **Prix de vente validé (> 0 FCFA)**, ajoutez d'éventuelles variantes, puis cliquez sur **Publier**.

### Étape C — Traitement des Commandes & Encaissements séparés
1. **Confirmer & Réserver** : Lorsqu'une commande arrive en `En attente de confirmation`, appelez le client puis cliquez sur **Confirmer**. Le stock disponible est immédiatement réservé.
2. **Livraison** : Faites progresser la commande (`En préparation → Prête → En cours de livraison → Livrée`) et affectez le livreur dans **Livraisons**.
3. **Encaissement séparé** : Passer une commande à **Livrée** laisse son statut financier à **Non encaissée (`unpaid`)**. Lorsque le livreur remet effectivement les espèces, ouvrez la commande et cliquez sur **Enregistrer l'encaissement** en saisissant le nom du porteur de fonds. La comptabilité (`CA Encaissé réel` et `Marge brute réalisée`) se met alors à jour.
