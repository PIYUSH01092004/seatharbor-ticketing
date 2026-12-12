import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startLocalPostgres, stopLocalPostgres } from './pg-helper.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const apiDir = path.join(rootDir, 'apps', 'api');
const dataDir = path.join(rootDir, '.postgres-data');

const port = Number(process.env.LOCAL_PG_PORT ?? 5432);
const user = process.env.LOCAL_PG_USER ?? 'seatharbor';
const password = process.env.LOCAL_PG_PASSWORD ?? 'seatharbor_dev_password';
const database = process.env.LOCAL_PG_DB ?? 'seatharbor';

async function main() {
  const instance = await startLocalPostgres({
    dataDir,
    port,
    user,
    password,
    database,
    persistent: true,
  });

  try {
    const prismaCli = path.join(rootDir, 'node_modules', 'prisma', 'build', 'index.js');
    const tsxCli = path.join(rootDir, 'node_modules', 'tsx', 'dist', 'cli.mjs');

    console.log('Applying Prisma migrations to local PostgreSQL...');
    execFileSync(
      process.execPath,
      [prismaCli, 'migrate', 'deploy', '--config', 'prisma.config.ts'],
      {
        cwd: apiDir,
        env: { ...process.env, DATABASE_URL: instance.databaseUrl },
        stdio: 'inherit',
      },
    );

    console.log('Running development seed...');
    execFileSync(process.execPath, [tsxCli, 'prisma/seed.ts'], {
      cwd: apiDir,
      env: { ...process.env, DATABASE_URL: instance.databaseUrl },
      stdio: 'inherit',
    });

    console.log('Local PostgreSQL migration + seed verification passed.');
  } finally {
    await stopLocalPostgres(instance);
  }
}

main()
  .catch((err) => {
    console.error('Database setup failed:', err);
    process.exitCode = 1;
  });
