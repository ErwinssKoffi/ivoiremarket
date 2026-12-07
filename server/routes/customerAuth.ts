import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { db, isValidCIPhone, normalizePhone, runInTransaction } from '../db.ts';
import {
  type AuthedRequest,
  checkLoginLockout,
  clearCustomerSessionCookie,
  clearLoginFailures,
  extractCustomerToken,
  getCustomerAccountById,
  hashPassword,
  rateLimit,
  recordLoginFailure,
  requireCustomerAuth,
  revokeSessionToken,
  setCustomerSessionCookie,
  signCustomerSessionToken,
  validateCustomerPassword,
  verifyCustomerSessionToken,
  verifyPasswordConstantTime,
} from '../auth.ts';

export const customerAuthRouter = Router();

const registerSchema = z.object({
  first_name: z.string().trim().min(2, 'Veuillez saisir votre prénom (2 caractères min.)').max(80),
  last_name: z.string().trim().min(2, 'Veuillez saisir votre nom (2 caractères min.)').max(80),
  email: z.string().trim().email('Adresse e-mail invalide').max(160),
  phone: z
    .string()
    .trim()
    .refine(
      isValidCIPhone,
      'Numéro ivoirien invalide : 10 chiffres (01, 05, 07, 21, 25, 27) ou +225 requis'
    ),
  password: z.string().min(8, 'Le mot de passe doit contenir au moins 8 caractères.').max(128),
  default_zone_id: z.string().trim().nullable().optional(),
  default_address: z.string().trim().max(240).optional().default(''),
  default_landmark: z.string().trim().max(240).optional().default(''),
});

const loginSchema = z
  .object({
    identifier: z.string().trim().min(3, 'Veuillez indiquer votre e-mail ou numéro de téléphone').optional(),
    email: z.string().trim().optional(),
    phone: z.string().trim().optional(),
    password: z.string().min(1, 'Veuillez saisir votre mot de passe'),
  })
  .refine((d) => Boolean((d.identifier || d.email || d.phone || '').trim()), {
    message: 'Veuillez indiquer votre e-mail ou numéro de téléphone',
    path: ['identifier'],
  });

const updateProfileSchema = z.object({
  first_name: z.string().trim().min(2, 'Le prénom doit contenir au moins 2 caractères').max(80),
  last_name: z.string().trim().min(2, 'Le nom doit contenir au moins 2 caractères').max(80),
  default_zone_id: z.string().trim().nullable().optional(),
  default_address: z.string().trim().max(240).optional().default(''),
  default_landmark: z.string().trim().max(240).optional().default(''),
});

