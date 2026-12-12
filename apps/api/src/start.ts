import { execFileSync, type ExecFileSyncOptions } from 'node:child_process';
import path from 'node:path';

export interface StartupDeps {
  prismaConfigPath?: string;
  resolvePrismaCli?: () => string;
  execFileFn?: (file: string, args: string[], options: ExecFileSyncOptions) => unknown;
  importMainFn?: () => Promise<unknown>;
}

/**
 * Runs pending Prisma migrations before loading the API server entrypoint so
 * container runtimes without shell wrappers or separate pre-deploy hooks boot safely.
 */
export async function runStartup(deps: StartupDeps = {}): Promise<void> {
  const prismaConfigPath =
    deps.prismaConfigPath ?? path.resolve(__dirname, '..', 'prisma.config.ts');
  const resolvePrismaCli =
    deps.resolvePrismaCli ?? (() => require.resolve('prisma/build/index.js'));
  const execFileFn = deps.execFileFn ?? execFileSync;
  const importMainFn = deps.importMainFn ?? (() => import('./main.js'));

  const prismaCli = resolvePrismaCli();
  execFileFn(process.execPath, [prismaCli, 'migrate', 'deploy', '--config', prismaConfigPath], {
    cwd: path.dirname(prismaConfigPath),
    env: process.env,
    stdio: 'inherit',
  });

  await importMainFn();
}

const entryArg = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (typeof __filename === 'string' && entryArg === path.resolve(__filename)) {
  runStartup().catch((err: unknown) => {
    console.error('Container startup failed:', err);
    process.exit(1);
  });
}
