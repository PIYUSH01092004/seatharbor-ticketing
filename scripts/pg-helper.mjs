import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import EmbeddedPostgres from 'embedded-postgres';

const execFileAsync = promisify(execFile);
const __helperDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__helperDir, '..');

function resolvePgCtlPath() {
  if (process.platform === 'win32') {
    return path.join(
      rootDir,
      'node_modules',
      '@embedded-postgres',
      'windows-x64',
      'native',
      'bin',
      'pg_ctl.exe',
    );
  }
  return null;
}

export async function startLocalPostgres({
  dataDir,
  port = 5432,
  user = 'seatharbor',
  password = 'seatharbor_dev_password',
  database = 'seatharbor',
  persistent = true,
  silent = false,
}) {
  fs.mkdirSync(dataDir, { recursive: true });
  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user,
    password,
    port,
    persistent,
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    onLog: (msg) => {
      if (!silent && process.env.DEBUG_PG === 'true') {
        console.log(msg);
      }
    },
    onError: (msg) => {
      if (!silent) {
        console.error(msg);
      }
    },
  });

  if (!fs.existsSync(path.join(dataDir, 'PG_VERSION'))) {
    await pg.initialise();
  }
  await pg.start();

  try {
    await pg.createDatabase(database);
  } catch (err) {
    if (!String(err).includes('already exists')) {
      throw err;
    }
  }

  const databaseUrl = `postgresql://${user}:${password}@localhost:${port}/${database}?schema=public`;
  return { pg, databaseUrl, dataDir, persistent };
}

export async function stopLocalPostgres({ pg, dataDir, persistent = true }) {
  const pgCtlPath = resolvePgCtlPath();
  if (pgCtlPath && fs.existsSync(pgCtlPath) && fs.existsSync(path.join(dataDir, 'postmaster.pid'))) {
    try {
      await execFileAsync(pgCtlPath, ['-D', dataDir, '-m', 'fast', '-w', 'stop'], {
        timeout: 10000,
      });
    } catch {
      // Fallback to library stop below if pg_ctl exited non-zero
    }
  }

  const proc = pg.process;
  if (proc && !proc.killed && proc.exitCode === null) {
    try {
      proc.kill('SIGTERM');
    } catch {
      // ignore
    }
  }
  pg.process = undefined;

  if (!persistent) {
    await fs.promises.rm(dataDir, { recursive: true, force: true }).catch(() => undefined);
  }
}
