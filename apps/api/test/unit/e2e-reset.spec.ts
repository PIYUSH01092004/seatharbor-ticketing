import { describe, expect, it, vi } from 'vitest';
import { resetE2eDatabase } from '../../../../scripts/e2e-db-reset.mjs';

describe('E2E database isolation reset helper (TDD Red-Green-Refactor)', () => {
  it('connects, truncates all application tables with cascade, and always closes client', async () => {
    const calls: string[] = [];
    const mockClient = {
      connect: vi.fn(async () => {
        calls.push('connect');
      }),
      query: vi.fn(async (sql: string) => {
        calls.push(`query:${sql.includes('TRUNCATE TABLE') ? 'truncate' : 'other'}`);
      }),
      end: vi.fn(async () => {
        calls.push('end');
      }),
    };

    await resetE2eDatabase(
      'postgresql://user:pass@localhost:5432/seatharbor_test',
      function Mock() {
        return mockClient;
      } as never,
    );

    expect(calls).toEqual(['connect', 'query:truncate', 'end']);
    expect(mockClient.query).toHaveBeenCalledWith(
      expect.stringContaining('"booking_idempotency_keys"'),
    );
  });

  it('still closes pg client if truncate fails', async () => {
    const mockClient = {
      connect: vi.fn(async () => undefined),
      query: vi.fn(async () => {
        throw new Error('truncate permission denied');
      }),
      end: vi.fn(async () => undefined),
    };

    await expect(
      resetE2eDatabase('postgresql://user:pass@localhost:5432/seatharbor_test', function Mock() {
        return mockClient;
      } as never),
    ).rejects.toThrow('truncate permission denied');

    expect(mockClient.end).toHaveBeenCalledTimes(1);
  });
});
