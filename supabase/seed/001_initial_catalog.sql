-- Seed initial commercial : 5 catégories, 30 produits publiés (6 par catégorie),
-- images studio / repli catégorie, stock initial, 10 promotions actives, 20 zones de livraison Côte d'Ivoire.
-- Script 100 % idempotent (ré-exécutable sans doublon).

INSERT INTO categories (name, slug, description, image_url, display_order, is_active) VALUES
  ('Maison et cuisine', 'maison-et-cuisine', 'Ustensiles pratiques, rangement intelligent et accessoires essentiels pour la cuisine moderne.', '/src/assets/images/cat_maison_cuisine_1796663550695.jpg', 1, TRUE),
  ('Téléphonie et création de contenu', 'telephonie-et-creation-de-contenu', 'Trépieds Bluetooth, éclairage studio et supports mobiles pour créateurs et professionnels.', '/src/assets/images/cat_telephonie_contenu_1796663551700.jpg', 2, TRUE),
  ('Éclairage et confort', 'eclairage-et-confort', 'Solutions LED rechargeables, éclairage solaire autonome et ventilation portable.', '/src/assets/images/cat_eclairage_confort_1796663552108.jpg', 3, TRUE),
  ('Beauté et accessoires', 'beaute-et-accessoires', 'Organisation beauté, entretien textile et maroquinerie du quotidien.', '/src/assets/images/cat_beaute_accessoires_1796663552840.jpg', 4, TRUE),
  ('Automobile et loisirs', 'automobile-et-loisirs', 'Entretien automobile, audio nomade Bluetooth et équipements de loisirs.', '/src/assets/images/cat_auto_loisirs_1796663553999.jpg', 5, TRUE)
ON CONFLICT (slug) DO UPDATE SET
  description = EXCLUDED.description,
  image_url = CASE WHEN categories.image_url = '' THEN EXCLUDED.image_url ELSE categories.image_url END,
  display_order = EXCLUDED.display_order,
  updated_at = NOW();

-- 30 produits (6 par catégorie × 5 catégories), 10 vedettes (2 par catégorie).
-- NB : sale_price_xof stocke le prix de base (avant promotion active) afin d'éviter toute double remise
-- car applyActivePromo / getActivePromoPrice applique dynamiquement les lignes de la table promotions.
WITH cats AS (SELECT id, slug FROM categories)
INSERT INTO products (
  category_id, sku, slug, name, short_description, description,
  sale_price_xof, suggested_sale_price_xof, purchase_cost_xof, landed_cost_xof,
  compare_at_price_xof, status, is_featured, is_active, seo_title, seo_description
)
SELECT
  c.id, v.sku, v.slug, v.name, v.short_desc, v.full_desc,
  v.sale_price, v.suggested_price, v.purchase_cost, v.landed_cost,
  NULL, 'published', v.is_featured, TRUE, v.seo_title, v.seo_desc
