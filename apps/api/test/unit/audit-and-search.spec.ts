import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { redactSensitiveFields } from '../../src/modules/audit/audit.service.js';
import { EventsService } from '../../src/modules/events/events.service.js';

describe('Audit Redaction & Event Search Validation (TDD)', () => {
  it('redacts passwords, tokens, and secrets recursively before writing audit snapshots', () => {
    const redacted = redactSensitiveFields({
      email: 'user@example.com',
      password: 'PlainPassword123',
      nested: {
        accessToken: 'jwt-secret-token',
        passwordHash: '$argon2id$abc',
        safeField: 'preserved',
      },
    }) as Record<string, unknown>;

    expect(redacted.email).toBe('user@example.com');
    expect(redacted.password).toBe('[REDACTED]');
    expect((redacted.nested as Record<string, unknown>).accessToken).toBe('[REDACTED]');
    expect((redacted.nested as Record<string, unknown>).passwordHash).toBe('[REDACTED]');
    expect((redacted.nested as Record<string, unknown>).safeField).toBe('preserved');
  });

  it('validates search filter ranges and builds combined Prisma filter clauses', async () => {
    const fixedNow = new Date('2026-12-12T10:00:00.000Z');
    const prisma = {
      event: {
        findMany: vi.fn().mockResolvedValue([]),
        count: vi.fn().mockResolvedValue(0),
      },
    };
    const service = new EventsService(prisma as never, { now: () => fixedNow } as never);

    await expect(service.searchEvents({ minPrice: 100, maxPrice: 20 })).rejects.toThrow(
      BadRequestException,
    );

    await expect(
      service.searchEvents({
        dateFrom: '2026-12-30T00:00:00Z',
        dateTo: '2026-12-20T00:00:00Z',
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(service.searchEvents({ category: 'unknown-type' })).rejects.toThrow(
      BadRequestException,
    );

    const res = await service.searchEvents({
      name: 'Summit',
      venue: 'Bengaluru',
      category: 'conferences',
      minPrice: 50,
      maxPrice: 200,
      page: 1,
      limit: 100, // Clamped to max 50
    });

    expect(res.meta.limit).toBe(50);
    expect(prisma.event.findMany).toHaveBeenCalledTimes(1);
  });
});
