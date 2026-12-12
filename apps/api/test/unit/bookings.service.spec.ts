import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { BookingsService } from '../../src/modules/bookings/bookings.service.js';

describe('BookingsService (TDD Spec)', () => {
  const fixedNow = new Date('2026-12-12T10:00:00.000Z');
  const futureStart = new Date('2026-12-25T19:00:00.000Z');
  const pastStart = new Date('2026-12-10T19:00:00.000Z');

  const createTxHarness = (overrides?: {
    eventRow?: Record<string, unknown> | null;
    bookingRow?: Record<string, unknown> | null;
  }) => {
    const defaultEvent = {
      id: 'evt-1',
      event_code: 'EVT-1',
      name: 'Symphony Gala',
      venue: 'Symphony Hall',
      category: 'CONCERT',
      starts_at: futureStart,
      ticket_price_cents: 4999,
      currency: 'USD',
      total_seats: 100,
      available_seats: 5,
      status: 'PUBLISHED',
    };

    const tx = {
      $executeRaw: vi.fn().mockResolvedValue(0),
      $queryRaw: vi.fn().mockImplementation(async () => {
        if (overrides && 'eventRow' in overrides) {
          return overrides.eventRow ? [overrides.eventRow] : [];
        }
        if (overrides && 'bookingRow' in overrides) {
          return overrides.bookingRow ? [overrides.bookingRow] : [];
        }
        return [defaultEvent];
      }),
      bookingIdempotencyKey: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: 'idem-1' }),
        update: vi.fn().mockResolvedValue({ id: 'idem-1' }),
      },
      event: {
        update: vi.fn().mockResolvedValue({ ...defaultEvent, availableSeats: 3 }),
      },
      booking: {
        create: vi.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
          id: 'bkg-1',
          ...data,
          bookedAt: fixedNow,
          cancelledAt: null,
          checkedInAt: null,
          checkedInBy: null,
          event: {
            id: 'evt-1',
            eventCode: 'EVT-1',
            name: 'Symphony Gala',
            venue: 'Symphony Hall',
            category: 'CONCERT',
            startsAt: futureStart,
            ticketPriceCents: 4999,
            currency: 'USD',
            status: 'PUBLISHED',
          },
        })),
        update: vi.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
          id: 'bkg-1',
          bookingReference: 'SH-TEST1234',
          userId: 'user-1',
          eventId: 'evt-1',
          ticketCount: 2,
          unitPriceCents: 4999,
          totalPriceCents: 9998,
          currency: 'USD',
          status: data.status,
          bookedAt: fixedNow,
          cancelledAt: data.cancelledAt,
          checkedInAt: null,
          checkedInBy: null,
          event: {
            id: 'evt-1',
            eventCode: 'EVT-1',
            name: 'Symphony Gala',
            venue: 'Symphony Hall',
            category: 'CONCERT',
            startsAt: futureStart,
            ticketPriceCents: 7500, // Event price changed later; snapshot remains 4999!
            currency: 'USD',
            status: 'PUBLISHED',
          },
        })),
      },
      auditLog: {
        create: vi.fn().mockResolvedValue(undefined),
      },
    };

    const prisma = {
      $transaction: vi
        .fn()
        .mockImplementation(async (cb: (client: typeof tx) => unknown) => cb(tx)),
      booking: {
        findMany: vi.fn(),
        count: vi.fn(),
      },
    };

    const clock = { now: () => fixedNow };
    const service = new BookingsService(prisma as never, clock as never);
    return { service, tx, prisma };
  };

  it('rejects non-integer, zero, or negative ticket counts without touching inventory', async () => {
    const { service, prisma } = createTxHarness();
    for (const bad of [0, -2, 1.5, Number.NaN]) {
      await expect(
        service.bookTickets('evt-1', bad, { id: 'user-1', role: 'USER' }),
      ).rejects.toThrow(BadRequestException);
    }
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects booking when requested tickets exceed available seats without updating inventory', async () => {
    const { service, tx } = createTxHarness();
    await expect(service.bookTickets('evt-1', 6, { id: 'user-1', role: 'USER' })).rejects.toThrow(
      ConflictException,
    );
    expect(tx.event.update).not.toHaveBeenCalled();
    expect(tx.booking.create).not.toHaveBeenCalled();
  });

  it('rejects booking an event whose start time has passed', async () => {
    const { service, tx } = createTxHarness({
      eventRow: {
        id: 'evt-past',
        event_code: 'PAST-1',
        name: 'Past Event',
        venue: 'Hall',
        category: 'THEATRE',
        starts_at: pastStart,
        ticket_price_cents: 2500,
        currency: 'USD',
        total_seats: 50,
        available_seats: 20,
        status: 'PUBLISHED',
      },
    });
    await expect(
      service.bookTickets('evt-past', 1, { id: 'user-1', role: 'USER' }),
    ).rejects.toThrow(ConflictException);
    expect(tx.booking.create).not.toHaveBeenCalled();
  });

  it('persists exact integer snapshot pricing and deducts seats on valid booking', async () => {
    const { service, tx } = createTxHarness();
    const booking = await service.bookTickets(
      'evt-1',
      2,
      { id: 'user-1', role: 'USER' },
      undefined,
      'req-9',
    );

    expect(tx.event.update).toHaveBeenCalledWith({
      where: { id: 'evt-1' },
      data: { availableSeats: { decrement: 2 } },
    });
    expect(booking.ticketCount).toBe(2);
    expect(booking.unitPriceCents).toBe(4999);
    expect(booking.totalPriceCents).toBe(9998);
    expect(booking.unitPrice).toBe(49.99);
    expect(booking.totalPrice).toBe(99.98);
    expect(booking.status).toBe('CONFIRMED');
  });

  it('rejects cancellation by a non-owner with ForbiddenException', async () => {
    const { service, tx } = createTxHarness();
    tx.$queryRaw.mockResolvedValueOnce([
      {
        id: 'bkg-1',
        booking_reference: 'SH-TEST1234',
        user_id: 'user-1',
        event_id: 'evt-1',
        ticket_count: 2,
        unit_price_cents: 4999,
        total_price_cents: 9998,
        currency: 'USD',
        status: 'CONFIRMED',
      },
    ]);

    await expect(service.cancelBooking('bkg-1', { id: 'user-2', role: 'USER' })).rejects.toThrow(
      ForbiddenException,
    );
    expect(tx.booking.update).not.toHaveBeenCalled();
    expect(tx.event.update).not.toHaveBeenCalled();
  });

  it('allows owner cancellation before event start, restores seats, and preserves snapshot price', async () => {
    const { service, tx } = createTxHarness();
    tx.$queryRaw
      .mockResolvedValueOnce([
        {
          id: 'bkg-1',
          booking_reference: 'SH-TEST1234',
          user_id: 'user-1',
          event_id: 'evt-1',
          ticket_count: 2,
          unit_price_cents: 4999,
          total_price_cents: 9998,
          currency: 'USD',
          status: 'CONFIRMED',
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 'evt-1',
          starts_at: futureStart,
          available_seats: 3,
          total_seats: 100,
        },
      ]);

    const cancelled = await service.cancelBooking(
      'bkg-1',
      { id: 'user-1', role: 'USER' },
      'req-cancel',
    );
    expect(cancelled.status).toBe('CANCELLED');
    expect(cancelled.unitPriceCents).toBe(4999);
    expect(cancelled.totalPriceCents).toBe(9998);
    expect(cancelled.event.currentTicketPrice).toBe(75);
    expect(tx.event.update).toHaveBeenCalledWith({
      where: { id: 'evt-1' },
      data: { availableSeats: { increment: 2 } },
    });
  });

  it('rejects duplicate cancellation and post-start cancellation with ConflictException', async () => {
    const { service, tx } = createTxHarness();
    tx.$queryRaw.mockResolvedValueOnce([
      {
        id: 'bkg-1',
        user_id: 'user-1',
        event_id: 'evt-1',
        ticket_count: 2,
        status: 'CANCELLED',
      },
    ]);
    await expect(service.cancelBooking('bkg-1', { id: 'user-1', role: 'USER' })).rejects.toThrow(
      ConflictException,
    );

    tx.$queryRaw
      .mockResolvedValueOnce([
        {
          id: 'bkg-2',
          user_id: 'user-1',
          event_id: 'evt-past',
          ticket_count: 1,
          status: 'CONFIRMED',
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 'evt-past',
          starts_at: pastStart,
          available_seats: 10,
          total_seats: 50,
        },
      ]);
    await expect(service.cancelBooking('bkg-2', { id: 'user-1', role: 'USER' })).rejects.toThrow(
      ConflictException,
    );
    expect(tx.event.update).not.toHaveBeenCalled();
  });
});
