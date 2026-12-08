import 'dotenv/config';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const backendRoot = fileURLToPath(new URL('../backend/', import.meta.url));
const databaseURL = process.env.DATABASE_URL?.trim();
const apiPort = process.env.APP_PORT || '8080';
const apiOrigin = `http://127.0.0.1:${apiPort}`;
const apiOnly = process.argv.includes('--api-only');

if (!databaseURL) {
  console.error('DATABASE_URL est requis. Copiez .env.example vers .env et démarrez PostgreSQL avec npm run db:up.');
  process.exit(1);
}

const api = spawn('go', ['run', './cmd/api'], {
  cwd: backendRoot,
  env: {
    ...process.env,
    APP_ENV: process.env.APP_ENV || 'development',
    APP_PORT: apiPort,
  },
  stdio: 'inherit',
});

let vite;
let shuttingDown = false;

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  if (vite) await vite.close();
  if (api.exitCode === null && !api.killed) api.kill(signal);
}

async function waitForApi() {
  const deadline = Date.now() + 30_000;
  let lastFailure = 'aucune réponse';

  while (Date.now() < deadline) {
    if (api.exitCode !== null || api.signalCode !== null) {
      throw new Error('le processus Go s’est arrêté avant de devenir disponible');
    }

    try {
      const response = await fetch(`${apiOrigin}/ready`, {
        signal: AbortSignal.timeout(1_000),
      });
      if (response.ok) return;
      lastFailure = `HTTP ${response.status}`;
    } catch (error) {
      lastFailure = error instanceof Error ? error.message : String(error);
    }

    await new Promise((resolve) => setTimeout(resolve, 300));
  }

  throw new Error(`API Go indisponible sur ${apiOrigin}/ready après 30 s (${lastFailure})`);
}

api.on('error', (error) => {
  console.error(`Impossible de démarrer l'API Go: ${error.message}`);
  process.exitCode = 1;
  void shutdown('SIGTERM');
});

api.on('exit', (code, signal) => {
  if (shuttingDown) return;
  console.error(`L'API Go s'est arrêtée (code=${code}, signal=${signal}).`);
  process.exitCode = code || 1;
  void shutdown('SIGTERM');
});

process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));

try {
  await waitForApi();
  if (!apiOnly) {
    vite = await createServer({
      configFile: `${projectRoot}/vite.config.ts`,
      root: projectRoot,
    });
    await vite.listen();
    vite.printUrls();
  }
  console.log(`API Go prête: ${apiOrigin}/api/v1`);
} catch (error) {
  console.error(`Impossible de démarrer l'environnement local: ${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
  await shutdown('SIGTERM');
}
