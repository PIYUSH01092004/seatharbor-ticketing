import { ConflictException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { BookingsService } from '../../src/modules/bookings/bookings.service.js';

describe('BookingsService Idempotency (TDD Spec)', () => {
  const fixedNow = new Date('2026-12-12T10:00:00.000Z');

  it('replays cached booking snapshot without deducting seats again when idempotency key and payload match', async () => {
    const requestHash = createHash('sha256')
      .update(JSON.stringify({ eventId: 'evt-1', tickets: 2 }))
      .digest('hex');

    const cachedResponse = {
      id: 'bkg-original',
      bookingReference: 'SH-ORIG001',
      userId: 'user-1',
      eventId: 'evt-1',
      ticketCount: 2,
      unitPriceCents: 3000,
      totalPriceCents: 6000,
      unitPrice: 30,
      totalPrice: 60,
      currency: 'USD',
      status: 'CONFIRMED',
      bookedAt: fixedNow.toISOString(),
      cancelledAt: null,
      idempotentReplay: false,
    };

    const lockedEvent = {
      id: 'evt-1',
      event_code: 'EVT-1',
      name: 'Symphony Gala',
      venue: 'Main Hall',
      category: 'CONCERT',
      starts_at: new Date('2026-12-25T19:00:00.000Z'),
      ticket_price_cents: 3000,
      currency: 'USD',
      total_seats: 100,
      available_seats: 10,
      status: 'PUBLISHED',
    };

    const tx = {
      $executeRaw: vi.fn().mockResolvedValue(0),
      $queryRaw: vi
        .fn()
        .mockResolvedValueOnce([lockedEvent]) // 1. SELECT ... FROM events FOR UPDATE
        .mockResolvedValueOnce([]), // 2. INSERT ... ON CONFLICT DO NOTHING returns empty
      bookingIdempotencyKey: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'idem-1',
          userId: 'user-1',
          key: 'checkout-key-123',
          requestHash,
          bookingId: 'bkg-original',
          responseStatus: 201,
          responseBody: cachedResponse,
          expiresAt: new Date('2026-12-13T10:00:00.000Z'),
        }),
      },
      event: { update: vi.fn() },
      booking: { create: vi.fn(), findUnique: vi.fn().mockResolvedValue(null) },
      auditLog: { create: vi.fn() },
    };

    const prisma = {
      $transaction: vi
        .fn()
        .mockImplementation(async (cb: (client: typeof tx) => unknown) => cb(tx)),
    };

    const service = new BookingsService(prisma as never, { now: () => fixedNow } as never);
    const replayed = await service.bookTickets(
      'evt-1',
      2,
      { id: 'user-1', role: 'USER' },
      'checkout-key-123',
      'req-replay',
    );

    expect(tx.event.update).not.toHaveBeenCalled();
    expect(tx.booking.create).not.toHaveBeenCalled();
    expect(replayed.id).toBe('bkg-original');
    expect(replayed.idempotentReplay).toBe(true);
  });

  it('throws ConflictException when reusing an idempotency key with a different payload', async () => {
    const originalHash = createHash('sha256')
      .update(JSON.stringify({ eventId: 'evt-1', tickets: 2 }))
      .digest('hex');

    const tx = {
      $executeRaw: vi.fn().mockResolvedValue(0),
      $queryRaw: vi
        .fn()
        .mockResolvedValueOnce([
          {
            id: 'evt-1',
            event_code: 'EVT-1',
            name: 'Symphony Gala',
            venue: 'Main Hall',
            category: 'CONCERT',
            starts_at: new Date('2026-12-25T19:00:00.000Z'),
            ticket_price_cents: 3000,
            currency: 'USD',
            total_seats: 100,
            available_seats: 10,
            status: 'PUBLISHED',
          },
        ])
        .mockResolvedValueOnce([]),
      bookingIdempotencyKey: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'idem-1',
          userId: 'user-1',
          key: 'checkout-key-123',
          requestHash: originalHash,
          bookingId: 'bkg-original',
          responseStatus: 201,
          responseBody: { id: 'bkg-original' },
          expiresAt: new Date('2026-12-13T10:00:00.000Z'),
        }),
      },
      event: { update: vi.fn() },
      booking: { create: vi.fn() },
      auditLog: { create: vi.fn() },
    };

    const prisma = {
      $transaction: vi
        .fn()
        .mockImplementation(async (cb: (client: typeof tx) => unknown) => cb(tx)),
    };

    const service = new BookingsService(prisma as never, { now: () => fixedNow } as never);
    await expect(
      service.bookTickets('evt-1', 4, { id: 'user-1', role: 'USER' }, 'checkout-key-123'),
    ).rejects.toThrow(ConflictException);
    expect(tx.booking.create).not.toHaveBeenCalled();
  });
});
