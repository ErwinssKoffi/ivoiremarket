# Guide Utilisateur & Exploitation — IvoireMarché

## 1. Parcours Client (Boutique Publique)
1. **Catalogue & Recherche** : Naviguez par catégorie, filtrez par prix ou disponibilité réelle, et consultez la fiche produit détaillée (délais estimés, prix en FCFA).
2. **Panier & commande** : Ajoutez vos articles au panier, connectez-vous ou créez un compte client, puis renseignez votre prénom, nom, numéro de téléphone ivoirien, commune/ville de livraison et repère d'adresse.
3. **Paiement à la livraison** : Aucune carte bancaire n'est demandée. Vous recevez un numéro de commande (`IVM-YYYYMMDD-XXXX`) pour suivre l'avancement sur `/suivi-commande` avec votre numéro de téléphone.

## 2. Parcours Administrateur (`/admin`)
### Étape A — Première connexion & Équipe
- Ouvrez directement `https://votre-site/admin`. La page de connexion est protégée par Supabase Auth et le rôle du compte est vérifié par l'API Go.
- Pour le premier accès, créez/invitez votre compte dans **Supabase → Authentication → Users**, puis exécutez ce bloc dans le SQL Editor Supabase en remplaçant l'email et le nom. Aucun compte `owner` n'est créé automatiquement et il n'existe pas de route publique de bootstrap.
  ```sql
  DO $$
  DECLARE
    owner_email TEXT := lower('owner@example.com');
    owner_auth_id UUID;
    owner_profile_id UUID;
  BEGIN
    SELECT id INTO owner_auth_id
    FROM auth.users
    WHERE lower(email) = owner_email;

    IF owner_auth_id IS NULL THEN
      RAISE EXCEPTION 'Créez d’abord ce compte dans Supabase Auth';
    END IF;

    INSERT INTO public.user_profiles (auth_user_id, full_name, email, is_active)
    VALUES (owner_auth_id, 'Nom du propriétaire', owner_email, TRUE)
    ON CONFLICT (auth_user_id) DO UPDATE
      SET full_name = EXCLUDED.full_name, email = EXCLUDED.email, is_active = TRUE
    RETURNING id INTO owner_profile_id;

    INSERT INTO public.user_roles (user_id, role)
    VALUES (owner_profile_id, 'owner')
    ON CONFLICT (user_id, role) DO NOTHING;
  END $$;
  ```
- Connectez-vous sur `/admin` avec ce compte. La page **Utilisateurs** (`/admin/users`) permet ensuite au propriétaire d'ajouter des collaborateurs et de leur attribuer les rôles disponibles.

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
