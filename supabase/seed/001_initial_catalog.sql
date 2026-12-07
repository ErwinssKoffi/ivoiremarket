-- Seed initial commercial : 5 catégories, 15 produits en brouillon à stock nul, 20 zones de livraison Côte d'Ivoire

INSERT INTO categories (name, slug, description, display_order, is_active) VALUES
  ('Maison et cuisine', 'maison-et-cuisine', 'Ustensiles pratiques, rangement intelligent et accessoires essentiels pour la cuisine moderne.', 1, TRUE),
  ('Téléphonie et création de contenu', 'telephonie-et-creation-de-contenu', 'Trépieds Bluetooth, éclairage studio et supports mobiles pour créateurs et professionnels.', 2, TRUE),
  ('Éclairage et confort', 'eclairage-et-confort', 'Solutions LED rechargeables, éclairage solaire autonome et ventilation portable.', 3, TRUE),
  ('Beauté et accessoires', 'beaute-et-accessoires', 'Organisation beauté, entretien textile et maroquinerie du quotidien.', 4, TRUE),
  ('Automobile et loisirs', 'automobile-et-loisirs', 'Entretien automobile, audio nomade Bluetooth et équipements de loisirs.', 5, TRUE)
ON CONFLICT (slug) DO NOTHING;

-- 15 produits initiaux en statut 'draft' avec stock initial = 0 et prix suggéré issu de l'étude commerciale
WITH cats AS (SELECT id, slug FROM categories)
INSERT INTO products (category_id, sku, slug, name, short_description, suggested_sale_price_xof, sale_price_xof, status, is_active)
SELECT c.id, v.sku, v.slug, v.name, v.short_desc, v.suggested_price, 0, 'draft', TRUE
FROM (VALUES
  ('maison-et-cuisine', 'IVM-MC-001', 'hachoir-manuel-multifonction', 'Hachoir manuel multifonction', 'Hachoir rapide à lames acier inoxydable pour légumes, épices et préparations.', 12000),
  ('maison-et-cuisine', 'IVM-MC-002', 'organisateur-evier', 'Organisateur d''évier', 'Support drainant inox et bambou pour éponge, brosse et liquide vaisselle.', 10000),
  ('maison-et-cuisine', 'IVM-MC-003', 'distributeur-huile', 'Distributeur d''huile', 'Flacon en verre borosilicate avec bec verseur doseur anti-goutte.', 10000),
  ('telephonie-et-creation-de-contenu', 'IVM-TC-004', 'trepied-bluetooth', 'Trépied Bluetooth', 'Trépied extensible stable avec télécommande Bluetooth amovible pour smartphone.', 12000),
  ('telephonie-et-creation-de-contenu', 'IVM-TC-005', 'mini-ring-light', 'Mini ring light', 'Anneau lumineux LED réglable 3 températures pour vidéos, appels et maquillage.', 15000),
  ('telephonie-et-creation-de-contenu', 'IVM-TC-006', 'support-telephone-automobile', 'Support téléphone automobile', 'Fixation magnétique renforcée pour tableau de bord ou grille d''aération.', 7500),
  ('eclairage-et-confort', 'IVM-EC-007', 'lampe-led-rechargeable', 'Lampe LED rechargeable', 'Lampe de bureau sans fil à autonomie longue durée et intensité tactile.', 15000),
  ('eclairage-et-confort', 'IVM-EC-008', 'lampe-solaire-avec-detecteur', 'Lampe solaire avec détecteur', 'Projecteur mural solaire étanche IP65 avec capteur de mouvement.', 19000),
  ('eclairage-et-confort', 'IVM-EC-009', 'mini-ventilateur-rechargeable', 'Mini ventilateur rechargeable', 'Ventilateur de table silencieux rechargeable USB-C, 4 vitesses.', 15000),
  ('beaute-et-accessoires', 'IVM-BA-010', 'rasoir-anti-bouloches-electrique', 'Rasoir anti-bouloches électrique', 'Appareil rechargeable USB pour rénover pulls, vestes et tissus délicats.', 11000),
  ('beaute-et-accessoires', 'IVM-BA-011', 'organisateur-de-maquillage', 'Organisateur de maquillage', 'Coffret compartimenté transparent pour pinceaux, flacons et soins.', 15000),
  ('beaute-et-accessoires', 'IVM-BA-012', 'sac-a-main-feminin', 'Sac à main féminin', 'Sac structuré finition grainée avec bandoulière amovible et fermoir doré.', 22000),
  ('automobile-et-loisirs', 'IVM-AL-013', 'kit-de-nettoyage-automobile', 'Kit de nettoyage automobile', 'Brosses de detailing haute densité et microfibres pour habitacle et jantes.', 13000),
  ('automobile-et-loisirs', 'IVM-AL-014', 'mini-enceinte-bluetooth', 'Mini enceinte Bluetooth', 'Enceinte portable résistante à l''eau avec mousqueton et basses profondes.', 19000),
  ('automobile-et-loisirs', 'IVM-AL-015', 'ecouteurs-bluetooth', 'Écouteurs Bluetooth', 'Écouteurs sans fil intra-auriculaires avec boîtier de charge compact.', 13000)
) AS v(cat_slug, sku, slug, name, short_desc, suggested_price)
JOIN cats c ON c.slug = v.cat_slug
ON CONFLICT (slug) DO NOTHING;