customerAuthRouter.post('/register', rateLimit('customer_register', 12, 10 * 60_000), (req: AuthedRequest, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      code: 'VALIDATION_ERROR',
      message: parsed.error.issues[0]?.message || 'Données d’inscription invalides',
      request_id: req.requestId,
    });
    return;
  }

  const input = parsed.data;
  const pwdErr = validateCustomerPassword(input.password);
  if (pwdErr) {
    res.status(400).json({
      success: false,
      code: 'WEAK_PASSWORD',
      message: pwdErr,
      request_id: req.requestId,
    });
    return;
  }

  const emailNormalized = input.email.toLowerCase();
  const phoneNormalized = normalizePhone(input.phone);
  const fullName = `${input.first_name} ${input.last_name}`.trim();

  let zoneRow: { id: string; city: string; neighborhood: string } | undefined;
  const zoneId = input.default_zone_id && input.default_zone_id.length > 0 ? input.default_zone_id : null;
  if (zoneId) {
    zoneRow = db
      .prepare(`SELECT id, city, neighborhood FROM delivery_zones WHERE id = ? AND is_active = 1`)
      .get(zoneId) as { id: string; city: string; neighborhood: string } | undefined;
    if (!zoneRow) {
      res.status(400).json({
        success: false,
        code: 'INVALID_ZONE',
        message: 'Zone de livraison sélectionnée invalide.',
        request_id: req.requestId,
      });
      return;
    }
  }

  const passwordHash = hashPassword(input.password);

  try {
    const accountId = runInTransaction(() => {
      const existingEmail = db
        .prepare(`SELECT id FROM customer_accounts WHERE email = ?`)
        .get(emailNormalized) as { id: string } | undefined;
      if (existingEmail) {
        throw Object.assign(new Error('Un compte client existe déjà avec cette adresse e-mail.'), {
          status: 409,
          code: 'EMAIL_ALREADY_USED',
        });
      }

      const existingPhone = db
        .prepare(`SELECT id FROM customer_accounts WHERE phone_normalized = ?`)
        .get(phoneNormalized) as { id: string } | undefined;
      if (existingPhone) {
        throw Object.assign(new Error('Un compte client existe déjà avec ce numéro de téléphone.'), {
          status: 409,
          code: 'PHONE_ALREADY_USED',
        });
      }

      // Rattachement automatique à la fiche client si ce numéro avait déjà commandé auparavant
      const existingCustomer = db
        .prepare(`SELECT id FROM customers WHERE phone_normalized = ?`)
        .get(phoneNormalized) as { id: string } | undefined;

      let customerId: string;
      if (existingCustomer) {
        customerId = existingCustomer.id;
        db.prepare(
          `UPDATE customers SET full_name = ?, city = COALESCE(NULLIF(?, ''), city), neighborhood = COALESCE(NULLIF(?, ''), neighborhood), updated_at = datetime('now') WHERE id = ?`
        ).run(fullName, zoneRow?.city || '', zoneRow?.neighborhood || '', customerId);
      } else {
        customerId = crypto.randomUUID();
        db.prepare(
          `INSERT INTO customers (id, full_name, phone_normalized, city, neighborhood) VALUES (?, ?, ?, ?, ?)`
        ).run(customerId, fullName, phoneNormalized, zoneRow?.city || 'Abidjan', zoneRow?.neighborhood || '');
      }

      const newAccountId = crypto.randomUUID();
      db.prepare(
        `INSERT INTO customer_accounts (
          id, customer_id, first_name, last_name, email, phone_normalized,
          password_hash, default_zone_id, default_address, default_landmark,
          is_active, last_login_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, datetime('now'))`
      ).run(
        newAccountId,
        customerId,
        input.first_name,
        input.last_name,
        emailNormalized,
        phoneNormalized,
        passwordHash,
        zoneRow?.id || null,
        input.default_address || '',
        input.default_landmark || ''
      );

      return newAccountId;
    });

    const customer = getCustomerAccountById(accountId);
    if (!customer) {
      res.status(500).json({
        success: false,
        code: 'ACCOUNT_CREATION_ERROR',
        message: 'Impossible de charger le compte créé.',
        request_id: req.requestId,
      });
      return;
    }

    const token = signCustomerSessionToken(accountId);
    setCustomerSessionCookie(req, res, token);

    res.status(201).json({
      success: true,
      data: { token, customer },
      message: 'Compte client créé avec succès',
      request_id: req.requestId,
    });
  } catch (err: unknown) {
    const e = err as { status?: number; code?: string; message?: string };
    res.status(e.status || 500).json({
      success: false,
      code: e.code || 'REGISTER_ERROR',
      message: e.message || 'Impossible de créer le compte client',
      request_id: req.requestId,
    });
  }
});

customerAuthRouter.post('/login', rateLimit('customer_login', 15, 5 * 60_000), (req: AuthedRequest, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      code: 'VALIDATION_ERROR',
      message: parsed.error.issues[0]?.message || 'Identifiants invalides',
      request_id: req.requestId,
    });
    return;
  }

  const rawIdentifier = (parsed.data.identifier || parsed.data.email || parsed.data.phone || '').trim();
  const isEmail = rawIdentifier.includes('@');
  const lookupKey = isEmail ? rawIdentifier.toLowerCase() : normalizePhone(rawIdentifier);
  const lockoutKey = `customer:${lookupKey}`;

  const lock = checkLoginLockout(lockoutKey);
  if (lock.locked) {
    res.setHeader('Retry-After', String(lock.retryAfterSec));
    res.status(429).json({
      success: false,
      code: 'ACCOUNT_LOCKED',
      message: `Trop de tentatives échouées. Réessayez dans ${Math.ceil(lock.retryAfterSec / 60)} minute(s).`,
      request_id: req.requestId,
    });
    return;
  }

  const row = (
    isEmail
      ? db.prepare(`SELECT id, password_hash, is_active FROM customer_accounts WHERE email = ?`).get(lookupKey)
      : db.prepare(`SELECT id, password_hash, is_active FROM customer_accounts WHERE phone_normalized = ?`).get(lookupKey)
  ) as { id: string; password_hash: string; is_active: number } | undefined;

  const valid = verifyPasswordConstantTime(parsed.data.password, row?.password_hash);
  if (!row || !valid || row.is_active !== 1) {
    recordLoginFailure(lockoutKey);
    res.status(401).json({
      success: false,
      code: 'INVALID_CREDENTIALS',
      message: 'Identifiant ou mot de passe incorrect.',
      request_id: req.requestId,
    });
    return;
  }

  clearLoginFailures(lockoutKey);
  db.prepare(`UPDATE customer_accounts SET last_login_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`).run(
    row.id
  );

  const customer = getCustomerAccountById(row.id);
  if (!customer) {
    res.status(401).json({
      success: false,
      code: 'INVALID_CREDENTIALS',
      message: 'Compte client indisponible.',
      request_id: req.requestId,
    });
    return;
  }

  const token = signCustomerSessionToken(row.id);
  setCustomerSessionCookie(req, res, token);

  res.json({
    success: true,
    data: { token, customer },
    message: 'Connexion réussie',
    request_id: req.requestId,
  });
});

