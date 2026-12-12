import { describe, expect, it, vi } from 'vitest';
import { runStartup } from '../../src/start.js';

describe('Container startup runner (TDD Red-Green-Refactor)', () => {
  it('runs prisma migrate deploy before importing main entrypoint', async () => {
    const order: string[] = [];
    const execFileFn = vi.fn(() => {
      order.push('migrate');
    });
    const importMainFn = vi.fn(async () => {
      order.push('main');
    });

    await runStartup({
      prismaConfigPath: '/app/apps/api/prisma.config.ts',
      resolvePrismaCli: () => '/app/node_modules/prisma/build/index.js',
      execFileFn,
      importMainFn,
    });

    expect(order).toEqual(['migrate', 'main']);
    expect(execFileFn).toHaveBeenCalledWith(
      process.execPath,
      [
        '/app/node_modules/prisma/build/index.js',
        'migrate',
        'deploy',
        '--config',
        '/app/apps/api/prisma.config.ts',
      ],
      expect.objectContaining({
        cwd: '/app/apps/api',
        stdio: 'inherit',
      }),
    );
  });

  it('aborts startup without starting API server when migration fails', async () => {
    const execFileFn = vi.fn(() => {
      throw new Error('P1001: Can not reach database server');
    });
    const importMainFn = vi.fn(async () => undefined);

    await expect(
      runStartup({
        prismaConfigPath: '/app/apps/api/prisma.config.ts',
        resolvePrismaCli: () => '/app/node_modules/prisma/build/index.js',
        execFileFn,
        importMainFn,
      }),
    ).rejects.toThrow('P1001');

    expect(importMainFn).not.toHaveBeenCalled();
  });
});
