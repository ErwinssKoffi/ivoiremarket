import fs from 'node:fs';
import path from 'node:path';

export interface SeedProduct {
  categorySlug: string;
  sku: string;
  slug: string;
  name: string;
  shortDescription: string;
  description: string;
  /** Prix de vente de base en FCFA (avant promotion active éventuelle). */
  salePriceXof: number;
  suggestedSalePriceXof: number;
  purchaseCostXof: number;
  landedCostXof: number;
  isFeatured: boolean;
  initialStock: number;
  /** Promotion active optionnelle (remise fixe entière en FCFA calculée côté serveur). */
  promo?: {
    name: string;
    discountXof: number;
  };
  /** Image studio dédiée générée dans src/assets/images/products/<slug>.jpg (repli catégorie si non générée). */
  imageSlug: string;
  seoTitle: string;
  seoDescription: string;
}

export const CATEGORY_FALLBACK_IMAGES: Record<string, string> = {
  'maison-et-cuisine': '/src/assets/images/cat_maison_cuisine_1796663550695.jpg',
  'telephonie-et-creation-de-contenu': '/src/assets/images/cat_telephonie_contenu_1796663551700.jpg',
  'eclairage-et-confort': '/src/assets/images/cat_eclairage_confort_1796663552108.jpg',
  'beaute-et-accessoires': '/src/assets/images/cat_beaute_accessoires_1796663552840.jpg',
  'automobile-et-loisirs': '/src/assets/images/cat_auto_loisirs_1796663553999.jpg',
};

/**
 * Résout l'URL publique de l'image produit : utilise la photo studio dédiée si elle existe
 * sur disque, sinon bascule proprement sur le visuel haute résolution de la catégorie.
 */
export function resolveProductImageUrl(imageSlug: string, categorySlug: string): string {
  const relPath = `src/assets/images/products/${imageSlug}.jpg`;
  const absPath = path.resolve(process.cwd(), relPath);
  if (fs.existsSync(absPath)) {
    return `/${relPath}`;
  }
  return CATEGORY_FALLBACK_IMAGES[categorySlug] || '/src/assets/images/hero_abidjan_marketplace_1796663550558.jpg';
}

/**
 * Catalogue complet : 30 produits (6 par catégorie × 5 catégories).
 * 10 produits vedettes (2 par catégorie) et 10 promotions actives (2 par catégorie).
 * Prix entiers en FCFA (XOF) alignés sur le marché ivoirien (COD).
 */