FROM (VALUES
  ('maison-et-cuisine', 'IVM-MC-001', 'hachoir-manuel-multifonction', 'Hachoir manuel multifonction', 'Hachoir rapide à 3 lames acier inoxydable pour oignons, tomates, piments, herbes et épices sans électricité.', 'Préparez vos sauces, marinades et légumes en quelques secondes sans brancher d’appareil. Ce hachoir manuel à cordon renforcé est équipé de 3 lames courbées en acier inoxydable haute résistance et d’un bol transparent épais de 900 ml avec base antidérapante. Idéal pour hacher oignons, ail, gingembre, tomates ou persil, même en cas de coupure de courant. Démontage complet pour un rinçage rapide. Contrôlé avant expédition et vérifiable devant le livreur.', 15000, 12000, 4200, 5900, TRUE, 'Hachoir manuel multifonction inox 900 ml', 'Hachoir manuel 3 lames inox sans électricité pour légumes et épices. Livraison 24h Abidjan, paiement à la livraison.'),
  ('maison-et-cuisine', 'IVM-MC-002', 'organisateur-evier', 'Organisateur d''évier inox & bambou', 'Support drainant en acier inoxydable et bambou naturel pour éponge, brosse et liquide vaisselle.', 'Gardez le bord de votre évier toujours sec, propre et ordonné. Conçu en acier inoxydable anti-corrosion associé à une touche chaleureuse de bambou naturel, cet organisateur intègre un plateau récupérateur d’eau amovible qui évite les traces d’humidité sur le plan de travail. Il accueille simultanément votre flacon de liquide vaisselle, deux éponges, une brosse et un torchon sur sa barre latérale.', 10000, 10000, 3400, 4800, FALSE, 'Organisateur d''évier inox et bambou anti-rouille', 'Range-éponge et porte-savon drainant en inox et bambou pour cuisine moderne. Paiement en FCFA à la réception.'),
  ('maison-et-cuisine', 'IVM-MC-003', 'distributeur-huile', 'Distributeur d''huile en verre doseur', 'Flacon en verre borosilicate 500 ml avec bec verseur inox automatique anti-goutte et graduations.', 'Dosez avec précision votre huile d’olive, huile végétale, vinaigre ou sauce soja sans jamais salir votre plan de travail. Fabriqué en verre borosilicate épais résistant à la chaleur, ce distributeur de 500 ml dispose d’un bouchon à ouverture automatique par gravité qui s’ouvre dès l’inclinaison et se referme hermétiquement contre la poussière et les insectes. Graduations claires gravées sur le flacon.', 11500, 10000, 3100, 4500, FALSE, 'Distributeur d''huile en verre anti-goutte 500 ml', 'Bouteille d''huile verre borosilicate avec bec verseur inox anti-goutte. Livraison rapide Côte d''Ivoire.'),
  ('maison-et-cuisine', 'IVM-MC-016', 'balance-de-cuisine-digitale', 'Balance de cuisine digitale inox', 'Balance électronique ultra-fine en inox, précision 1 g jusqu’à 5 kg, fonction tare et écran LCD.', 'Réussissez vos pâtisseries, portions alimentaires et recettes familiales au gramme près. Son plateau large en acier inoxydable brossé se nettoie d’un seul coup d’éponge. Écran LCD rétroéclairé très lisible, conversion instantanée (g / kg / ml / oz), fonction tare pour peser directement dans votre bol et arrêt automatique pour économiser les piles (incluses).', 8500, 8500, 2800, 4000, FALSE, 'Balance de cuisine digitale inox 5 kg (1 g)', 'Balance électronique précise de 1 g à 5 kg avec écran LCD et fonction tare. Paiement à la livraison Abidjan.'),
  ('maison-et-cuisine', 'IVM-MC-017', 'set-boites-hermetiques-cuisine', 'Set de 6 boîtes hermétiques empilables', 'Lot de 6 bocaux transparents sans BPA à joint silicone étanche contre l’humidité et les insectes.', 'Protégez durablement vos provisions (riz, pâtes, sucre, farine, attiéké sec, café, céréales) sous le climat humide ivoirien. Ce coffret coordonné de 6 boîtes empilables de contenances variées (de 500 ml à 2 L) est doté de couvercles à clips verrouillables et joints en silicone alimentaire 100 % hermétiques. Plastique transparent sans BPA offrant une vue immédiate sur le contenu de vos placards.', 16500, 16500, 5900, 8600, TRUE, 'Set de 6 boîtes hermétiques empilables sans BPA', 'Lot de 6 boîtes de conservation cuisine avec joint silicone anti-humidité. Livraison 24h Abidjan.'),
  ('maison-et-cuisine', 'IVM-MC-018', 'blender-portable-usb', 'Mini blender portable rechargeable USB-C', 'Mixeur nomade sans fil 420 ml à 6 lames inox pour smoothies, jus frais et milkshakes.', 'Emportez vos smoothies frais au bureau, à la salle de sport ou en voyage. Équipé d’un moteur puissant à 6 lames en acier inoxydable et d’une batterie rechargeable USB-C offrant jusqu’à 12 préparations par charge, ce mini blender sans fil mixe facilement mangue, ananas, banane, papaye ou glaçons pilés en 40 secondes. Sécurité magnétique intégrée et dragonne en silicone antidérapante.', 14500, 14500, 4900, 7100, FALSE, 'Mini blender portable sans fil USB-C 6 lames', 'Blender nomade rechargeable 420 ml pour jus et smoothies frais. Paiement espèces à la livraison.'),
  ('telephonie-et-creation-de-contenu', 'IVM-TC-004', 'trepied-bluetooth', 'Trépied Bluetooth extensible 170 cm', 'Trépied perche selfie stable en aluminium avec télécommande Bluetooth amovible et rotation 360°.', 'Réalisez des vidéos TikTok, Reels, lives professionnels et photos de groupe parfaitement stables. Sa tige télescopique en alliage d’aluminium s’étend jusqu’à 170 cm tout en restant compacte (30 cm replié) pour se glisser dans un sac. Base trépied renforcée anti-bascule, pince universelle compatible Android & iPhone (orientation portrait ou paysage 360°) et déclencheur Bluetooth détachable portée 10 m.', 12000, 12000, 4100, 5900, TRUE, 'Trépied smartphone Bluetooth extensible 170 cm', 'Trépied stable aluminium avec télécommande Bluetooth sans fil pour iPhone et Android. Livraison 24h Abidjan.'),
  ('telephonie-et-creation-de-contenu', 'IVM-TC-005', 'mini-ring-light', 'Ring light LED pro 26 cm sur trépied', 'Anneau lumineux LED 26 cm réglable 3 températures (chaud, neutre, froid) avec support smartphone.', 'Sublimez votre éclairage pour vos vidéos, visioconférences, tutoriels maquillage et présentations produits. Cet anneau LED 26 cm offre 3 ambiances lumineuses (3000K à 6000K) et 10 niveaux d’intensité pilotés par télécommande intégrée sur le câble USB. Livré avec trépied de table stable, rotule orientable et bras flexible central compatible avec tous les smartphones. Alimentation USB sur secteur, PC ou powerbank.', 17500, 15000, 5200, 7600, TRUE, 'Ring light LED 26 cm sur trépied pour smartphone', 'Anneau lumineux LED 3 teintes 10 intensités pour vidéos, lives et maquillage. Paiement à la livraison CI.'),
  ('telephonie-et-creation-de-contenu', 'IVM-TC-006', 'support-telephone-automobile', 'Support téléphone magnétique auto', 'Fixation magnétique renforcée aimants N52 en aluminium pour tableau de bord ou grille d’aération.', 'Gardez votre GPS bien en vue et conduisez en toute sécurité sur les routes d’Abidjan et de l’intérieur. Doté de 6 aimants néodyme N52 haute puissance, ce support compact en alliage d’aluminium anodisé maintient fermement votre téléphone même sur chaussée irrégulière, sans perturber le signal réseau. Rotule 360° manipulable d’une seule main, fourni avec 2 plaques métalliques ultra-fines.', 7500, 7500, 2300, 3400, FALSE, 'Support téléphone magnétique voiture aimants N52', 'Support auto magnétique rotation 360° ultra stable pour tous smartphones. Livraison rapide Abidjan.'),
  ('telephonie-et-creation-de-contenu', 'IVM-TC-019', 'micro-cravate-sans-fil', 'Micro-cravate sans fil double + boîtier', 'Kit 2 micros sans fil plug-and-play avec réduction de bruit active, bonnette anti-vent et boîtier de charge.', 'Enregistrez une voix claire et professionnelle en intérieur comme en extérieur, seul ou en interview à deux. Aucune application ni Bluetooth requis : branchez simplement le mini-récepteur sur votre smartphone et commencez à filmer. Puce de réduction de bruit intelligente, portée stable jusqu’à 20 m, bonnettes fourrure anti-vent incluses et boîtier de charge compact offrant jusqu’à 18 heures d’autonomie cumulée.', 19500, 16000, 5900, 8400, FALSE, 'Micro-cravate sans fil double pour smartphone', 'Kit 2 micros cravate sans fil réduction de bruit avec boîtier de charge. Paiement en FCFA à la réception.'),
  ('telephonie-et-creation-de-contenu', 'IVM-TC-020', 'batterie-externe-20000mah', 'Batterie externe 20 000 mAh charge rapide', 'Powerbank 22,5W PD/QC avec écran digital %, 3 sorties USB/USB-C et protection multi-sécurité.', 'Ne tombez plus jamais à court de batterie lors de vos journées chargées, voyages ou coupures d’électricité. Cette batterie externe de 20 000 mAh permet jusqu’à 4 recharges complètes de smartphone grâce à sa charge rapide 22,5W (USB-C Power Delivery + double USB-A). Afficheur numérique LED précis du pourcentage restant et protection contre la surchauffe et les surtensions.', 18500, 18500, 6800, 9800, FALSE, 'Batterie externe 20 000 mAh charge rapide 22,5W', 'Powerbank haute capacité 20 000 mAh avec affichage LED et charge rapide USB-C. Livraison 24h Abidjan.'),
  ('telephonie-et-creation-de-contenu', 'IVM-TC-021', 'support-bureau-pliable-alu', 'Support pliable bureau en aluminium', 'Support articulé double charnière en aluminium anodisé pour smartphone et tablette jusqu’à 11".', 'Libérez vos mains au bureau, en visioconférence, en cuisine ou pour suivre vos séries avec un angle de vue ergonomique qui soulage la nuque. Usiné en aluminium anodisé robuste avec double charnière ferme et coussinets en silicone anti-rayures. Laisse libre l’accès au port de charge et se replie complètement à plat pour le transport.', 6500, 6500, 1900, 2900, FALSE, 'Support téléphone et tablette pliable aluminium', 'Support de bureau élégant en aluminium inclinable pour smartphone et tablette. Paiement à la livraison.'),
  ('eclairage-et-confort', 'IVM-EC-007', 'lampe-led-rechargeable', 'Lampe de bureau LED rechargeable tactile', 'Lampe sans fil pliable 3 températures d’éclairage, variateur tactile et autonomie jusqu’à 12 h.', 'Travaillez, étudiez ou lisez confortablement même en cas de délestage. Sa rampe LED anti-scintillement protège les yeux de la fatigue visuelle et propose 3 teintes (blanc froid travail, lumière neutre, blanc chaud lecture) avec réglage progressif tactile. Batterie lithium intégrée rechargeable par USB-C offrant jusqu’à 12 heures d’autonomie en mode doux. Bras orientable à 180°.', 15000, 15000, 5100, 7300, TRUE, 'Lampe de bureau LED rechargeable sans fil tactile', 'Lampe LED rechargeable anti-coupure 3 teintes avec variateur tactile. Livraison 24h Abidjan (COD).'),
  ('eclairage-et-confort', 'IVM-EC-008', 'lampe-solaire-avec-detecteur', 'Projecteur solaire mural IP65 avec détecteur', 'Éclairage extérieur solaire étanche IP65 haute luminosité avec capteur de mouvement grand angle.', 'Sécurisez votre cour, portail, terrasse ou balcon sans tirer aucun câble électrique ni augmenter votre facture CIE. Son panneau solaire monocristallin recharge automatiquement la batterie durant la journée. Dès la tombée de la nuit, le détecteur PIR grand angle (120°, portée 8 m) déclenche un éclairage LED puissant selon 3 modes sélectionnables. Boîtier ABS étanche IP65 résistant à la pluie et à la poussière.', 20000, 19000, 6400, 9100, TRUE, 'Projecteur solaire mural IP65 avec détecteur Abidjan', 'Lampe solaire extérieure étanche IP65 à capteur de mouvement pour cour et portail. Paiement à la livraison.'),
  ('eclairage-et-confort', 'IVM-EC-009', 'mini-ventilateur-rechargeable', 'Mini ventilateur de table rechargeable USB-C', 'Ventilateur silencieux sans fil 4 vitesses, tête inclinable 90° et batterie longue durée 4000 mAh.', 'Profitez d’une brise fraîche continue au bureau, dans la chambre ou pendant les coupures de courant. Moteur brushless ultra-silencieux à 4 vitesses, grille avant démontable pour un dépoussiérage facile et tête orientable verticalement à 90°. Sa batterie 4000 mAh rechargeable par USB-C assure jusqu’à 14 heures d’utilisation en vitesse 1. Format compact, base antidérapante.', 16000, 15000, 4800, 6900, FALSE, 'Mini ventilateur rechargeable USB-C silencieux 4 vitesses', 'Ventilateur portable de table rechargeable 4000 mAh idéal contre la chaleur à Abidjan. Paiement COD.'),
  ('eclairage-et-confort', 'IVM-EC-022', 'humidificateur-diffuseur-arome', 'Diffuseur d''arômes & humidificateur LED', 'Diffuseur ultrasonique silencieux 300 ml finition bois clair avec veilleuse d’ambiance chaude.', 'Créez une atmosphère apaisante et parfumée dans votre salon, chambre ou bureau climatisé. Grâce à sa brume froide ultrasonique silencieuse (< 30 dB), il réhydrate l’air asséché par la climatisation et diffuse délicatement quelques gouttes d’huile essentielle (citronnelle, eucalyptus, lavande). Réservoir 300 ml avec arrêt automatique sans eau et minuterie intégrée.', 12500, 12500, 4100, 6000, FALSE, 'Diffuseur d''arômes et humidificateur ultrasonique 300 ml', 'Humidificateur d''air silencieux pour pièce climatisée avec lumière LED douce. Livraison Côte d''Ivoire.'),
  ('eclairage-et-confort', 'IVM-EC-023', 'veilleuse-detecteur-mouvement', 'Lot de 2 veilleuses LED magnétiques capteur', 'Pack de 2 lampes rechargeables USB à allumage automatique pour couloir, escalier et dressing.', 'Éclairez automatiquement vos déplacements nocturnes sans réveiller toute la maison ni percer les murs. Chaque veilleuse s’aimante sur sa pastille adhésive fournie (se retire facilement pour la recharger en USB ou l’utiliser en lampe torche d’appoint). Détecteur de mouvement et de luminosité : s’allume uniquement dans le noir pendant 20 secondes après passage. Lumière chaude douce.', 8000, 8000, 2500, 3600, FALSE, 'Lot de 2 veilleuses LED magnétiques rechargeables USB', 'Veilleuses sans fil à détecteur de mouvement pour couloirs, escaliers et placards. Paiement à la livraison.'),
  ('eclairage-et-confort', 'IVM-EC-024', 'lanterne-camping-solaire', 'Lanterne LED solaire & powerbank secours', 'Lanterne portable éclairage 360° rechargeable solaire + USB-C avec sortie charge téléphone.', 'L’indispensable de la maison et des sorties week-end. Cette lanterne LED robuste diffuse une lumière homogène à 360° réglable sur 3 intensités et offre jusqu’à 18 heures d’éclairage continu. Double recharge pratique par panneau solaire intégré ou câble USB-C. Dispose également d’un port USB de secours pour dépanner votre téléphone. Anse rabattable et crochet de suspension.', 14000, 14000, 4600, 6700, FALSE, 'Lanterne LED solaire rechargeable et powerbank 360°', 'Lanterne solaire anti-coupure et camping avec batterie de secours USB. Livraison rapide Côte d’Ivoire.'),
  ('beaute-et-accessoires', 'IVM-BA-010', 'rasoir-anti-bouloches-electrique', 'Rasoir anti-bouloches électrique USB', 'Rénovateur textile rechargeable à 6 lames inox et grille de protection nid d’abeille.', 'Redonnez une apparence neuve à vos vêtements, vestes, chemises, robes, pagnes mélangés, draps et canapés en tissu. Ses 6 lames rotatives en acier inoxydable coupent proprement bouloches et peluches sans jamais accrocher ni abîmer les fibres délicates grâce à sa grille protectrice multi-trous. Réservoir transparent amovible, brosse de nettoyage incluse et recharge rapide USB-C.', 11000, 11000, 3600, 5200, FALSE, 'Rasoir anti-bouloches électrique rechargeable 6 lames', 'Appareil anti-peluches USB-C pour vêtements et canapés en tissu. Livraison 24h Abidjan, paiement COD.'),
  ('beaute-et-accessoires', 'IVM-BA-011', 'organisateur-de-maquillage', 'Organisateur de maquillage acrylique rotatif', 'Coffret présentoir transparent pivotant à 360° à plateaux réglables pour soins, parfums et pinceaux.', 'Rangez tous vos flacons de soins, parfums, fonds de teint, rouges à lèvres et pinceaux au même endroit avec un accès immédiat à 360°. Fabriqué en acrylique cristallin épais et facile à laver, cet organisateur offre 7 hauteurs de tablettes ajustables pour accueillir aussi bien les grands flacons de lotions que les petits pots de crème. Gain de place maximal sur votre coiffeuse ou dans la salle de bain.', 16500, 15000, 4900, 7300, TRUE, 'Organisateur de maquillage rotatif 360° acrylique', 'Rangement cosmétiques et parfums transparent pivotant à 360° plateaux ajustables. Paiement à la livraison.'),
  ('beaute-et-accessoires', 'IVM-BA-012', 'sac-a-main-feminin', 'Sac à main structuré finition grainée', 'Sac femme élégant en similicuir grainé premium, fermoir doré, double compartiment et bandoulière.', 'L’allié chic du bureau comme des sorties en ville. Ce sac à main structuré à la finition grainée soignée conserve sa silhouette impeccable en toutes circonstances. Intérieur doublé avec 2 grands compartiments zippés, poche téléphone et poche sécurisée. Porté main grâce à sa poignée rigide ou porté épaule/croisé avec sa bandoulière amovible et réglable. Détails métalliques dorés résistants.', 22000, 22000, 7800, 11200, TRUE, 'Sac à main féminin structuré finition grainée', 'Sac femme élégant avec bandoulière amovible et fermoir doré. Vérifiez avant de payer à la livraison.'),
  ('beaute-et-accessoires', 'IVM-BA-025', 'miroir-maquillage-led-tactile', 'Miroir de maquillage LED tactile triple face', 'Miroir pliable 21 LED à intensité tactile, grossissement x1/x2/x3 et socle range-bijoux.', 'Maquillez-vous avec une précision digne d’un salon quelle que soit la luminosité de la pièce. Ses 3 panneaux panoramiques offrent une vision normale, x2 et x3 pour l’eyeliner, les sourcils et les soins du visage. 21 LED lumière du jour commandées par bouton tactile frontal, inclinaison réglable à 180° et socle creux pratique pour vos bagues et rouges à lèvres. Double alimentation USB ou piles.', 15500, 15500, 5200, 7600, FALSE, 'Miroir maquillage LED tactile triple face x2 x3', 'Miroir de coiffeuse pliable 21 LED grossissant avec socle rangement. Livraison 24h Abidjan.'),
  ('beaute-et-accessoires', 'IVM-BA-026', 'brosse-lissante-ionique', 'Brosse lissante chauffante ionique céramique', 'Peigne lissant céramique chauffe rapide 30 s, 5 niveaux (130–200 °C) et dents anti-brûlure.', 'Lissez et disciplinez vos cheveux naturels, défrisés ou perruques en un seul geste rapide sans aplatir le volume. Revêtement céramique diffuseur d’ions négatifs pour réduire les frisottis et apporter une brillance soyeuse. 5 paliers de température adaptés à chaque texture de cheveux, picots thermoprotecteurs anti-brûlure, câble rotatif 360° et arrêt de sécurité après 30 minutes.', 21500, 18000, 6500, 9400, FALSE, 'Brosse lissante chauffante ionique céramique', 'Brosse lissante chauffe 30 s avec 5 températures et protection anti-brûlure. Paiement en FCFA à la livraison.'),
  ('beaute-et-accessoires', 'IVM-BA-027', 'trousse-voyage-cosmetiques', 'Trousse de voyage cosmétiques 180°', 'Grande trousse en similicuir imperméable à ouverture à plat et compartiments zippés.', 'Fini de fouiller au fond de votre sac pour retrouver votre gloss ou votre crème ! Cette trousse grande capacité s’ouvre entièrement à plat à 180° pour offrir une vue panoramique sur tous vos essentiels beauté. Similicuir souple imperméable et lavable, double fermeture éclair fluide, poche centrale zippée, fentes dédiées aux pinceaux et poignée de transport confortable.', 9500, 9500, 3000, 4400, FALSE, 'Trousse de maquillage voyage grande capacité 180°', 'Trousse cosmétiques imperméable ouverture large compartimentée. Livraison rapide en Côte d’Ivoire.'),
  ('automobile-et-loisirs', 'IVM-AL-013', 'kit-de-nettoyage-automobile', 'Kit nettoyage automobile 12 pièces', 'Assortiment complet detailing : brosses douces habitacle & jantes, gant et chiffons microfibres.', 'Entretenez votre véhicule comme un professionnel à la maison. Ce kit de 12 pièces rassemble 5 pinceaux de précision en poils synthétiques doux (grilles d’aération, tableau de bord, emblèmes), une brosse ergonomique pour jantes, un gant de lavage microfibre haute absorption anti-rayures, 3 serviettes de séchage épaisses et 2 tampons applicateurs de cire ou rénovateur plastique.', 13000, 13000, 4300, 6200, FALSE, 'Kit nettoyage et detailing automobile 12 pièces', 'Brosses detailing, gant et microfibres anti-rayures pour voiture et moto. Paiement à la livraison CI.'),
  ('automobile-et-loisirs', 'IVM-AL-014', 'mini-enceinte-bluetooth', 'Mini enceinte Bluetooth étanche IPX6', 'Enceinte nomade tissu acoustique résistante aux éclaboussures avec mousqueton et basses riches.', 'Emportez votre musique à la plage de Grand-Bassam, Assinie, en pique-nique ou à la maison. Habillée d’un tissu acoustique résistant et certifiée étanche IPX6 contre les éclaboussures et la pluie, cette enceinte compacte délivre un son puissant aux basses surprenantes. Bluetooth 5.3 stable, port carte micro-SD, micro intégré appels mains libres, autonomie 10 h et mousqueton de fixation inclus.', 19500, 19000, 6100, 8600, TRUE, 'Mini enceinte Bluetooth étanche IPX6 basses profondes', 'Enceinte portable sans fil résistante à l’eau avec mousqueton et autonomie 10 h. Livraison 24h Abidjan.'),
  ('automobile-et-loisirs', 'IVM-AL-015', 'ecouteurs-bluetooth', 'Écouteurs Bluetooth 5.3 boîtier LED', 'Écouteurs sans fil intra-auriculaires ergonomiques, affichage batterie LED et autonomie 24 h.', 'Profitez d’un son net et équilibré pour vos appels, podcasts et playlists quotidiennes. Appairage instantané dès l’ouverture du boîtier (compatible iPhone et Android), commandes tactiles intuitives (pause, piste, volume, appel) et maintien confortable idéal pour les trajets ou le sport. Le boîtier compact avec affichage LED du niveau de charge offre jusqu’à 24 heures d’écoute cumulée.', 14000, 13000, 4200, 6000, FALSE, 'Écouteurs sans fil Bluetooth 5.3 avec boîtier LED', 'Écouteurs intra-auriculaires Bluetooth autonomie 24 h avec écran LED. Paiement en FCFA à la réception.'),
  ('automobile-et-loisirs', 'IVM-AL-028', 'aspirateur-voiture-sans-fil', 'Aspirateur portable sans fil haute puissance', 'Mini aspirateur voiture et maison rechargeable USB-C avec filtre HEPA lavable et 3 embouts.', 'Éliminez instantanément poussière, sable, miettes et poils dans les sièges, tapis et recoins de votre voiture comme sur vos canapés ou claviers. Léger et compact pour se ranger dans la boîte à gants ou la portière, il associe une aspiration puissante, un bac transparent facile à vider, un filtre HEPA lavable réutilisable et 3 embouts (suceur long, brosse douce et souffleur).', 18000, 18000, 6200, 9000, TRUE, 'Aspirateur voiture portable sans fil USB-C filtre HEPA', 'Mini aspirateur puissant sans fil avec 3 embouts pour auto et maison. Livraison 24h Abidjan (COD).'),
  ('automobile-et-loisirs', 'IVM-AL-029', 'gonfleur-pneu-portable-digital', 'Compresseur gonfleur digital portable USB', 'Gonfleur sans fil intelligent avec écran PSI/BAR, arrêt automatique et lampe LED de secours.', 'Roulez l’esprit tranquille sur tous vos trajets. Ce mini compresseur sans fil mesure la pression en temps réel sur son écran numérique et s’arrête automatiquement dès que la pression cible est atteinte. 4 modes préréglés (voiture, moto, vélo, ballon) avec embouts inclus, lampe torche LED intégrée pour les urgences nocturnes et batterie rechargeable USB-C.', 24500, 24500, 9200, 12900, FALSE, 'Gonfleur de pneu portable digital sans fil auto/moto', 'Compresseur sans fil arrêt automatique PSI/BAR et lampe LED secours. Paiement à la livraison CI.'),
  ('automobile-et-loisirs', 'IVM-AL-030', 'organisateur-coffre-voiture', 'Organisateur de coffre pliable imperméable', 'Bac de rangement robuste Oxford 600D à 3 compartiments modulables, poches filets et poignées.', 'Fini les courses, bidons, câbles et accessoires qui roulent dans le coffre à chaque virage. Conçu en tissu Oxford 600D épais, imperméable et lavable avec parois rigidifiées, cet organisateur offre 3 grands compartiments modulables, 4 poches latérales en filet et 2 poignées renforcées. Se replie à plat en quelques secondes grâce à ses clips latéraux lorsqu’il n’est pas utilisé.', 14500, 14500, 4900, 7300, FALSE, 'Organisateur de coffre voiture pliable Oxford 600D', 'Caisse de rangement coffre imperméable 3 compartiments pour voiture et SUV. Livraison Abidjan 24h.')
) AS v(
  cat_slug, sku, slug, name, short_desc, full_desc,
  sale_price, suggested_price, purchase_cost, landed_cost,
  is_featured, seo_title, seo_desc
)
JOIN cats c ON c.slug = v.cat_slug
ON CONFLICT (slug) DO UPDATE SET
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  short_description = EXCLUDED.short_description,
  description = EXCLUDED.description,
  sale_price_xof = EXCLUDED.sale_price_xof,
  suggested_sale_price_xof = EXCLUDED.suggested_sale_price_xof,
  purchase_cost_xof = EXCLUDED.purchase_cost_xof,
  landed_cost_xof = EXCLUDED.landed_cost_xof,
  compare_at_price_xof = NULL,
  status = 'published',
  is_featured = EXCLUDED.is_featured,
  is_active = TRUE,
  seo_title = EXCLUDED.seo_title,
  seo_description = EXCLUDED.seo_description,
  updated_at = NOW();

