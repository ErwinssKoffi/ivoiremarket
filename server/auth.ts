import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { db } from './db.ts';

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
export const ADMIN_SESSION_COOKIE = 'im_admin_session';
const SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 heures
const MAX_LOGIN_FAILURES = 5;
const LOCKOUT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  roles: string[];
}

export interface AuthedRequest extends Request {
  user?: AuthUser;
  requestId?: string;
  sessionToken?: string;
  sessionJti?: string;
  sessionExp?: number;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

const DUMMY_PASSWORD_HASH = hashPassword(crypto.randomBytes(24).toString('hex'));

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const actualBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

// Exécute toujours scrypt pour éviter l'énumération d'emails par mesure de latence.
export function verifyPasswordConstantTime(password: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || !storedHash.includes(':')) {
    verifyPassword(password, DUMMY_PASSWORD_HASH);
    return false;
  }
  return verifyPassword(password, storedHash);
}

export function validateStrongPassword(password: string): string | null {
  if (password.length < 12) {
    return 'Le mot de passe doit contenir au moins 12 caractères.';
  }
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/\d/.test(password)) {
    return 'Le mot de passe doit contenir au moins une majuscule, une minuscule et un chiffre.';
  }
  return null;
}

export function signSessionToken(userId: string): string {
  const now = Date.now();
  const payload = Buffer.from(
    JSON.stringify({
      sub: userId,
      iat: now,
      exp: now + SESSION_TTL_MS,
      jti: crypto.randomUUID(),
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string): { sub: string; jti: string; exp: number } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      sub: string;
      jti?: string;
      exp: number;
    };
    if (!parsed.sub || !parsed.jti || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return null;
    }
    const revoked = db.prepare(`SELECT 1 FROM revoked_tokens WHERE jti = ?`).get(parsed.jti);
    if (revoked) {
      return null;
    }
    return { sub: parsed.sub, jti: parsed.jti, exp: parsed.exp };
  } catch {
    return null;
  }
}

export function revokeSessionToken(jti: string, expiresAt: number): void {
  db.prepare(`DELETE FROM revoked_tokens WHERE expires_at < ?`).run(Date.now());
  db.prepare(`INSERT OR IGNORE INTO revoked_tokens (jti, expires_at) VALUES (?, ?)`).run(jti, expiresAt);
}

function parseCookies(header: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!header) return cookies;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        cookies[key] = decodeURIComponent(val);
      } catch {
        cookies[key] = val;
      }
    }
  }
  return cookies;
}

function isHttpsRequest(req: Request): boolean {
  return process.env.NODE_ENV === 'production' || req.secure || req.headers['x-forwarded-proto'] === 'https';
}