export const INITIAL_PRODUCTS: SeedProduct[] = [
  // =========================================================================
  // 1. MAISON ET CUISINE (6 produits)
  // =========================================================================
  {
    categorySlug: 'maison-et-cuisine',
    sku: 'IVM-MC-001',
    slug: 'hachoir-manuel-multifonction',
    name: 'Hachoir manuel multifonction',
    shortDescription: 'Hachoir rapide à 3 lames acier inoxydable pour oignons, tomates, piments, herbes et épices sans électricité.',
    description:
      'Préparez vos sauces, marinades et légumes en quelques secondes sans brancher d’appareil. Ce hachoir manuel à cordon renforcé est équipé de 3 lames courbées en acier inoxydable haute résistance et d’un bol transparent épais de 900 ml avec base antidérapante. Idéal pour hacher oignons, ail, gingembre, tomates ou persil, même en cas de coupure de courant. Démontage complet pour un rinçage rapide. Contrôlé avant expédition et vérifiable devant le livreur.',
    salePriceXof: 15000,
    suggestedSalePriceXof: 12000,
    purchaseCostXof: 4200,
    landedCostXof: 5900,
    isFeatured: true,
    initialStock: 24,
    promo: { name: 'Offre Cuisine', discountXof: 3000 }, // 12 000 FCFA
    imageSlug: 'hachoir-manuel-multifonction',
    seoTitle: 'Hachoir manuel multifonction inox 900 ml',
    seoDescription: 'Hachoir manuel 3 lames inox sans électricité pour légumes et épices. Livraison 24h Abidjan, paiement à la livraison.',
  },
  {
    categorySlug: 'maison-et-cuisine',
    sku: 'IVM-MC-002',
    slug: 'organisateur-evier',
    name: "Organisateur d'évier inox & bambou",
    shortDescription: 'Support drainant en acier inoxydable et bambou naturel pour éponge, brosse et liquide vaisselle.',
    description:
      'Gardez le bord de votre évier toujours sec, propre et ordonné. Conçu en acier inoxydable anti-corrosion associé à une touche chaleureuse de bambou naturel, cet organisateur intègre un plateau récupérateur d’eau amovible qui évite les traces d’humidité sur le plan de travail. Il accueille simultanément votre flacon de liquide vaisselle, deux éponges, une brosse et un torchon sur sa barre latérale.',
    salePriceXof: 10000,
    suggestedSalePriceXof: 10000,
    purchaseCostXof: 3400,
    landedCostXof: 4800,
    isFeatured: false,
    initialStock: 18,
    imageSlug: 'organisateur-evier',
    seoTitle: "Organisateur d'évier inox et bambou anti-rouille",
    seoDescription: "Range-éponge et porte-savon drainant en inox et bambou pour cuisine moderne. Paiement en FCFA à la réception.",
  },
  {
    categorySlug: 'maison-et-cuisine',
    sku: 'IVM-MC-003',
    slug: 'distributeur-huile',
    name: "Distributeur d'huile en verre doseur",
    shortDescription: 'Flacon en verre borosilicate 500 ml avec bec verseur inox automatique anti-goutte et graduations.',
    description:
      'Dosez avec précision votre huile d’olive, huile végétale, vinaigre ou sauce soja sans jamais salir votre plan de travail. Fabriqué en verre borosilicate épais résistant à la chaleur, ce distributeur de 500 ml dispose d’un bouchon à ouverture automatique par gravité qui s’ouvre dès l’inclinaison et se referme hermétiquement contre la poussière et les insectes. Graduations claires gravées sur le flacon.',
    salePriceXof: 11500,
    suggestedSalePriceXof: 10000,
    purchaseCostXof: 3100,
    landedCostXof: 4500,
    isFeatured: false,
    initialStock: 30,
    promo: { name: 'Pack malin', discountXof: 2000 }, // 9 500 FCFA
    imageSlug: 'distributeur-huile',
    seoTitle: "Distributeur d'huile en verre anti-goutte 500 ml",
    seoDescription: "Bouteille d'huile verre borosilicate avec bec verseur inox anti-goutte. Livraison rapide Côte d'Ivoire.",
  },
  {
    categorySlug: 'maison-et-cuisine',
    sku: 'IVM-MC-016',
    slug: 'balance-de-cuisine-digitale',
    name: 'Balance de cuisine digitale inox',
    shortDescription: 'Balance électronique ultra-fine en inox, précision 1 g jusqu’à 5 kg, fonction tare et écran LCD.',
    description:
      'Réussissez vos pâtisseries, portions alimentaires et recettes familiales au gramme près. Son plateau large en acier inoxydable brossé se nettoie d’un seul coup d’éponge. Écran LCD rétroéclairé très lisible, conversion instantanée (g / kg / ml / oz), fonction tare pour peser directement dans votre bol et arrêt automatique pour économiser les piles (incluses).',
    salePriceXof: 8500,
    suggestedSalePriceXof: 8500,
    purchaseCostXof: 2800,
    landedCostXof: 4000,
    isFeatured: false,
    initialStock: 22,
    imageSlug: 'balance-de-cuisine-digitale',
    seoTitle: 'Balance de cuisine digitale inox 5 kg (1 g)',
    seoDescription: 'Balance électronique précise de 1 g à 5 kg avec écran LCD et fonction tare. Paiement à la livraison Abidjan.',
  },
  {
    categorySlug: 'maison-et-cuisine',
    sku: 'IVM-MC-017',
    slug: 'set-boites-hermetiques-cuisine',
    name: 'Set de 6 boîtes hermétiques empilables',
    shortDescription: 'Lot de 6 bocaux transparents sans BPA à joint silicone étanche contre l’humidité et les insectes.',
    description:
      'Protégez durablement vos provisions (riz, pâtes, sucre, farine, attiéké sec, café, céréales) sous le climat humide ivoirien. Ce coffret coordonné de 6 boîtes empilables de contenances variées (de 500 ml à 2 L) est doté de couvercles à clips verrouillables et joints en silicone alimentaire 100 % hermétiques. Plastique transparent sans BPA offrant une vue immédiate sur le contenu de vos placards.',
    salePriceXof: 16500,
    suggestedSalePriceXof: 16500,
    purchaseCostXof: 5900,
    landedCostXof: 8600,
    isFeatured: true,
    initialStock: 15,
    imageSlug: 'set-boites-hermetiques-cuisine',
    seoTitle: 'Set de 6 boîtes hermétiques empilables sans BPA',
    seoDescription: 'Lot de 6 boîtes de conservation cuisine avec joint silicone anti-humidité. Livraison 24h Abidjan.',
  },
  {
    categorySlug: 'maison-et-cuisine',
    sku: 'IVM-MC-018',
    slug: 'blender-portable-usb',
    name: 'Mini blender portable rechargeable USB-C',
    shortDescription: 'Mixeur nomade sans fil 420 ml à 6 lames inox pour smoothies, jus frais et milkshakes.',
    description:
      'Emportez vos smoothies frais au bureau, à la salle de sport ou en voyage. Équipé d’un moteur puissant à 6 lames en acier inoxydable et d’une batterie rechargeable USB-C offrant jusqu’à 12 préparations par charge, ce mini blender sans fil mixe facilement mangue, ananas, banane, papaye ou glaçons pilés en 40 secondes. Sécurité magnétique intégrée et dragonne en silicone antidérapante.',
    salePriceXof: 14500,
    suggestedSalePriceXof: 14500,
    purchaseCostXof: 4900,
    landedCostXof: 7100,
    isFeatured: false,
    initialStock: 20,
    imageSlug: 'blender-portable-usb',
    seoTitle: 'Mini blender portable sans fil USB-C 6 lames',
    seoDescription: 'Blender nomade rechargeable 420 ml pour jus et smoothies frais. Paiement espèces à la livraison.',
  },

  // =========================================================================
  // 2. TÉLÉPHONIE ET CRÉATION DE CONTENU (6 produits)
  // =========================================================================
  {
    categorySlug: 'telephonie-et-creation-de-contenu',
    sku: 'IVM-TC-004',
    slug: 'trepied-bluetooth',
    name: 'Trépied Bluetooth extensible 170 cm',
    shortDescription: 'Trépied perche selfie stable en aluminium avec télécommande Bluetooth amovible et rotation 360°.',
    description:
      'Réalisez des vidéos TikTok, Reels, lives professionnels et photos de groupe parfaitement stables. Sa tige télescopique en alliage d’aluminium s’étend jusqu’à 170 cm tout en restant compacte (30 cm replié) pour se glisser dans un sac. Base trépied renforcée anti-bascule, pince universelle compatible Android & iPhone (orientation portrait ou paysage 360°) et déclencheur Bluetooth détachable portée 10 m.',
    salePriceXof: 12000,
    suggestedSalePriceXof: 12000,
    purchaseCostXof: 4100,
    landedCostXof: 5900,
    isFeatured: true,
    initialStock: 25,
    imageSlug: 'trepied-bluetooth',
    seoTitle: 'Trépied smartphone Bluetooth extensible 170 cm',
    seoDescription: 'Trépied stable aluminium avec télécommande Bluetooth sans fil pour iPhone et Android. Livraison 24h Abidjan.',
  },
  {
    categorySlug: 'telephonie-et-creation-de-contenu',
    sku: 'IVM-TC-005',
    slug: 'mini-ring-light',
    name: 'Ring light LED pro 26 cm sur trépied',
    shortDescription: 'Anneau lumineux LED 26 cm réglable 3 températures (chaud, neutre, froid) avec support smartphone.',
    description:
      'Sublimez votre éclairage pour vos vidéos, visioconférences, tutoriels maquillage et présentations produits. Cet anneau LED 26 cm offre 3 ambiances lumineuses (3000K à 6000K) et 10 niveaux d’intensité pilotés par télécommande intégrée sur le câble USB. Livré avec trépied de table stable, rotule orientable et bras flexible central compatible avec tous les smartphones. Alimentation USB sur secteur, PC ou powerbank.',
    salePriceXof: 17500,
    suggestedSalePriceXof: 15000,
    purchaseCostXof: 5200,
    landedCostXof: 7600,
    isFeatured: true,
    initialStock: 19,
    promo: { name: 'Spécial Créateurs', discountXof: 3500 }, // 14 000 FCFA
    imageSlug: 'mini-ring-light',
    seoTitle: 'Ring light LED 26 cm sur trépied pour smartphone',
    seoDescription: 'Anneau lumineux LED 3 teintes 10 intensités pour vidéos, lives et maquillage. Paiement à la livraison CI.',
  },
  {
    categorySlug: 'telephonie-et-creation-de-contenu',
    sku: 'IVM-TC-006',
    slug: 'support-telephone-automobile',
    name: 'Support téléphone magnétique auto',
    shortDescription: 'Fixation magnétique renforcée aimants N52 en aluminium pour tableau de bord ou grille d’aération.',
    description:
      'Gardez votre GPS bien en vue et conduisez en toute sécurité sur les routes d’Abidjan et de l’intérieur. Doté de 6 aimants néodyme N52 haute puissance, ce support compact en alliage d’aluminium anodisé maintient fermement votre téléphone même sur chaussée irrégulière, sans perturber le signal réseau. Rotule 360° manipulable d’une seule main, fourni avec 2 plaques métalliques ultra-fines.',
    salePriceXof: 7500,
    suggestedSalePriceXof: 7500,
    purchaseCostXof: 2300,
    landedCostXof: 3400,
    isFeatured: false,
    initialStock: 35,
    imageSlug: 'support-telephone-automobile',
    seoTitle: 'Support téléphone magnétique voiture aimants N52',
    seoDescription: 'Support auto magnétique rotation 360° ultra stable pour tous smartphones. Livraison rapide Abidjan.',
  },
  {
    categorySlug: 'telephonie-et-creation-de-contenu',
    sku: 'IVM-TC-019',
    slug: 'micro-cravate-sans-fil',
    name: 'Micro-cravate sans fil double + boîtier',
    shortDescription: 'Kit 2 micros sans fil plug-and-play avec réduction de bruit active, bonnette anti-vent et boîtier de charge.',
    description:
      'Enregistrez une voix claire et professionnelle en intérieur comme en extérieur, seul ou en interview à deux. Aucune application ni Bluetooth requis : branchez simplement le mini-récepteur sur votre smartphone et commencez à filmer. Puce de réduction de bruit intelligente, portée stable jusqu’à 20 m, bonnettes fourrure anti-vent incluses et boîtier de charge compact offrant jusqu’à 18 heures d’autonomie cumulée.',
    salePriceXof: 19500,
    suggestedSalePriceXof: 16000,
    purchaseCostXof: 5900,
    landedCostXof: 8400,
    isFeatured: false,
    initialStock: 16,
    promo: { name: 'Studio Mobile', discountXof: 3500 }, // 16 000 FCFA
    imageSlug: 'micro-cravate-sans-fil',
    seoTitle: 'Micro-cravate sans fil double pour smartphone',
    seoDescription: 'Kit 2 micros cravate sans fil réduction de bruit avec boîtier de charge. Paiement en FCFA à la réception.',
  },
  {
    categorySlug: 'telephonie-et-creation-de-contenu',
    sku: 'IVM-TC-020',
    slug: 'batterie-externe-20000mah',
    name: 'Batterie externe 20 000 mAh charge rapide',
    shortDescription: 'Powerbank 22,5W PD/QC avec écran digital %, 3 sorties USB/USB-C et protection multi-sécurité.',
    description:
      'Ne tombez plus jamais à court de batterie lors de vos journées chargées, voyages ou coupures d’électricité. Cette batterie externe de 20 000 mAh permet jusqu’à 4 recharges complètes de smartphone grâce à sa charge rapide 22,5W (USB-C Power Delivery + double USB-A). Afficheur numérique LED précis du pourcentage restant et protection contre la surchauffe et les surtensions.',
    salePriceXof: 18500,
    suggestedSalePriceXof: 18500,
    purchaseCostXof: 6800,
    landedCostXof: 9800,
    isFeatured: false,
    initialStock: 28,
    imageSlug: 'batterie-externe-20000mah',
    seoTitle: 'Batterie externe 20 000 mAh charge rapide 22,5W',
    seoDescription: 'Powerbank haute capacité 20 000 mAh avec affichage LED et charge rapide USB-C. Livraison 24h Abidjan.',
  },
  {
    categorySlug: 'telephonie-et-creation-de-contenu',
    sku: 'IVM-TC-021',
    slug: 'support-bureau-pliable-alu',
    name: 'Support pliable bureau en aluminium',
    shortDescription: 'Support articulé double charnière en aluminium anodisé pour smartphone et tablette jusqu’à 11".',
    description:
      'Libérez vos mains au bureau, en visioconférence, en cuisine ou pour suivre vos séries avec un angle de vue ergonomique qui soulage la nuque. Usiné en aluminium anodisé robuste avec double charnière ferme et coussinets en silicone anti-rayures. Laisse libre l’accès au port de charge et se replie complètement à plat pour le transport.',
    salePriceXof: 6500,
    suggestedSalePriceXof: 6500,
    purchaseCostXof: 1900,
    landedCostXof: 2900,
    isFeatured: false,
    initialStock: 32,
    imageSlug: 'support-bureau-pliable-alu',
    seoTitle: 'Support téléphone et tablette pliable aluminium',
    seoDescription: 'Support de bureau élégant en aluminium inclinable pour smartphone et tablette. Paiement à la livraison.',
  },

  // =========================================================================
  // 3. ÉCLAIRAGE ET CONFORT (6 produits)
  // =========================================================================
  {
    categorySlug: 'eclairage-et-confort',
    sku: 'IVM-EC-007',
    slug: 'lampe-led-rechargeable',
    name: 'Lampe de bureau LED rechargeable tactile',
    shortDescription: 'Lampe sans fil pliable 3 températures d’éclairage, variateur tactile et autonomie jusqu’à 12 h.',
    description:
      'Travaillez, étudiez ou lisez confortablement même en cas de délestage. Sa rampe LED anti-scintillement protège les yeux de la fatigue visuelle et propose 3 teintes (blanc froid travail, lumière neutre, blanc chaud lecture) avec réglage progressif tactile. Batterie lithium intégrée rechargeable par USB-C offrant jusqu’à 12 heures d’autonomie en mode doux. Bras orientable à 180°.',
    salePriceXof: 15000,
    suggestedSalePriceXof: 15000,
    purchaseCostXof: 5100,
    landedCostXof: 7300,
    isFeatured: true,
    initialStock: 21,
    imageSlug: 'lampe-led-rechargeable',
    seoTitle: 'Lampe de bureau LED rechargeable sans fil tactile',
    seoDescription: 'Lampe LED rechargeable anti-coupure 3 teintes avec variateur tactile. Livraison 24h Abidjan (COD).',
  },
  {
    categorySlug: 'eclairage-et-confort',
    sku: 'IVM-EC-008',
    slug: 'lampe-solaire-avec-detecteur',
    name: 'Projecteur solaire mural IP65 avec détecteur',
    shortDescription: 'Éclairage extérieur solaire étanche IP65 haute luminosité avec capteur de mouvement grand angle.',
    description:
      'Sécurisez votre cour, portail, terrasse ou balcon sans tirer aucun câble électrique ni augmenter votre facture CIE. Son panneau solaire monocristallin recharge automatiquement la batterie durant la journée. Dès la tombée de la nuit, le détecteur PIR grand angle (120°, portée 8 m) déclenche un éclairage LED puissant selon 3 modes sélectionnables. Boîtier ABS étanche IP65 résistant à la pluie et à la poussière.',
    salePriceXof: 20000,
    suggestedSalePriceXof: 19000,
    purchaseCostXof: 6400,
    landedCostXof: 9100,
    isFeatured: true,
    initialStock: 26,
    promo: { name: 'Énergie Solaire', discountXof: 3500 }, // 16 500 FCFA
    imageSlug: 'lampe-solaire-avec-detecteur',
    seoTitle: 'Projecteur solaire mural IP65 avec détecteur Abidjan',
    seoDescription: 'Lampe solaire extérieure étanche IP65 à capteur de mouvement pour cour et portail. Paiement à la livraison.',
  },
  {
    categorySlug: 'eclairage-et-confort',
    sku: 'IVM-EC-009',
    slug: 'mini-ventilateur-rechargeable',
    name: 'Mini ventilateur de table rechargeable USB-C',
    shortDescription: 'Ventilateur silencieux sans fil 4 vitesses, tête inclinable 90° et batterie longue durée 4000 mAh.',
    description:
      'Profitez d’une brise fraîche continue au bureau, dans la chambre ou pendant les coupures de courant. Moteur brushless ultra-silencieux à 4 vitesses, grille avant démontable pour un dépoussiérage facile et tête orientable verticalement à 90°. Sa batterie 4000 mAh rechargeable par USB-C assure jusqu’à 14 heures d’utilisation en vitesse 1. Format compact, base antidérapante.',
    salePriceXof: 16000,
    suggestedSalePriceXof: 15000,
    purchaseCostXof: 4800,
    landedCostXof: 6900,
    isFeatured: false,
    initialStock: 29,
    promo: { name: 'Fraîcheur Abidjan', discountXof: 2500 }, // 13 500 FCFA
    imageSlug: 'mini-ventilateur-rechargeable',
    seoTitle: 'Mini ventilateur rechargeable USB-C silencieux 4 vitesses',
    seoDescription: 'Ventilateur portable de table rechargeable 4000 mAh idéal contre la chaleur à Abidjan. Paiement COD.',
  },
  {
    categorySlug: 'eclairage-et-confort',
    sku: 'IVM-EC-022',
    slug: 'humidificateur-diffuseur-arome',
    name: "Diffuseur d'arômes & humidificateur LED",
    shortDescription: 'Diffuseur ultrasonique silencieux 300 ml finition bois clair avec veilleuse d’ambiance chaude.',
    description:
      'Créez une atmosphère apaisante et parfumée dans votre salon, chambre ou bureau climatisé. Grâce à sa brume froide ultrasonique silencieuse (< 30 dB), il réhydrate l’air asséché par la climatisation et diffuse délicatement quelques gouttes d’huile essentielle (citronnelle, eucalyptus, lavande). Réservoir 300 ml avec arrêt automatique sans eau et minuterie intégrée.',
    salePriceXof: 12500,
    suggestedSalePriceXof: 12500,
    purchaseCostXof: 4100,
    landedCostXof: 6000,
    isFeatured: false,
    initialStock: 17,
    imageSlug: 'humidificateur-diffuseur-arome',
    seoTitle: "Diffuseur d'arômes et humidificateur ultrasonique 300 ml",
    seoDescription: "Humidificateur d'air silencieux pour pièce climatisée avec lumière LED douce. Livraison Côte d'Ivoire.",
  },
  {
    categorySlug: 'eclairage-et-confort',
    sku: 'IVM-EC-023',
    slug: 'veilleuse-detecteur-mouvement',
    name: 'Lot de 2 veilleuses LED magnétiques capteur',
    shortDescription: 'Pack de 2 lampes rechargeables USB à allumage automatique pour couloir, escalier et dressing.',
    description:
      'Éclairez automatiquement vos déplacements nocturnes sans réveiller toute la maison ni percer les murs. Chaque veilleuse s’aimante sur sa pastille adhésive fournie (se retire facilement pour la recharger en USB ou l’utiliser en lampe torche d’appoint). Détecteur de mouvement et de luminosité : s’allume uniquement dans le noir pendant 20 secondes après passage. Lumière chaude douce.',
    salePriceXof: 8000,
    suggestedSalePriceXof: 8000,
    purchaseCostXof: 2500,
    landedCostXof: 3600,
    isFeatured: false,
    initialStock: 34,
    imageSlug: 'veilleuse-detecteur-mouvement',
    seoTitle: 'Lot de 2 veilleuses LED magnétiques rechargeables USB',
    seoDescription: 'Veilleuses sans fil à détecteur de mouvement pour couloirs, escaliers et placards. Paiement à la livraison.',
  },
  {
    categorySlug: 'eclairage-et-confort',
    sku: 'IVM-EC-024',
    slug: 'lanterne-camping-solaire',
    name: 'Lanterne LED solaire & powerbank secours',
    shortDescription: 'Lanterne portable éclairage 360° rechargeable solaire + USB-C avec sortie charge téléphone.',
    description:
      'L’indispensable de la maison et des sorties week-end. Cette lanterne LED robuste diffuse une lumière homogène à 360° réglable sur 3 intensités et offre jusqu’à 18 heures d’éclairage continu. Double recharge pratique par panneau solaire intégré ou câble USB-C. Dispose également d’un port USB de secours pour dépanner votre téléphone. Anse rabattable et crochet de suspension.',
    salePriceXof: 14000,
    suggestedSalePriceXof: 14000,
    purchaseCostXof: 4600,
    landedCostXof: 6700,
    isFeatured: false,
    initialStock: 23,
    imageSlug: 'lanterne-camping-solaire',
    seoTitle: 'Lanterne LED solaire rechargeable et powerbank 360°',
    seoDescription: 'Lanterne solaire anti-coupure et camping avec batterie de secours USB. Livraison rapide Côte d’Ivoire.',
  },

  // =========================================================================
  // 4. BEAUTÉ ET ACCESSOIRES (6 produits)
  // =========================================================================
  {
    categorySlug: 'beaute-et-accessoires',
    sku: 'IVM-BA-010',
    slug: 'rasoir-anti-bouloches-electrique',
    name: 'Rasoir anti-bouloches électrique USB',
    shortDescription: 'Rénovateur textile rechargeable à 6 lames inox et grille de protection nid d’abeille.',
    description:
      'Redonnez une apparence neuve à vos vêtements, vestes, chemises, robes, pagnes mélangés, draps et canapés en tissu. Ses 6 lames rotatives en acier inoxydable coupent proprement bouloches et peluches sans jamais accrocher ni abîmer les fibres délicates grâce à sa grille protectrice multi-trous. Réservoir transparent amovible, brosse de nettoyage incluse et recharge rapide USB-C.',
    salePriceXof: 11000,
    suggestedSalePriceXof: 11000,
    purchaseCostXof: 3600,
    landedCostXof: 5200,
    isFeatured: false,
    initialStock: 24,
    imageSlug: 'rasoir-anti-bouloches-electrique',
    seoTitle: 'Rasoir anti-bouloches électrique rechargeable 6 lames',
    seoDescription: 'Appareil anti-peluches USB-C pour vêtements et canapés en tissu. Livraison 24h Abidjan, paiement COD.',
  },
  {
    categorySlug: 'beaute-et-accessoires',
    sku: 'IVM-BA-011',
    slug: 'organisateur-de-maquillage',
    name: 'Organisateur de maquillage acrylique rotatif',
    shortDescription: 'Coffret présentoir transparent pivotant à 360° à plateaux réglables pour soins, parfums et pinceaux.',
    description:
      'Rangez tous vos flacons de soins, parfums, fonds de teint, rouges à lèvres et pinceaux au même endroit avec un accès immédiat à 360°. Fabriqué en acrylique cristallin épais et facile à laver, cet organisateur offre 7 hauteurs de tablettes ajustables pour accueillir aussi bien les grands flacons de lotions que les petits pots de crème. Gain de place maximal sur votre coiffeuse ou dans la salle de bain.',
    salePriceXof: 16500,
    suggestedSalePriceXof: 15000,
    purchaseCostXof: 4900,
    landedCostXof: 7300,
    isFeatured: true,
    initialStock: 19,
    promo: { name: 'Beauté Chic', discountXof: 3500 }, // 13 000 FCFA
    imageSlug: 'organisateur-de-maquillage',
    seoTitle: 'Organisateur de maquillage rotatif 360° acrylique',
    seoDescription: 'Rangement cosmétiques et parfums transparent pivotant à 360° plateaux ajustables. Paiement à la livraison.',
  },
  {
    categorySlug: 'beaute-et-accessoires',
    sku: 'IVM-BA-012',
    slug: 'sac-a-main-feminin',
    name: 'Sac à main structuré finition grainée',
    shortDescription: 'Sac femme élégant en similicuir grainé premium, fermoir doré, double compartiment et bandoulière.',
    description:
      'L’allié chic du bureau comme des sorties en ville. Ce sac à main structuré à la finition grainée soignée conserve sa silhouette impeccable en toutes circonstances. Intérieur doublé avec 2 grands compartiments zippés, poche téléphone et poche sécurisée. Porté main grâce à sa poignée rigide ou porté épaule/croisé avec sa bandoulière amovible et réglable. Détails métalliques dorés résistants.',
    salePriceXof: 22000,
    suggestedSalePriceXof: 22000,
    purchaseCostXof: 7800,
    landedCostXof: 11200,
    isFeatured: true,
    initialStock: 14,
    imageSlug: 'sac-a-main-feminin',
    seoTitle: 'Sac à main féminin structuré finition grainée',
    seoDescription: 'Sac femme élégant avec bandoulière amovible et fermoir doré. Vérifiez avant de payer à la livraison.',
  },
  {
    categorySlug: 'beaute-et-accessoires',
    sku: 'IVM-BA-025',
    slug: 'miroir-maquillage-led-tactile',
    name: 'Miroir de maquillage LED tactile triple face',
    shortDescription: 'Miroir pliable 21 LED à intensité tactile, grossissement x1/x2/x3 et socle range-bijoux.',
    description:
      'Maquillez-vous avec une précision digne d’un salon quelle que soit la luminosité de la pièce. Ses 3 panneaux panoramiques offrent une vision normale, x2 et x3 pour l’eyeliner, les sourcils et les soins du visage. 21 LED lumière du jour commandées par bouton tactile frontal, inclinaison réglable à 180° et socle creux pratique pour vos bagues et rouges à lèvres. Double alimentation USB ou piles.',
    salePriceXof: 15500,
    suggestedSalePriceXof: 15500,
    purchaseCostXof: 5200,
    landedCostXof: 7600,
    isFeatured: false,
    initialStock: 18,
    imageSlug: 'miroir-maquillage-led-tactile',
    seoTitle: 'Miroir maquillage LED tactile triple face x2 x3',
    seoDescription: 'Miroir de coiffeuse pliable 21 LED grossissant avec socle rangement. Livraison 24h Abidjan.',
  },
  {
    categorySlug: 'beaute-et-accessoires',
    sku: 'IVM-BA-026',
    slug: 'brosse-lissante-ionique',
    name: 'Brosse lissante chauffante ionique céramique',
    shortDescription: 'Peigne lissant céramique chauffe rapide 30 s, 5 niveaux (130–200 °C) et dents anti-brûlure.',
    description:
      'Lissez et disciplinez vos cheveux naturels, défrisés ou perruques en un seul geste rapide sans aplatir le volume. Revêtement céramique diffuseur d’ions négatifs pour réduire les frisottis et apporter une brillance soyeuse. 5 paliers de température adaptés à chaque texture de cheveux, picots thermoprotecteurs anti-brûlure, câble rotatif 360° et arrêt de sécurité après 30 minutes.',
    salePriceXof: 21500,
    suggestedSalePriceXof: 18000,
    purchaseCostXof: 6500,
    landedCostXof: 9400,
    isFeatured: false,
    initialStock: 16,
    promo: { name: 'Soin Coiffure', discountXof: 4000 }, // 17 500 FCFA
    imageSlug: 'brosse-lissante-ionique',
    seoTitle: 'Brosse lissante chauffante ionique céramique',
    seoDescription: 'Brosse lissante chauffe 30 s avec 5 températures et protection anti-brûlure. Paiement en FCFA à la livraison.',
  },
  {
    categorySlug: 'beaute-et-accessoires',
    sku: 'IVM-BA-027',
    slug: 'trousse-voyage-cosmetiques',
    name: 'Trousse de voyage cosmétiques 180°',
    shortDescription: 'Grande trousse en similicuir imperméable à ouverture à plat et compartiments zippés.',
    description:
      'Fini de fouiller au fond de votre sac pour retrouver votre gloss ou votre crème ! Cette trousse grande capacité s’ouvre entièrement à plat à 180° pour offrir une vue panoramique sur tous vos essentiels beauté. Similicuir souple imperméable et lavable, double fermeture éclair fluide, poche centrale zippée, fentes dédiées aux pinceaux et poignée de transport confortable.',
    salePriceXof: 9500,
    suggestedSalePriceXof: 9500,
    purchaseCostXof: 3000,
    landedCostXof: 4400,
    isFeatured: false,
    initialStock: 27,
    imageSlug: 'trousse-voyage-cosmetiques',
    seoTitle: 'Trousse de maquillage voyage grande capacité 180°',
    seoDescription: 'Trousse cosmétiques imperméable ouverture large compartimentée. Livraison rapide en Côte d’Ivoire.',
  },

  // =========================================================================
  // 5. AUTOMOBILE ET LOISIRS (6 produits)
  // =========================================================================
  {
    categorySlug: 'automobile-et-loisirs',
    sku: 'IVM-AL-013',
    slug: 'kit-de-nettoyage-automobile',
    name: 'Kit nettoyage automobile 12 pièces',
    shortDescription: 'Assortiment complet detailing : brosses douces habitacle & jantes, gant et chiffons microfibres.',
    description:
      'Entretenez votre véhicule comme un professionnel à la maison. Ce kit de 12 pièces rassemble 5 pinceaux de précision en poils synthétiques doux (grilles d’aération, tableau de bord, emblèmes), une brosse ergonomique pour jantes, un gant de lavage microfibre haute absorption anti-rayures, 3 serviettes de séchage épaisses et 2 tampons applicateurs de cire ou rénovateur plastique.',
    salePriceXof: 13000,
    suggestedSalePriceXof: 13000,
    purchaseCostXof: 4300,
    landedCostXof: 6200,
    isFeatured: false,
    initialStock: 22,
    imageSlug: 'kit-de-nettoyage-automobile',
    seoTitle: 'Kit nettoyage et detailing automobile 12 pièces',
    seoDescription: 'Brosses detailing, gant et microfibres anti-rayures pour voiture et moto. Paiement à la livraison CI.',
  },
  {
    categorySlug: 'automobile-et-loisirs',
    sku: 'IVM-AL-014',
    slug: 'mini-enceinte-bluetooth',
    name: 'Mini enceinte Bluetooth étanche IPX6',
    shortDescription: 'Enceinte nomade tissu acoustique résistante aux éclaboussures avec mousqueton et basses riches.',
    description:
      'Emportez votre musique à la plage de Grand-Bassam, Assinie, en pique-nique ou à la maison. Habillée d’un tissu acoustique résistant et certifiée étanche IPX6 contre les éclaboussures et la pluie, cette enceinte compacte délivre un son puissant aux basses surprenantes. Bluetooth 5.3 stable, port carte micro-SD, micro intégré appels mains libres, autonomie 10 h et mousqueton de fixation inclus.',
    salePriceXof: 19500,
    suggestedSalePriceXof: 19000,
    purchaseCostXof: 6100,
    landedCostXof: 8600,
    isFeatured: true,
    initialStock: 25,
    promo: { name: 'Son Nomade', discountXof: 3500 }, // 16 000 FCFA
    imageSlug: 'mini-enceinte-bluetooth',
    seoTitle: 'Mini enceinte Bluetooth étanche IPX6 basses profondes',
    seoDescription: 'Enceinte portable sans fil résistante à l’eau avec mousqueton et autonomie 10 h. Livraison 24h Abidjan.',
  },
  {
    categorySlug: 'automobile-et-loisirs',
    sku: 'IVM-AL-015',
    slug: 'ecouteurs-bluetooth',
    name: 'Écouteurs Bluetooth 5.3 boîtier LED',
    shortDescription: 'Écouteurs sans fil intra-auriculaires ergonomiques, affichage batterie LED et autonomie 24 h.',
    description:
      'Profitez d’un son net et équilibré pour vos appels, podcasts et playlists quotidiennes. Appairage instantané dès l’ouverture du boîtier (compatible iPhone et Android), commandes tactiles intuitives (pause, piste, volume, appel) et maintien confortable idéal pour les trajets ou le sport. Le boîtier compact avec affichage LED du niveau de charge offre jusqu’à 24 heures d’écoute cumulée.',
    salePriceXof: 14000,
    suggestedSalePriceXof: 13000,
    purchaseCostXof: 4200,
    landedCostXof: 6000,
    isFeatured: false,
    initialStock: 31,
    promo: { name: 'Best-seller', discountXof: 2500 }, // 11 500 FCFA
    imageSlug: 'ecouteurs-bluetooth',
    seoTitle: 'Écouteurs sans fil Bluetooth 5.3 avec boîtier LED',
    seoDescription: 'Écouteurs intra-auriculaires Bluetooth autonomie 24 h avec écran LED. Paiement en FCFA à la réception.',
  },
  {
    categorySlug: 'automobile-et-loisirs',
    sku: 'IVM-AL-028',
    slug: 'aspirateur-voiture-sans-fil',
    name: 'Aspirateur portable sans fil haute puissance',
    shortDescription: 'Mini aspirateur voiture et maison rechargeable USB-C avec filtre HEPA lavable et 3 embouts.',
    description:
      'Éliminez instantanément poussière, sable, miettes et poils dans les sièges, tapis et recoins de votre voiture comme sur vos canapés ou claviers. Léger et compact pour se ranger dans la boîte à gants ou la portière, il associe une aspiration puissante, un bac transparent facile à vider, un filtre HEPA lavable réutilisable et 3 embouts (suceur long, brosse douce et souffleur).',
    salePriceXof: 18000,
    suggestedSalePriceXof: 18000,
    purchaseCostXof: 6200,
    landedCostXof: 9000,
    isFeatured: true,
    initialStock: 17,
    imageSlug: 'aspirateur-voiture-sans-fil',
    seoTitle: 'Aspirateur voiture portable sans fil USB-C filtre HEPA',
    seoDescription: 'Mini aspirateur puissant sans fil avec 3 embouts pour auto et maison. Livraison 24h Abidjan (COD).',
  },
  {
    categorySlug: 'automobile-et-loisirs',
    sku: 'IVM-AL-029',
    slug: 'gonfleur-pneu-portable-digital',
    name: 'Compresseur gonfleur digital portable USB',
    shortDescription: 'Gonfleur sans fil intelligent avec écran PSI/BAR, arrêt automatique et lampe LED de secours.',
    description:
      'Roulez l’esprit tranquille sur tous vos trajets. Ce mini compresseur sans fil mesure la pression en temps réel sur son écran numérique et s’arrête automatiquement dès que la pression cible est atteinte. 4 modes préréglés (voiture, moto, vélo, ballon) avec embouts inclus, lampe torche LED intégrée pour les urgences nocturnes et batterie rechargeable USB-C.',
    salePriceXof: 24500,
    suggestedSalePriceXof: 24500,
    purchaseCostXof: 9200,
    landedCostXof: 12900,
    isFeatured: false,
    initialStock: 12,
    imageSlug: 'gonfleur-pneu-portable-digital',
    seoTitle: 'Gonfleur de pneu portable digital sans fil auto/moto',
    seoDescription: 'Compresseur sans fil arrêt automatique PSI/BAR et lampe LED secours. Paiement à la livraison CI.',
  },
  {
    categorySlug: 'automobile-et-loisirs',
    sku: 'IVM-AL-030',
    slug: 'organisateur-coffre-voiture',
    name: 'Organisateur de coffre pliable imperméable',
    shortDescription: 'Bac de rangement robuste Oxford 600D à 3 compartiments modulables, poches filets et poignées.',
    description:
      'Fini les courses, bidons, câbles et accessoires qui roulent dans le coffre à chaque virage. Conçu en tissu Oxford 600D épais, imperméable et lavable avec parois rigidifiées, cet organisateur offre 3 grands compartiments modulables, 4 poches latérales en filet et 2 poignées renforcées. Se replie à plat en quelques secondes grâce à ses clips latéraux lorsqu’il n’est pas utilisé.',
    salePriceXof: 14500,
    suggestedSalePriceXof: 14500,
    purchaseCostXof: 4900,
    landedCostXof: 7300,
    isFeatured: false,
    initialStock: 20,
    imageSlug: 'organisateur-coffre-voiture',
    seoTitle: 'Organisateur de coffre voiture pliable Oxford 600D',
    seoDescription: 'Caisse de rangement coffre imperméable 3 compartiments pour voiture et SUV. Livraison Abidjan 24h.',
  },
];