-- Images principales (display_order = 0) : mise à jour idempotente puis insertion si absente
WITH img_data(slug, image_url, alt_text) AS (VALUES
  ('hachoir-manuel-multifonction', '/src/assets/images/products/hachoir-manuel-multifonction.jpg', 'Hachoir manuel multifonction'),
  ('organisateur-evier', '/src/assets/images/products/organisateur-evier.jpg', 'Organisateur d''évier inox & bambou'),
  ('distributeur-huile', '/src/assets/images/products/distributeur-huile.jpg', 'Distributeur d''huile en verre doseur'),
  ('balance-de-cuisine-digitale', '/src/assets/images/products/balance-de-cuisine-digitale.jpg', 'Balance de cuisine digitale inox'),
  ('set-boites-hermetiques-cuisine', '/src/assets/images/products/set-boites-hermetiques-cuisine.jpg', 'Set de 6 boîtes hermétiques empilables'),
  ('blender-portable-usb', '/src/assets/images/products/blender-portable-usb.jpg', 'Mini blender portable rechargeable USB-C'),
  ('trepied-bluetooth', '/src/assets/images/products/trepied-bluetooth.jpg', 'Trépied Bluetooth extensible 170 cm'),
  ('mini-ring-light', '/src/assets/images/products/mini-ring-light.jpg', 'Ring light LED pro 26 cm sur trépied'),
  ('support-telephone-automobile', '/src/assets/images/products/support-telephone-automobile.jpg', 'Support téléphone magnétique auto'),
  ('micro-cravate-sans-fil', '/src/assets/images/products/micro-cravate-sans-fil.jpg', 'Micro-cravate sans fil double + boîtier'),
  ('batterie-externe-20000mah', '/src/assets/images/products/batterie-externe-20000mah.jpg', 'Batterie externe 20 000 mAh charge rapide'),
  ('support-bureau-pliable-alu', '/src/assets/images/products/support-bureau-pliable-alu.jpg', 'Support pliable bureau en aluminium'),
  ('lampe-led-rechargeable', '/src/assets/images/products/lampe-led-rechargeable.jpg', 'Lampe de bureau LED rechargeable tactile'),
  ('lampe-solaire-avec-detecteur', '/src/assets/images/products/lampe-solaire-avec-detecteur.jpg', 'Projecteur solaire mural IP65 avec détecteur'),
  ('mini-ventilateur-rechargeable', '/src/assets/images/products/mini-ventilateur-rechargeable.jpg', 'Mini ventilateur de table rechargeable USB-C'),
  ('humidificateur-diffuseur-arome', '/src/assets/images/products/humidificateur-diffuseur-arome.jpg', 'Diffuseur d''arômes & humidificateur LED'),
  ('veilleuse-detecteur-mouvement', '/src/assets/images/products/veilleuse-detecteur-mouvement.jpg', 'Lot de 2 veilleuses LED magnétiques capteur'),
  ('lanterne-camping-solaire', '/src/assets/images/products/lanterne-camping-solaire.jpg', 'Lanterne LED solaire & powerbank secours'),
  ('rasoir-anti-bouloches-electrique', '/src/assets/images/products/rasoir-anti-bouloches-electrique.jpg', 'Rasoir anti-bouloches électrique USB'),
  ('organisateur-de-maquillage', '/src/assets/images/products/organisateur-de-maquillage.jpg', 'Organisateur de maquillage acrylique rotatif'),
  ('sac-a-main-feminin', '/src/assets/images/products/sac-a-main-feminin.jpg', 'Sac à main structuré finition grainée'),
  ('miroir-maquillage-led-tactile', '/src/assets/images/products/miroir-maquillage-led-tactile.jpg', 'Miroir de maquillage LED tactile triple face'),
  ('brosse-lissante-ionique', '/src/assets/images/products/brosse-lissante-ionique.jpg', 'Brosse lissante chauffante ionique céramique'),
  ('trousse-voyage-cosmetiques', '/src/assets/images/products/trousse-voyage-cosmetiques.jpg', 'Trousse de voyage cosmétiques 180°'),
  ('kit-de-nettoyage-automobile', '/src/assets/images/products/kit-de-nettoyage-automobile.jpg', 'Kit nettoyage automobile 12 pièces'),
  ('mini-enceinte-bluetooth', '/src/assets/images/products/mini-enceinte-bluetooth.jpg', 'Mini enceinte Bluetooth étanche IPX6'),
  ('ecouteurs-bluetooth', '/src/assets/images/products/ecouteurs-bluetooth.jpg', 'Écouteurs Bluetooth 5.3 boîtier LED'),
  ('aspirateur-voiture-sans-fil', '/src/assets/images/products/aspirateur-voiture-sans-fil.jpg', 'Aspirateur portable sans fil haute puissance'),
  ('gonfleur-pneu-portable-digital', '/src/assets/images/products/gonfleur-pneu-portable-digital.jpg', 'Compresseur gonfleur digital portable USB'),
  ('organisateur-coffre-voiture', '/src/assets/images/products/organisateur-coffre-voiture.jpg', 'Organisateur de coffre pliable imperméable')
)
UPDATE product_images pi
SET image_url = d.image_url, alt_text = d.alt_text
FROM products p
JOIN img_data d ON d.slug = p.slug
WHERE pi.product_id = p.id AND pi.display_order = 0;