-- Stock initial égal à zéro pour chaque produit
INSERT INTO inventory (product_id, quantity_on_hand, quantity_reserved, low_stock_threshold)
SELECT id, 0, 0, 5 FROM products
ON CONFLICT DO NOTHING;

-- 20 Zones de livraison initiales Côte d'Ivoire (idempotent)
INSERT INTO delivery_zones (city, commune, neighborhood, delivery_fee_xof, estimated_delivery, instructions)
SELECT v.city, v.commune, v.neighborhood, v.fee, v.eta, v.instr
FROM (VALUES
  ('Abidjan', 'Abidjan Centre', 'Toutes communes centrales', 1500, '24h ouvrées', 'Livraison express par coursier partenaire'),
  ('Abidjan', 'Cocody', 'Riviera / Angré / Deux-Plateaux', 1500, 'Même jour ou 24h', 'Appel du livreur 30 min avant passage'),
  ('Abidjan', 'Yopougon', 'Selmer / Maroc / Niangon', 2000, '24h ouvrées', 'Préciser un point de repère connu'),
  ('Abidjan', 'Marcory', 'Zone 4 / Biétry / Résidentiel', 1500, 'Même jour ou 24h', 'Livraison directe bureau ou domicile'),
  ('Abidjan', 'Treichville', 'Avenue / Port / Belleville', 1500, 'Même jour ou 24h', 'Disponible du lundi au samedi'),
  ('Abidjan', 'Adjamé', '220 Logements / Liberté', 1500, '24h ouvrées', 'Remise en main propre sur rendez-vous'),
  ('Abidjan', 'Plateau', 'Centre des affaires', 1000, 'Même jour (2h-4h)', 'Livraison prioritaire heures de bureau'),
  ('Abidjan', 'Koumassi', 'Remblais / Grand Campement', 1500, '24h ouvrées', 'Paiement espèces exactes apprécié'),
  ('Abidjan', 'Port-Bouët', 'Vridi / Gonzagueville / Aéroport', 2000, '24h - 48h', 'Préciser la cité ou carrefour'),
  ('Abidjan', 'Abobo', 'Dokui / Abobo Gare / PK18', 2000, '24h - 48h', 'Confirmation téléphonique obligatoire'),
  ('Abidjan', 'Bingerville', 'Centre / Fetekro / Akouai', 2500, '24h - 48h', 'Tournée quotidienne après-midi'),
  ('Abidjan', 'Anyama', 'Centre / Ebimpé', 2500, '48h ouvrées', 'Expédition groupée matin'),
  ('Abidjan', 'Songon', 'Songon Kassemblé / M''Bratté', 3000, '48h ouvrées', 'Sur rendez-vous téléphonique'),
  ('Grand-Bassam', 'Grand-Bassam', 'Quartier France / Mockeyville', 3000, '24h - 48h', 'Livraison par navette partenaire'),
  ('Bouaké', 'Bouaké', 'Commerce / Air France / Nimbo', 3500, '48h - 72h', 'Expédition compagnie routière + remise'),
  ('Yamoussoukro', 'Yamoussoukro', 'Habitat / Millionnaire / Morofé', 3500, '48h - 72h', 'Remise en point relais ou à domicile'),
  ('San Pedro', 'San Pedro', 'Cité / Bardot / Balmer', 4000, '48h - 72h', 'Expédition sécurisée Côte d''Ivoire'),
  ('Daloa', 'Daloa', 'Lobia / Tazibouo / Commerce', 4000, '48h - 72h', 'Expédition interurbaine suivie'),
  ('Korhogo', 'Korhogo', 'Soba / Petit Paris / Koko', 4500, '72h ouvrées', 'Expédition nord Côte d''Ivoire'),
  ('Gagnoa', 'Gagnoa', 'Dioulabougou / Garahio', 4000, '48h - 72h', 'Expédition interurbaine suivie')
) AS v(city, commune, neighborhood, fee, eta, instr)
WHERE NOT EXISTS (
  SELECT 1 FROM delivery_zones dz WHERE dz.city = v.city AND dz.commune = v.commune
);

INSERT INTO store_settings (setting_key, setting_value) VALUES
  ('store_name', 'IvoireMarché'),
  ('store_tagline', 'Sélection maison, tech et lifestyle livrée chez vous en Côte d''Ivoire'),
  ('phone', '+225 07 00 00 00 00'),
  ('whatsapp', '+225 07 00 00 00 00'),
  ('email', 'contact@ivoiremarche.ci'),
  ('address', 'Cocody Angré, Abidjan, Côte d''Ivoire'),
  ('currency', 'XOF'),
  ('delivery_policy', 'Paiement exclusivement en espèces à la livraison après vérification du colis.')
ON CONFLICT (setting_key) DO NOTHING;
