import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startLocalPostgres, stopLocalPostgres } from './pg-helper.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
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

  console.log(`Local PostgreSQL running on ${instance.databaseUrl}`);
  console.log(`Data directory: ${dataDir}`);
  console.log('Press Ctrl+C to stop PostgreSQL cleanly.');

  const shutdown = async () => {
    await stopLocalPostgres(instance);
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Failed to start local PostgreSQL:', err);
  process.exit(1);
});