WITH img_data(slug, image_url, alt_text) AS (VALUES
  ('hachoir-manuel-multifonction', '/src/assets/images/products/hachoir-manuel-multifonction.jpg', 'Hachoir manuel multifonction'),
  ('organisateur-evier', '/src/assets/images/products/organisateur-evier.jpg', 'Organisateur d''évier inox & bambou'),
  ('distributeur-huile', '/src/assets/images/products/distributeur-huile.jpg', 'Distributeur d''huile en verre doseur'),
  ('balance-de-cuisine-digitale', '/src/assets/images/products/balance-de-cuisine-digitale.jpg', 'Balance de cuisine digitale inox'),
  ('set-boites-hermetiques-cuisine', '/src/assets/images/products/set-boites-hermetiques-cuisine.jpg', 'Set de 6 boîtes hermétiques empilables'),
  ('blender-portable-usb', '/src/assets/images/products/blender-portable-usb.jpg', 'Mini blender portable rechargeable USB-C'),
  ('trepied-bluetooth', '/src/assets/images/products/trepied-bluetooth.jpg', 'Trépied Bluetooth extensible 170 cm'),
  ('mini-ring-light', '/src/assets/images/products/mini-ring-light.jpg', 'Ring light LED pro 26 cm sur trépied'),
  ('support-telephone-automobile', '/src/assets/images/products/support-telephone-automobile.jpg', 'Support téléphone magnétique auto'),
  ('micro-cravate-sans-fil', '/src/assets/images/products/micro-cravate-sans-fil.jpg', 'Micro-cravate sans fil double + boîtier'),
  ('batterie-externe-20000mah', '/src/assets/images/products/batterie-externe-20000mah.jpg', 'Batterie externe 20 000 mAh charge rapide'),
  ('support-bureau-pliable-alu', '/src/assets/images/products/support-bureau-pliable-alu.jpg', 'Support pliable bureau en aluminium'),
  ('lampe-led-rechargeable', '/src/assets/images/products/lampe-led-rechargeable.jpg', 'Lampe de bureau LED rechargeable tactile'),
  ('lampe-solaire-avec-detecteur', '/src/assets/images/products/lampe-solaire-avec-detecteur.jpg', 'Projecteur solaire mural IP65 avec détecteur'),
  ('mini-ventilateur-rechargeable', '/src/assets/images/products/mini-ventilateur-rechargeable.jpg', 'Mini ventilateur de table rechargeable USB-C'),
  ('humidificateur-diffuseur-arome', '/src/assets/images/products/humidificateur-diffuseur-arome.jpg', 'Diffuseur d''arômes & humidificateur LED'),
  ('veilleuse-detecteur-mouvement', '/src/assets/images/products/veilleuse-detecteur-mouvement.jpg', 'Lot de 2 veilleuses LED magnétiques capteur'),
  ('lanterne-camping-solaire', '/src/assets/images/products/lanterne-camping-solaire.jpg', 'Lanterne LED solaire & powerbank secours'),
  ('rasoir-anti-bouloches-electrique', '/src/assets/images/products/rasoir-anti-bouloches-electrique.jpg', 'Rasoir anti-bouloches électrique USB'),
  ('organisateur-de-maquillage', '/src/assets/images/products/organisateur-de-maquillage.jpg', 'Organisateur de maquillage acrylique rotatif'),
  ('sac-a-main-feminin', '/src/assets/images/products/sac-a-main-feminin.jpg', 'Sac à main structuré finition grainée'),
  ('miroir-maquillage-led-tactile', '/src/assets/images/products/miroir-maquillage-led-tactile.jpg', 'Miroir de maquillage LED tactile triple face'),
  ('brosse-lissante-ionique', '/src/assets/images/products/brosse-lissante-ionique.jpg', 'Brosse lissante chauffante ionique céramique'),
  ('trousse-voyage-cosmetiques', '/src/assets/images/products/trousse-voyage-cosmetiques.jpg', 'Trousse de voyage cosmétiques 180°'),
  ('kit-de-nettoyage-automobile', '/src/assets/images/products/kit-de-nettoyage-automobile.jpg', 'Kit nettoyage automobile 12 pièces'),
  ('mini-enceinte-bluetooth', '/src/assets/images/products/mini-enceinte-bluetooth.jpg', 'Mini enceinte Bluetooth étanche IPX6'),
  ('ecouteurs-bluetooth', '/src/assets/images/products/ecouteurs-bluetooth.jpg', 'Écouteurs Bluetooth 5.3 boîtier LED'),
  ('aspirateur-voiture-sans-fil', '/src/assets/images/products/aspirateur-voiture-sans-fil.jpg', 'Aspirateur portable sans fil haute puissance'),
  ('gonfleur-pneu-portable-digital', '/src/assets/images/products/gonfleur-pneu-portable-digital.jpg', 'Compresseur gonfleur digital portable USB'),
  ('organisateur-coffre-voiture', '/src/assets/images/products/organisateur-coffre-voiture.jpg', 'Organisateur de coffre pliable imperméable')
)
INSERT INTO product_images (product_id, image_url, alt_text, display_order)
SELECT p.id, d.image_url, d.alt_text, 0
FROM products p
JOIN img_data d ON d.slug = p.slug
WHERE NOT EXISTS (
  SELECT 1 FROM product_images pi WHERE pi.product_id = p.id AND pi.display_order = 0
);