customerAuthRouter.post('/logout', (req: AuthedRequest, res) => {
  const { token } = extractCustomerToken(req);
  if (token) {
    const verified = verifyCustomerSessionToken(token);
    if (verified) {
      revokeSessionToken(verified.jti, verified.exp);
    }
  }
  clearCustomerSessionCookie(req, res);
  res.json({
    success: true,
    data: { logged_out: true },
    message: 'Déconnexion effectuée',
    request_id: req.requestId,
  });
});

customerAuthRouter.get('/me', requireCustomerAuth, (req: AuthedRequest, res) => {
  res.json({
    success: true,
    data: req.customer,
    request_id: req.requestId,
  });
});

customerAuthRouter.patch('/me', requireCustomerAuth, (req: AuthedRequest, res) => {
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      code: 'VALIDATION_ERROR',
      message: parsed.error.issues[0]?.message || 'Données de profil invalides',
      request_id: req.requestId,
    });
    return;
  }

  const input = parsed.data;
  const current = req.customer!;
  const zoneId = input.default_zone_id && input.default_zone_id.length > 0 ? input.default_zone_id : null;
  let zoneRow: { id: string; city: string; neighborhood: string } | undefined;

  if (zoneId) {
    zoneRow = db
      .prepare(`SELECT id, city, neighborhood FROM delivery_zones WHERE id = ? AND is_active = 1`)
      .get(zoneId) as { id: string; city: string; neighborhood: string } | undefined;
    if (!zoneRow) {
      res.status(400).json({
        success: false,
        code: 'INVALID_ZONE',
        message: 'Zone de livraison invalide.',
        request_id: req.requestId,
      });
      return;
    }
  }

  const fullName = `${input.first_name} ${input.last_name}`.trim();
  runInTransaction(() => {
    db.prepare(
      `UPDATE customer_accounts
       SET first_name = ?, last_name = ?, default_zone_id = ?, default_address = ?, default_landmark = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      input.first_name,
      input.last_name,
      zoneRow?.id || null,
      input.default_address || '',
      input.default_landmark || '',
      current.id
    );

    db.prepare(
      `UPDATE customers
       SET full_name = ?, city = COALESCE(NULLIF(?, ''), city), neighborhood = COALESCE(NULLIF(?, ''), neighborhood), updated_at = datetime('now')
       WHERE id = ?`
    ).run(fullName, zoneRow?.city || '', zoneRow?.neighborhood || '', current.customer_id);
  });

  const updated = getCustomerAccountById(current.id);
  res.json({
    success: true,
    data: updated,
    message: 'Profil mis à jour',
    request_id: req.requestId,
  });
});

customerAuthRouter.get('/orders', requireCustomerAuth, (req: AuthedRequest, res) => {
  const current = req.customer!;
  const orders = db
    .prepare(
      `SELECT o.id, o.order_number, o.customer_name, o.customer_phone,
              o.delivery_city, o.delivery_commune, o.delivery_neighborhood,
              o.delivery_address, o.delivery_landmark,
              o.subtotal_xof, o.delivery_fee_xof, o.total_xof,
              o.status, o.payment_method, o.payment_status, o.created_at,
              (SELECT COALESCE(SUM(oi.quantity), 0) FROM order_items oi WHERE oi.order_id = o.id) AS items_count
       FROM orders o
       WHERE o.customer_id = ?
       ORDER BY o.created_at DESC
       LIMIT 50`
    )
    .all(current.customer_id);

  res.json({
    success: true,
    data: orders,
    request_id: req.requestId,
  });
});
