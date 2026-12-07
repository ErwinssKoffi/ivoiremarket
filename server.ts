import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { db, initDatabase } from './server/db.ts';
import { type AuthedRequest } from './server/auth.ts';
import { publicRouter } from './server/routes/public.ts';
import { adminRouter } from './server/routes/admin.ts';

async function startServer() {
  initDatabase();

  const app = express();
  const PORT = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // En-têtes de sécurité HTTP & non-mise en cache des routes admin
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (isProd) {
      res.setHeader('X-Frame-Options', 'DENY');
    }
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (
      req.path.startsWith('/api/v1/admin') ||
      req.path.startsWith('/admin') ||
      req.path.startsWith('/api/v1/auth') ||
      req.path === '/connexion' ||
      req.path === '/inscription' ||
      req.path === '/mon-compte'
    ) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    }
    next();
  });

  // Request ID & logs structurés JSON
  app.use((req: AuthedRequest, res, next) => {
    const rid = (req.headers['x-request-id'] as string) || crypto.randomUUID();
    req.requestId = rid;
    res.setHeader('X-Request-Id', rid);
    const start = Date.now();
    res.on('finish', () => {
      if (req.path.startsWith('/api/') || req.path === '/health' || req.path === '/ready') {
        console.log(
          JSON.stringify({
            ts: new Date().toISOString(),
            request_id: rid,
            method: req.method,
            path: req.path,
            status: res.statusCode,
            latency_ms: Date.now() - start,
          })
        );
      }
    });
    next();
  });

  // Endpoints de santé
  app.get('/health', (req: AuthedRequest, res) => {
    res.json({ success: true, data: { status: 'ok' }, request_id: req.requestId });
  });

  app.get('/ready', (req: AuthedRequest, res) => {
    try {
      db.prepare('SELECT 1').get();
      res.json({ success: true, data: { status: 'ready' }, request_id: req.requestId });
    } catch {
      res.status(503).json({ success: false, code: 'DB_UNAVAILABLE', message: 'Base inaccessible', request_id: req.requestId });
    }
  });

  // Sitemap SEO dynamique
  app.get('/sitemap.xml', (req, res) => {
    const baseUrl = (process.env.APP_URL || `${req.protocol}://${req.get('host') || 'ivoiremarche.ci'}`).replace(/\/+$/, '');
    const escapeXml = (s: string) =>
      s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    const staticPaths = ['/', '/boutique', '/categories', '/livraison', '/suivi-commande', '/faq', '/contact', '/a-propos'];
    const cats = db.prepare(`SELECT slug, updated_at FROM categories WHERE is_active = 1`).all() as Array<{ slug: string; updated_at: string }>;
    const prods = db
      .prepare(`SELECT slug, updated_at FROM products WHERE status = 'published' AND is_active = 1`)
      .all() as Array<{ slug: string; updated_at: string }>;

    const urls = [
      ...staticPaths.map((p) => `<url><loc>${escapeXml(baseUrl + p)}</loc><changefreq>weekly</changefreq></url>`),
      ...cats.map((c) => `<url><loc>${escapeXml(`${baseUrl}/categorie/${c.slug}`)}</loc><changefreq>weekly</changefreq></url>`),
      ...prods.map((p) => `<url><loc>${escapeXml(`${baseUrl}/produit/${p.slug}`)}</loc><changefreq>daily</changefreq></url>`),
    ];

    res.type('application/xml').send(
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>`
    );
  });

  // API v1
  app.use('/api/v1', publicRouter);
  app.use('/api/v1/admin', adminRouter);

  // Vite dev middleware ou build statique production
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { index: false }));
    app.use((_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build introuvable');
      }
    });
  }

  // Gestion d'erreur globale (sans exposition interne)
  app.use((err: Error, req: AuthedRequest, res: express.Response, _next: express.NextFunction) => {
    console.error(JSON.stringify({ ts: new Date().toISOString(), request_id: req.requestId, error: err.message }));
    res.status(500).json({
      success: false,
      code: 'INTERNAL_ERROR',
      message: 'Une erreur interne est survenue.',
      request_id: req.requestId,
    });
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(JSON.stringify({ ts: new Date().toISOString(), event: 'server_started', port: PORT, mode: isProd ? 'production' : 'development' }));
  });
}

startServer();