-- Stock initial par produit (préserve les stocks supérieurs déjà en place)
WITH inv_data(slug, qty) AS (VALUES
  ('hachoir-manuel-multifonction', 24),
  ('organisateur-evier', 18),
  ('distributeur-huile', 30),
  ('balance-de-cuisine-digitale', 22),
  ('set-boites-hermetiques-cuisine', 15),
  ('blender-portable-usb', 20),
  ('trepied-bluetooth', 25),
  ('mini-ring-light', 19),
  ('support-telephone-automobile', 35),
  ('micro-cravate-sans-fil', 16),
  ('batterie-externe-20000mah', 28),
  ('support-bureau-pliable-alu', 32),
  ('lampe-led-rechargeable', 21),
  ('lampe-solaire-avec-detecteur', 26),
  ('mini-ventilateur-rechargeable', 29),
  ('humidificateur-diffuseur-arome', 17),
  ('veilleuse-detecteur-mouvement', 34),
  ('lanterne-camping-solaire', 23),
  ('rasoir-anti-bouloches-electrique', 24),
  ('organisateur-de-maquillage', 19),
  ('sac-a-main-feminin', 14),
  ('miroir-maquillage-led-tactile', 18),
  ('brosse-lissante-ionique', 16),
  ('trousse-voyage-cosmetiques', 27),
  ('kit-de-nettoyage-automobile', 22),
  ('mini-enceinte-bluetooth', 25),
  ('ecouteurs-bluetooth', 31),
  ('aspirateur-voiture-sans-fil', 17),
  ('gonfleur-pneu-portable-digital', 12),
  ('organisateur-coffre-voiture', 20)
)
INSERT INTO inventory (product_id, quantity_on_hand, quantity_reserved, low_stock_threshold)
SELECT p.id, d.qty, 0, 5
FROM products p
JOIN inv_data d ON d.slug = p.slug
ON CONFLICT (product_id) WHERE variant_id IS NULL DO UPDATE SET
  quantity_on_hand = GREATEST(inventory.quantity_on_hand, EXCLUDED.quantity_on_hand),
  updated_at = NOW();

