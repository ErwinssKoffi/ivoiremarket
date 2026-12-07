import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = process.env.DB_PATH || path.join(DATA_DIR, 'ivoiremarche.db');
export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA busy_timeout = 5000;');

export function runInTransaction<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback error
    }
    throw err;
  }
}

export function normalizePhone(phone: string): string {
  const digits = phone.replace(/[^\d+]/g, '');
  if (digits.startsWith('00225')) return '+225' + digits.slice(5);
  if (digits.startsWith('225') && digits.length >= 11) return '+' + digits;
  if (/^\d{10}$/.test(digits)) return '+225' + digits;
  return digits;
}

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS user_profiles (
      id TEXT PRIMARY KEY,
      auth_user_id TEXT UNIQUE NOT NULL,
      full_name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS user_roles (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'manager', 'inventory_manager', 'order_manager', 'delivery_manager')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (user_id, role)
    );

    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      parent_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
      name TEXT NOT NULL,
      slug TEXT UNIQUE NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL DEFAULT '',
      display_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
      sku TEXT UNIQUE NOT NULL,
      slug TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      short_description TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      sale_price_xof INTEGER NOT NULL DEFAULT 0 CHECK (sale_price_xof >= 0),
      suggested_sale_price_xof INTEGER NOT NULL DEFAULT 0 CHECK (suggested_sale_price_xof >= 0),
      purchase_cost_xof INTEGER NOT NULL DEFAULT 0 CHECK (purchase_cost_xof >= 0),
      landed_cost_xof INTEGER NOT NULL DEFAULT 0 CHECK (landed_cost_xof >= 0),
      compare_at_price_xof INTEGER CHECK (compare_at_price_xof IS NULL OR compare_at_price_xof >= 0),
      status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
      is_featured INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      seo_title TEXT NOT NULL DEFAULT '',
      seo_description TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS product_images (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      image_url TEXT NOT NULL,
      alt_text TEXT NOT NULL DEFAULT '',
      display_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS product_variants (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      sku TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      attributes TEXT NOT NULL DEFAULT '{}',
      sale_price_xof INTEGER CHECK (sale_price_xof IS NULL OR sale_price_xof >= 0),
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS inventory (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      variant_id TEXT REFERENCES product_variants(id) ON DELETE CASCADE,
      quantity_on_hand INTEGER NOT NULL DEFAULT 0 CHECK (quantity_on_hand >= 0),
      quantity_reserved INTEGER NOT NULL DEFAULT 0 CHECK (quantity_reserved >= 0 AND quantity_reserved <= quantity_on_hand),
      low_stock_threshold INTEGER NOT NULL DEFAULT 5 CHECK (low_stock_threshold >= 0),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (product_id, variant_id)
    );

    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      phone_normalized TEXT UNIQUE NOT NULL,
      city TEXT NOT NULL,
      neighborhood TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS delivery_zones (
      id TEXT PRIMARY KEY,
      city TEXT NOT NULL,
      commune TEXT NOT NULL DEFAULT '',
      neighborhood TEXT NOT NULL DEFAULT '',
      delivery_fee_xof INTEGER NOT NULL DEFAULT 0 CHECK (delivery_fee_xof >= 0),
      estimated_delivery TEXT NOT NULL DEFAULT '24h - 48h',
      instructions TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      order_number TEXT UNIQUE NOT NULL,
      customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
      customer_name TEXT NOT NULL,
      customer_phone TEXT NOT NULL,
      delivery_zone_id TEXT REFERENCES delivery_zones(id) ON DELETE SET NULL,
      delivery_city TEXT NOT NULL,
      delivery_commune TEXT NOT NULL DEFAULT '',
      delivery_neighborhood TEXT NOT NULL DEFAULT '',
      delivery_address TEXT NOT NULL,
      delivery_landmark TEXT NOT NULL DEFAULT '',
      delivery_notes TEXT NOT NULL DEFAULT '',
      subtotal_xof INTEGER NOT NULL CHECK (subtotal_xof >= 0),
      discount_xof INTEGER NOT NULL DEFAULT 0 CHECK (discount_xof >= 0),
      delivery_fee_xof INTEGER NOT NULL DEFAULT 0 CHECK (delivery_fee_xof >= 0),
      total_xof INTEGER NOT NULL CHECK (total_xof >= 0),
      currency TEXT NOT NULL DEFAULT 'XOF' CHECK (currency = 'XOF'),
      status TEXT NOT NULL DEFAULT 'pending_confirmation' CHECK (status IN (
        'pending_confirmation', 'confirmed', 'preparing', 'ready_for_delivery',
        'out_for_delivery', 'delivered', 'cancelled', 'refused', 'returned'
      )),
      payment_method TEXT NOT NULL DEFAULT 'cash_on_delivery' CHECK (payment_method = 'cash_on_delivery'),
      payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'paid', 'refunded')),
      reservation_status TEXT NOT NULL DEFAULT 'unreserved' CHECK (reservation_status IN ('unreserved', 'reserved', 'released', 'consumed')),
      courier_name TEXT NOT NULL DEFAULT '',
      courier_phone TEXT NOT NULL DEFAULT '',
      dispatched_at TEXT,
      delivered_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      product_id TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
      variant_id TEXT REFERENCES product_variants(id) ON DELETE SET NULL,
      product_name_snapshot TEXT NOT NULL,
      product_sku_snapshot TEXT NOT NULL,
      unit_price_xof INTEGER NOT NULL CHECK (unit_price_xof >= 0),
      unit_cost_snapshot_xof INTEGER NOT NULL DEFAULT 0 CHECK (unit_cost_snapshot_xof >= 0),
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      total_xof INTEGER NOT NULL CHECK (total_xof >= 0)
    );

    CREATE TABLE IF NOT EXISTS order_status_history (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      previous_status TEXT,
      new_status TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      actor_user_id TEXT REFERENCES user_profiles(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      method TEXT NOT NULL DEFAULT 'cash_on_delivery' CHECK (method = 'cash_on_delivery'),
      amount_xof INTEGER NOT NULL CHECK (amount_xof >= 0),
      status TEXT NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid', 'paid', 'refunded')),
      collected_by TEXT NOT NULL DEFAULT '',
      collected_at TEXT,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS stock_reservations (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      product_id TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
      variant_id TEXT REFERENCES product_variants(id) ON DELETE SET NULL,
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'released', 'consumed')),
      expires_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS stock_movements (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
      variant_id TEXT REFERENCES product_variants(id) ON DELETE SET NULL,
      movement_type TEXT NOT NULL CHECK (movement_type IN (
        'purchase_receipt', 'sale_out', 'reservation', 'release', 'adjustment_in', 'adjustment_out', 'return_in'
      )),
      quantity INTEGER NOT NULL,
      reference_type TEXT NOT NULL DEFAULT '',
      reference_id TEXT NOT NULL DEFAULT '',
      reason TEXT NOT NULL,
      actor_user_id TEXT REFERENCES user_profiles(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS suppliers (
      id TEXT PRIMARY KEY,
      company_name TEXT NOT NULL,
      country TEXT NOT NULL DEFAULT 'Chine',
      platform TEXT NOT NULL DEFAULT 'Alibaba' CHECK (platform IN ('Alibaba', 'AliExpress', '1688', 'Autre')),
      website_url TEXT NOT NULL DEFAULT '',
      contact_name TEXT NOT NULL DEFAULT '',
      contact TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS supplier_products (
      id TEXT PRIMARY KEY,
      supplier_id TEXT NOT NULL REFERENCES suppliers(id) ON DELETE CASCADE,
      product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      supplier_reference TEXT NOT NULL DEFAULT '',
      purchase_price REAL NOT NULL DEFAULT 0,
      purchase_currency TEXT NOT NULL DEFAULT 'CNY',
      minimum_order_quantity INTEGER NOT NULL DEFAULT 1,
      unit_weight_kg REAL NOT NULL DEFAULT 0.5,
      product_url TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS purchase_orders (
      id TEXT PRIMARY KEY,
      supplier_id TEXT NOT NULL REFERENCES suppliers(id) ON DELETE RESTRICT,
      reference TEXT UNIQUE NOT NULL,
      status TEXT NOT NULL DEFAULT 'ordered' CHECK (status IN ('draft', 'ordered', 'in_transit', 'received', 'cancelled')),
      allocation_method TEXT NOT NULL DEFAULT 'value' CHECK (allocation_method IN ('value', 'quantity', 'weight')),
      purchase_amount INTEGER NOT NULL DEFAULT 0 CHECK (purchase_amount >= 0),
      transport_cost_xof INTEGER NOT NULL DEFAULT 0 CHECK (transport_cost_xof >= 0),
      insurance_cost_xof INTEGER NOT NULL DEFAULT 0 CHECK (insurance_cost_xof >= 0),
      customs_cost_xof INTEGER NOT NULL DEFAULT 0 CHECK (customs_cost_xof >= 0),
      forwarder_cost_xof INTEGER NOT NULL DEFAULT 0 CHECK (forwarder_cost_xof >= 0),
      other_costs_xof INTEGER NOT NULL DEFAULT 0 CHECK (other_costs_xof >= 0),
      total_cost_xof INTEGER NOT NULL DEFAULT 0 CHECK (total_cost_xof >= 0),
      expected_arrival TEXT NOT NULL DEFAULT '',
      received_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS purchase_order_items (
      id TEXT PRIMARY KEY,
      purchase_order_id TEXT NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
      product_id TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
      supplier_reference TEXT NOT NULL DEFAULT '',
      quantity_ordered INTEGER NOT NULL CHECK (quantity_ordered > 0),
      quantity_received INTEGER NOT NULL DEFAULT 0 CHECK (quantity_received >= 0),
      purchase_unit_price INTEGER NOT NULL CHECK (purchase_unit_price >= 0),
      unit_weight_kg REAL NOT NULL DEFAULT 0.5,
      landed_unit_cost_xof INTEGER NOT NULL DEFAULT 0 CHECK (landed_unit_cost_xof >= 0),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS promotions (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      discount_type TEXT NOT NULL CHECK (discount_type IN ('fixed_xof', 'percent')),
      discount_value INTEGER NOT NULL CHECK (discount_value > 0),
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS banners (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL,
      target_url TEXT NOT NULL DEFAULT '/boutique',
      display_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS store_settings (
      id TEXT PRIMARY KEY,
      setting_key TEXT UNIQUE NOT NULL,
      setting_value TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS idempotency_keys (
      id TEXT PRIMARY KEY,
      key TEXT UNIQUE NOT NULL,
      request_hash TEXT NOT NULL,
      response_reference TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_user_id TEXT REFERENCES user_profiles(id) ON DELETE SET NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      old_values TEXT,
      new_values TEXT,
      ip_address TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS revoked_tokens (
      jti TEXT PRIMARY KEY,
      expires_at INTEGER NOT NULL
    );
  `);

  seedInitialData();
}

function seedInitialData() {
  const catCount = (db.prepare('SELECT COUNT(*) as c FROM categories').get() as { c: number }).c;
  if (catCount === 0) {
    const categories = [
      {
        name: 'Maison et cuisine',
        slug: 'maison-et-cuisine',
        description: 'Ustensiles pratiques, rangement intelligent et accessoires essentiels pour la cuisine moderne.',
        image_url: '/src/assets/images/cat_maison_cuisine_1796663550695.jpg',
        order: 1,
      },
      {
        name: 'Téléphonie et création de contenu',
        slug: 'telephonie-et-creation-de-contenu',
        description: 'Trépieds Bluetooth, éclairage studio et supports mobiles pour créateurs et professionnels.',
        image_url: '/src/assets/images/cat_telephonie_contenu_1796663551700.jpg',
        order: 2,
      },
      {
        name: 'Éclairage et confort',
        slug: 'eclairage-et-confort',
        description: 'Solutions LED rechargeables, éclairage solaire autonome et ventilation portable.',
        image_url: '/src/assets/images/cat_eclairage_confort_1796663552108.jpg',
        order: 3,
      },
      {
        name: 'Beauté et accessoires',
        slug: 'beaute-et-accessoires',
        description: 'Organisation beauté, entretien textile et maroquinerie du quotidien.',
        image_url: '/src/assets/images/cat_beaute_accessoires_1796663552840.jpg',
        order: 4,
      },
      {
        name: 'Automobile et loisirs',
        slug: 'automobile-et-loisirs',
        description: 'Entretien automobile, audio nomade Bluetooth et équipements de loisirs.',
        image_url: '/src/assets/images/cat_auto_loisirs_1796663553999.jpg',
        order: 5,
      },
    ];

    const insertCat = db.prepare(
      'INSERT INTO categories (id, name, slug, description, image_url, display_order, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)'
    );
    const catIds: Record<string, string> = {};
    for (const c of categories) {
      const id = crypto.randomUUID();
      catIds[c.slug] = id;
      insertCat.run(id, c.name, c.slug, c.description, c.image_url, c.order);
    }

    // 15 produits initiaux en statut 'draft' avec stock initial = 0 (exigence métier #1)
    const products = [
      ['maison-et-cuisine', 'IVM-MC-001', 'hachoir-manuel-multifonction', 'Hachoir manuel multifonction', 'Hachoir rapide à lames acier inoxydable pour légumes, épices et préparations.', 12000],
      ['maison-et-cuisine', 'IVM-MC-002', 'organisateur-evier', "Organisateur d'évier", 'Support drainant inox et bambou pour éponge, brosse et liquide vaisselle.', 10000],
      ['maison-et-cuisine', 'IVM-MC-003', 'distributeur-huile', "Distributeur d'huile", 'Flacon en verre borosilicate avec bec verseur doseur anti-goutte.', 10000],
      ['telephonie-et-creation-de-contenu', 'IVM-TC-004', 'trepied-bluetooth', 'Trépied Bluetooth', 'Trépied extensible stable avec télécommande Bluetooth amovible pour smartphone.', 12000],
      ['telephonie-et-creation-de-contenu', 'IVM-TC-005', 'mini-ring-light', 'Mini ring light', 'Anneau lumineux LED réglable 3 températures pour vidéos, appels et maquillage.', 15000],
      ['telephonie-et-creation-de-contenu', 'IVM-TC-006', 'support-telephone-automobile', 'Support téléphone automobile', "Fixation magnétique renforcée pour tableau de bord ou grille d'aération.", 7500],
      ['eclairage-et-confort', 'IVM-EC-007', 'lampe-led-rechargeable', 'Lampe LED rechargeable', 'Lampe de bureau sans fil à autonomie longue durée et intensité tactile.', 15000],
      ['eclairage-et-confort', 'IVM-EC-008', 'lampe-solaire-avec-detecteur', 'Lampe solaire avec détecteur', 'Projecteur mural solaire étanche IP65 avec capteur de mouvement.', 19000],
      ['eclairage-et-confort', 'IVM-EC-009', 'mini-ventilateur-rechargeable', 'Mini ventilateur rechargeable', 'Ventilateur de table silencieux rechargeable USB-C, 4 vitesses.', 15000],
      ['beaute-et-accessoires', 'IVM-BA-010', 'rasoir-anti-bouloches-electrique', 'Rasoir anti-bouloches électrique', 'Appareil rechargeable USB pour rénover pulls, vestes et tissus délicats.', 11000],
      ['beaute-et-accessoires', 'IVM-BA-011', 'organisateur-de-maquillage', 'Organisateur de maquillage', 'Coffret compartimenté transparent pour pinceaux, flacons et soins.', 15000],
      ['beaute-et-accessoires', 'IVM-BA-012', 'sac-a-main-feminin', 'Sac à main féminin', 'Sac structuré finition grainée avec bandoulière amovible et fermoir doré.', 22000],
      ['automobile-et-loisirs', 'IVM-AL-013', 'kit-de-nettoyage-automobile', 'Kit de nettoyage automobile', 'Brosses de detailing haute densité et microfibres pour habitacle et jantes.', 13000],
      ['automobile-et-loisirs', 'IVM-AL-014', 'mini-enceinte-bluetooth', 'Mini enceinte Bluetooth', "Enceinte portable résistante à l'eau avec mousqueton et basses profondes.", 19000],
      ['automobile-et-loisirs', 'IVM-AL-015', 'ecouteurs-bluetooth', 'Écouteurs Bluetooth', 'Écouteurs sans fil intra-auriculaires avec boîtier de charge compact.', 13000],
    ] as const;

    const catImgMap: Record<string, string> = {};
    for (const c of categories) catImgMap[c.slug] = c.image_url;

    const insertProd = db.prepare(`
      INSERT INTO products (
        id, category_id, sku, slug, name, short_description, description,
        sale_price_xof, suggested_sale_price_xof, purchase_cost_xof, landed_cost_xof,
        status, is_featured, is_active, seo_title, seo_description
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, 0, 0, 'draft', 0, 1, ?, ?)
    `);
    const insertImg = db.prepare(
      'INSERT INTO product_images (id, product_id, image_url, alt_text, display_order) VALUES (?, ?, ?, ?, 0)'
    );
    const insertInv = db.prepare(
      'INSERT INTO inventory (id, product_id, quantity_on_hand, quantity_reserved, low_stock_threshold) VALUES (?, ?, 0, 0, 5)'
    );

    for (const [catSlug, sku, slug, name, shortDesc, suggestedPrice] of products) {
      const pid = crypto.randomUUID();
      insertProd.run(
        pid,
        catIds[catSlug],
        sku,
        slug,
        name,
        shortDesc,
        `${shortDesc} Produit vérifié avant mise en vente avec paiement à la livraison partout en Côte d'Ivoire.`,
        suggestedPrice,
        `${name} — IvoireMarché Côte d'Ivoire`,
        shortDesc
      );
      insertImg.run(crypto.randomUUID(), pid, catImgMap[catSlug], name);
      insertInv.run(crypto.randomUUID(), pid);
    }
  }

  const zoneCount = (db.prepare('SELECT COUNT(*) as c FROM delivery_zones').get() as { c: number }).c;
  if (zoneCount === 0) {
    const zones = [
      ['Abidjan', 'Abidjan Centre', 'Toutes communes centrales', 1500, '24h ouvrées', 'Livraison express par coursier partenaire'],
      ['Abidjan', 'Cocody', 'Riviera / Angré / Deux-Plateaux', 1500, 'Même jour ou 24h', 'Appel du livreur 30 min avant passage'],
      ['Abidjan', 'Yopougon', 'Selmer / Maroc / Niangon', 2000, '24h ouvrées', 'Préciser un point de repère connu'],
      ['Abidjan', 'Marcory', 'Zone 4 / Biétry / Résidentiel', 1500, 'Même jour ou 24h', 'Livraison directe bureau ou domicile'],
      ['Abidjan', 'Treichville', 'Avenue / Port / Belleville', 1500, 'Même jour ou 24h', 'Disponible du lundi au samedi'],
      ['Abidjan', 'Adjamé', '220 Logements / Liberté', 1500, '24h ouvrées', 'Remise en main propre sur rendez-vous'],
      ['Abidjan', 'Plateau', 'Centre des affaires', 1000, 'Même jour (2h-4h)', 'Livraison prioritaire heures de bureau'],
      ['Abidjan', 'Koumassi', 'Remblais / Grand Campement', 1500, '24h ouvrées', 'Paiement espèces exactes apprécié'],
      ['Abidjan', 'Port-Bouët', 'Vridi / Gonzagueville / Aéroport', 2000, '24h - 48h', 'Préciser la cité ou carrefour'],
      ['Abidjan', 'Abobo', 'Dokui / Abobo Gare / PK18', 2000, '24h - 48h', 'Confirmation téléphonique obligatoire'],
      ['Abidjan', 'Bingerville', 'Centre / Fetekro / Akouai', 2500, '24h - 48h', 'Tournée quotidienne après-midi'],
      ['Abidjan', 'Anyama', 'Centre / Ebimpé', 2500, '48h ouvrées', 'Expédition groupée matin'],
      ['Abidjan', 'Songon', "Songon Kassemblé / M'Bratté", 3000, '48h ouvrées', 'Sur rendez-vous téléphonique'],
      ['Grand-Bassam', 'Grand-Bassam', 'Quartier France / Mockeyville', 3000, '24h - 48h', 'Livraison par navette partenaire'],
      ['Bouaké', 'Bouaké', 'Commerce / Air France / Nimbo', 3500, '48h - 72h', 'Expédition compagnie routière + remise'],
      ['Yamoussoukro', 'Yamoussoukro', 'Habitat / Millionnaire / Morofé', 3500, '48h - 72h', 'Remise en point relais ou à domicile'],
      ['San Pedro', 'San Pedro', 'Cité / Bardot / Balmer', 4000, '48h - 72h', "Expédition sécurisée Côte d'Ivoire"],
      ['Daloa', 'Daloa', 'Lobia / Tazibouo / Commerce', 4000, '48h - 72h', 'Expédition interurbaine suivie'],
      ['Korhogo', 'Korhogo', 'Soba / Petit Paris / Koko', 4500, '72h ouvrées', "Expédition nord Côte d'Ivoire"],
      ['Gagnoa', 'Gagnoa', 'Dioulabougou / Garahio', 4000, '48h - 72h', 'Expédition interurbaine suivie'],
    ] as const;

    const insertZone = db.prepare(
      'INSERT INTO delivery_zones (id, city, commune, neighborhood, delivery_fee_xof, estimated_delivery, instructions, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, 1)'
    );
    for (const [city, commune, neighborhood, fee, eta, instructions] of zones) {
      insertZone.run(crypto.randomUUID(), city, commune, neighborhood, fee, eta, instructions);
    }
  }

  const bannerCount = (db.prepare('SELECT COUNT(*) as c FROM banners').get() as { c: number }).c;
  if (bannerCount === 0) {
    db.prepare(
      'INSERT INTO banners (id, title, subtitle, image_url, target_url, display_order, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)'
    ).run(
      crypto.randomUUID(),
      'Équipements essentiels livrés chez vous en Côte d’Ivoire',
      'Commandez en 2 minutes sans compte client. Réglez en espèces à la réception après vérification.',
      '/src/assets/images/hero_abidjan_marketplace_1796663550558.jpg',
      '/boutique',
      1
    );
  }

  const settingsCount = (db.prepare('SELECT COUNT(*) as c FROM store_settings').get() as { c: number }).c;
  if (settingsCount === 0) {
    const defaults = [
      ['store_name', 'IvoireMarché'],
      ['store_tagline', "Sélection maison, tech et lifestyle livrée en Côte d'Ivoire"],
      ['phone', '+225 07 00 00 00 00'],
      ['whatsapp', '+225 07 00 00 00 00'],
      ['email', 'contact@ivoiremarche.ci'],
      ['address', "Cocody Angré, Abidjan, Côte d'Ivoire"],
      ['currency', 'XOF'],
      ['delivery_policy', 'Paiement exclusivement en espèces à la livraison après vérification du colis.'],
      ['return_policy', 'Retour accepté sous 48h en cas de défaut constaté à la réception.'],
      ['default_low_stock_threshold', '5'],
    ];
    const insertSet = db.prepare('INSERT INTO store_settings (id, setting_key, setting_value) VALUES (?, ?, ?)');
    for (const [k, v] of defaults) {
      insertSet.run(crypto.randomUUID(), k, v);
    }
  }
}
