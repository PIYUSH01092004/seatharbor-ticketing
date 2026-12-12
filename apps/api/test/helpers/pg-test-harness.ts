import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaPg } from '@prisma/adapter-pg';
import argon2 from 'argon2';
import pg from 'pg';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/bootstrap.js';
import { PrismaClient } from '../../src/generated/prisma/client.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const apiDir = path.resolve(__dirname, '../..');
const rootDir = path.resolve(apiDir, '../..');

function isPortReachable(host: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    socket.setTimeout(500);
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('timeout', () => {
      socket.destroy();
      resolve(false);
    });
    socket.once('error', () => {
      socket.destroy();
      resolve(false);
    });
    socket.connect(port, host);
  });
}

export interface TestDbContext {
  databaseUrl: string;
  prisma: PrismaClient;
  app: INestApplication;
  stop: () => Promise<void>;
  resetDatabase: () => Promise<void>;
}

export async function createRealPostgresTestApp(
  port = 5439,
  options?: { authThrottleLimit?: string; throttleLimit?: string },
): Promise<TestDbContext> {
  const externalUrl = process.env.TEST_DATABASE_URL;
  let databaseUrl: string | undefined;

  if (externalUrl) {
    try {
      const parsed = new URL(externalUrl);
      const reachable = await isPortReachable(parsed.hostname, Number(parsed.port || 5432));
      if (reachable) {
        databaseUrl = externalUrl;
      }
    } catch {
      // Fall back to local real embedded PostgreSQL
    }
  }

  let localPgInstance: { pg: unknown; dataDir: string; persistent: boolean } | null = null;
  let stopHelper: ((inst: unknown) => Promise<void>) | null = null;

  if (!databaseUrl) {
    const pgHelperUrl = path.join(rootDir, 'scripts', 'pg-helper.mjs');
    const helper = (await import(new URL(`file:///${pgHelperUrl.replace(/\\/g, '/')}`).href)) as {
      startLocalPostgres: (opts: Record<string, unknown>) => Promise<{
        pg: unknown;
        databaseUrl: string;
        dataDir: string;
        persistent: boolean;
      }>;
      stopLocalPostgres: (inst: unknown) => Promise<void>;
    };

    const testDataDir = path.join(rootDir, '.postgres-test-data', `run-${port}-${process.pid}`);
    fs.rmSync(testDataDir, { recursive: true, force: true });

    localPgInstance = await helper.startLocalPostgres({
      dataDir: testDataDir,
      port,
      user: 'seatharbor',
      password: 'seatharbor_test_password',
      database: 'seatharbor_test',
      persistent: false,
      silent: true,
    });
    stopHelper = helper.stopLocalPostgres;
    databaseUrl = (localPgInstance as { databaseUrl: string }).databaseUrl;
  }

  process.env.DATABASE_URL = databaseUrl;
  process.env.JWT_SECRET = 'integration-test-jwt-secret-key-at-least-32-chars';
  process.env.JWT_ISSUER = 'seatharbor-api';
  process.env.JWT_AUDIENCE = 'seatharbor-web';
  process.env.JWT_EXPIRES_IN = '1h';
  process.env.THROTTLE_LIMIT = options?.throttleLimit ?? '5000';
  process.env.AUTH_THROTTLE_LIMIT = options?.authThrottleLimit ?? '1000';
  process.env.ENABLE_SWAGGER = 'false';

  const prismaCli = path.join(rootDir, 'node_modules', 'prisma', 'build', 'index.js');
  execFileSync(process.execPath, [prismaCli, 'migrate', 'deploy', '--config', 'prisma.config.ts'], {
    cwd: apiDir,
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: 'pipe',
  });

  const pool = new pg.Pool({ connectionString: databaseUrl, max: 30 });
  const adapter = new PrismaPg(pool);
  const prisma = new PrismaClient({ adapter });

  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  const app = moduleRef.createNestApplication();
  configureApp(app);
  await app.init();

  const resetDatabase = async () => {
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "audit_logs", "booking_idempotency_keys", "saved_events", "bookings", "events", "users" RESTART IDENTITY CASCADE;',
    );
  };

  const stop = async () => {
    await app.close();
    await prisma.$disconnect();
    await pool.end();
    if (localPgInstance && stopHelper) {
      await stopHelper(localPgInstance);
    }
  };

  return { databaseUrl, prisma, app, stop, resetDatabase };
}

export async function createAdminUser(
  prisma: PrismaClient,
  email = 'admin@test.local',
  password = 'AdminPassword123!',
) {
  const passwordHash = await argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 16384,
    timeCost: 2,
    parallelism: 1,
  });
  return prisma.user.create({
    data: {
      email: email.toLowerCase(),
      name: 'Test Admin',
      passwordHash,
      role: 'ADMIN',
    },
  });
}
