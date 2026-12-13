import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startLocalPostgres, stopLocalPostgres } from './pg-helper.mjs';
import { resetE2eDatabase } from './e2e-db-reset.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const apiDir = path.join(rootDir, 'apps', 'api');
const webDir = path.join(rootDir, 'apps', 'web');

const apiPort = 3100;
const webPort = 4173;
const pgPort = 5443;

function waitForUrl(url, timeoutMs = 30_000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = async () => {
      try {
        const res = await fetch(url);
        if (res.ok) {
          resolve();
          return;
        }
      } catch {
        // retry
      }
      if (Date.now() - start > timeoutMs) {
        reject(new Error(`Timed out waiting for ${url}`));
        return;
      }
      setTimeout(attempt, 400);
    };
    void attempt();
  });
}

function isPortOpen(port) {
  return new Promise((resolve) => {
    const sock = new net.Socket();
    sock.setTimeout(400);
    sock.once('connect', () => {
      sock.destroy();
      resolve(true);
    });
    sock.once('error', () => {
      sock.destroy();
      resolve(false);
    });
    sock.once('timeout', () => {
      sock.destroy();
      resolve(false);
    });
    sock.connect(port, '127.0.0.1');
  });
}

async function main() {
  let pgInstance = null;
  let databaseUrl = process.env.TEST_DATABASE_URL;

  if (databaseUrl) {
    try {
      const u = new URL(databaseUrl);
      if (!(await isPortOpen(Number(u.port || 5432)))) {
        databaseUrl = undefined;
      }
    } catch {
      databaseUrl = undefined;
    }
  }

  if (!databaseUrl) {
    const dataDir = path.join(rootDir, '.postgres-test-data', `e2e-${process.pid}`);
    fs.rmSync(dataDir, { recursive: true, force: true });
    pgInstance = await startLocalPostgres({
      dataDir,
      port: pgPort,
      user: 'seatharbor',
      password: 'seatharbor_e2e_password',
      database: 'seatharbor_e2e',
      persistent: false,
      silent: true,
    });
    databaseUrl = pgInstance.databaseUrl;
  }

  const sharedEnv = {
    ...process.env,
    NODE_ENV: 'development',
    PORT: String(apiPort),
    DATABASE_URL: databaseUrl,
    JWT_SECRET: 'e2e-seatharbor-jwt-secret-key-minimum-32-chars',
    JWT_ISSUER: 'seatharbor-api',
    JWT_AUDIENCE: 'seatharbor-web',
    JWT_EXPIRES_IN: '1h',
    CORS_ORIGIN: `http://127.0.0.1:${webPort},http://localhost:${webPort}`,
    THROTTLE_LIMIT: '5000',
    AUTH_THROTTLE_LIMIT: '1000',
    ENABLE_SWAGGER: 'true',
    E2E_API_URL: `http://127.0.0.1:${apiPort}`,
    E2E_BASE_URL: `http://127.0.0.1:${webPort}`,
  };

  let apiProc = null;
  let webProc = null;

  try {
    const prismaCli = path.join(rootDir, 'node_modules', 'prisma', 'build', 'index.js');
    const tsxCli = path.join(rootDir, 'node_modules', 'tsx', 'dist', 'cli.mjs');

    console.log('1/4 Running migrations and seeding E2E PostgreSQL database...');
    execFileSync(
      process.execPath,
      [prismaCli, 'migrate', 'deploy', '--config', 'prisma.config.ts'],
      { cwd: apiDir, env: sharedEnv, stdio: 'inherit' },
    );

    await resetE2eDatabase(databaseUrl);

    execFileSync(process.execPath, [tsxCli, 'prisma/seed.ts'], {
      cwd: apiDir,
      env: sharedEnv,
      stdio: 'inherit',
    });

    console.log('2/4 Starting compiled NestJS API and Vite preview...');
    apiProc = spawn(process.execPath, ['dist/main.js'], {
      cwd: apiDir,
      env: sharedEnv,
      stdio: 'inherit',
    });
    await waitForUrl(`http://127.0.0.1:${apiPort}/api/health`, 30_000);

    const viteBin = path.join(rootDir, 'node_modules', 'vite', 'bin', 'vite.js');
    webProc = spawn(
      process.execPath,
      [viteBin, 'preview', '--host', '127.0.0.1', '--port', String(webPort), '--strictPort'],
      {
        cwd: webDir,
        env: sharedEnv,
        stdio: 'inherit',
      },
    );
    await waitForUrl(`http://127.0.0.1:${webPort}`, 30_000);

    console.log('3/4 Running Playwright E2E, Accessibility, and Screenshot Suite...');
    const playwrightBin = path.join(rootDir, 'node_modules', '@playwright', 'test', 'cli.js');
    execFileSync(
      process.execPath,
      [playwrightBin, 'test'],
      { cwd: rootDir, env: sharedEnv, stdio: 'inherit' },
    );

    console.log('4/4 Playwright E2E suite completed successfully.');
  } finally {
    if (webProc && !webProc.killed) webProc.kill('SIGTERM');
    if (apiProc && !apiProc.killed) apiProc.kill('SIGTERM');
    if (pgInstance) await stopLocalPostgres(pgInstance);
    fs.rmSync(path.join(rootDir, 'debug.log'), { force: true });
  }
}

main().catch((err) => {
  console.error('E2E runner failed:', err);
  process.exitCode = 1;
});