export function setAdminSessionCookie(req: Request, res: Response, token: string): void {
  const parts = [
    `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'SameSite=Strict',
    'Path=/api/v1/admin',
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function clearAdminSessionCookie(req: Request, res: Response): void {
  const parts = [
    `${ADMIN_SESSION_COOKIE}=`,
    'HttpOnly',
    'SameSite=Strict',
    'Path=/api/v1/admin',
    'Max-Age=0',
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure');
  }
  res.append('Set-Cookie', parts.join('; '));
}

// Verrouillage progressif par compte email contre le brute-force
const loginFailures = new Map<string, { count: number; lockedUntil: number; windowStart: number }>();

export function checkLoginLockout(email: string): { locked: boolean; retryAfterSec: number } {
  const key = email.toLowerCase();
  const entry = loginFailures.get(key);
  if (!entry) return { locked: false, retryAfterSec: 0 };
  const now = Date.now();
  if (entry.lockedUntil > now) {
    return { locked: true, retryAfterSec: Math.ceil((entry.lockedUntil - now) / 1000) };
  }
  if (now - entry.windowStart > LOCKOUT_WINDOW_MS) {
    loginFailures.delete(key);
  }
  return { locked: false, retryAfterSec: 0 };
}

export function recordLoginFailure(email: string): boolean {
  const key = email.toLowerCase();
  const now = Date.now();
  const current = loginFailures.get(key);
  if (!current || now - current.windowStart > LOCKOUT_WINDOW_MS) {
    loginFailures.set(key, { count: 1, lockedUntil: 0, windowStart: now });
    return false;
  }
  current.count += 1;
  if (current.count >= MAX_LOGIN_FAILURES) {
    current.lockedUntil = now + LOCKOUT_WINDOW_MS;
    return true;
  }
  return false;
}

export function clearLoginFailures(email: string): void {
  loginFailures.delete(email.toLowerCase());
}

export function getUserWithRoles(userId: string): AuthUser | null {
  const profile = db
    .prepare('SELECT id, email, full_name, is_active FROM user_profiles WHERE id = ?')
    .get(userId) as { id: string; email: string; full_name: string; is_active: number } | undefined;

  if (!profile || profile.is_active !== 1) return null;

  const roleRows = db.prepare('SELECT role FROM user_roles WHERE user_id = ?').all(profile.id) as Array<{
    role: string;
  }>;
  return {
    id: profile.id,
    email: profile.email,
    fullName: profile.full_name,
    roles: roleRows.map((r) => r.role),
  };
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[ADMIN_SESSION_COOKIE] || '';
  const usingCookie = !bearerToken && Boolean(cookieToken);
  const token = bearerToken || cookieToken;

  if (!token) {
    res.status(401).json({
      success: false,
      code: 'UNAUTHORIZED',
      message: 'Authentification requise',
      request_id: req.requestId,
    });
    return;
  }

  // Protection CSRF sur les mutations authentifiées par cookie
  if (usingCookie && !['GET', 'HEAD', 'OPTIONS'].includes(req.method.toUpperCase())) {
    const requestedWith = String(req.headers['x-requested-with'] || '');
    const origin = req.headers.origin;
    const host = req.headers.host;
    let originValid = true;
    if (origin && host) {
      try {
        originValid = new URL(origin).host === host;
      } catch {
        originValid = false;
      }
    }
    if (requestedWith !== 'XMLHttpRequest' || !originValid) {
      res.status(403).json({
        success: false,
        code: 'CSRF_VALIDATION_FAILED',
        message: 'Requête refusée par la protection CSRF.',
        request_id: req.requestId,
      });
      return;
    }
  }

  const verified = verifySessionToken(token);
  if (!verified) {
    if (usingCookie) {
      clearAdminSessionCookie(req, res);
    }
    res.status(401).json({
      success: false,
      code: 'INVALID_TOKEN',
      message: 'Session invalide, révoquée ou expirée',
      request_id: req.requestId,
    });
    return;
  }

  const user = getUserWithRoles(verified.sub);
  if (!user || user.roles.length === 0) {
    res.status(403).json({
      success: false,
      code: 'FORBIDDEN',
      message: 'Compte administrateur inactif ou sans rôle',
      request_id: req.requestId,
    });
    return;
  }

  req.user = user;
  req.sessionToken = token;
  req.sessionJti = verified.jti;
  req.sessionExp = verified.exp;
  next();
}

export function requireRoles(allowed: string[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const userRoles = req.user?.roles || [];
    if (userRoles.includes('owner') || userRoles.some((r) => allowed.includes(r))) {
      next();
      return;
    }
    res.status(403).json({
      success: false,
      code: 'INSUFFICIENT_ROLE',
      message: 'Autorisation insuffisante pour cette opération',
      request_id: req.requestId,
    });
  };
}

// Simple rate limiter in-memory per IP + bucket
const hits = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(bucket: string, maxRequests: number, windowMs: number) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const key = `${bucket}:${req.ip || 'local'}`;
    const now = Date.now();
    const record = hits.get(key);
    if (!record || record.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (record.count >= maxRequests) {
      res.status(429).json({
        success: false,
        code: 'RATE_LIMITED',
        message: 'Trop de tentatives. Veuillez patienter quelques instants.',
        request_id: req.requestId,
      });
      return;
    }
    record.count += 1;
    next();
  };
}