-- 10 promotions actives (2 par catégorie, remises fixes entières en FCFA, +120 jours)
WITH promo_data(slug, promo_name, discount_xof) AS (VALUES
  ('hachoir-manuel-multifonction', 'Offre Cuisine', 3000),
  ('distributeur-huile', 'Pack malin', 2000),
  ('mini-ring-light', 'Spécial Créateurs', 3500),
  ('micro-cravate-sans-fil', 'Studio Mobile', 3500),
  ('lampe-solaire-avec-detecteur', 'Énergie Solaire', 3500),
  ('mini-ventilateur-rechargeable', 'Fraîcheur Abidjan', 2500),
  ('organisateur-de-maquillage', 'Beauté Chic', 3500),
  ('brosse-lissante-ionique', 'Soin Coiffure', 4000),
  ('mini-enceinte-bluetooth', 'Son Nomade', 3500),
  ('ecouteurs-bluetooth', 'Best-seller', 2500)
)
UPDATE promotions pr
SET discount_type = 'fixed_xof',
    discount_value = d.discount_xof,
    start_date = NOW() - INTERVAL '1 day',
    end_date = NOW() + INTERVAL '120 days',
    is_active = TRUE
FROM products p
JOIN promo_data d ON d.slug = p.slug
WHERE pr.product_id = p.id AND pr.name = d.promo_name;

WITH promo_data(slug, promo_name, discount_xof) AS (VALUES
  ('hachoir-manuel-multifonction', 'Offre Cuisine', 3000),
  ('distributeur-huile', 'Pack malin', 2000),
  ('mini-ring-light', 'Spécial Créateurs', 3500),
  ('micro-cravate-sans-fil', 'Studio Mobile', 3500),
  ('lampe-solaire-avec-detecteur', 'Énergie Solaire', 3500),
  ('mini-ventilateur-rechargeable', 'Fraîcheur Abidjan', 2500),
  ('organisateur-de-maquillage', 'Beauté Chic', 3500),
  ('brosse-lissante-ionique', 'Soin Coiffure', 4000),
  ('mini-enceinte-bluetooth', 'Son Nomade', 3500),
  ('ecouteurs-bluetooth', 'Best-seller', 2500)
)
INSERT INTO promotions (name, product_id, discount_type, discount_value, start_date, end_date, is_active)
SELECT d.promo_name, p.id, 'fixed_xof', d.discount_xof, NOW() - INTERVAL '1 day', NOW() + INTERVAL '120 days', TRUE
FROM products p
JOIN promo_data d ON d.slug = p.slug
WHERE NOT EXISTS (
  SELECT 1 FROM promotions pr WHERE pr.product_id = p.id AND pr.name = d.promo_name
);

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
