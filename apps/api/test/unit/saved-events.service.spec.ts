import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { SavedEventsService } from '../../src/modules/saved-events/saved-events.service.js';

describe('SavedEventsService (TDD Spec)', () => {
  const fixedNow = new Date('2026-12-12T10:00:00.000Z');

  const createDeps = () => {
    const prisma = {
      event: {
        findUnique: vi.fn(),
        findMany: vi.fn(),
      },
      savedEvent: {
        findMany: vi.fn(),
        upsert: vi.fn(),
        deleteMany: vi.fn(),
      },
      booking: {
        findMany: vi.fn(),
      },
    };
    const service = new SavedEventsService(prisma as never, { now: () => fixedNow } as never);
    return { service, prisma };
  };

  it('rejects saving missing or concurrently deleted events with NotFoundException', async () => {
    const { service, prisma } = createDeps();
    prisma.event.findUnique.mockResolvedValue(null);
    await expect(service.saveEvent('user-1', 'evt-missing')).rejects.toThrow(NotFoundException);

    // Concurrent deletion between findUnique and upsert raises P2003
    prisma.event.findUnique.mockResolvedValue({ id: 'evt-race' });
    prisma.savedEvent.upsert.mockRejectedValue({ code: 'P2003' });
    await expect(service.saveEvent('user-1', 'evt-race')).rejects.toThrow(NotFoundException);
  });

  it('ranks recommendations deterministically from confirmed bookings and saved categories', async () => {
    const { service, prisma } = createDeps();
    prisma.booking.findMany.mockResolvedValue([
      { eventId: 'evt-booked', event: { category: 'CONFERENCE' } },
    ]);
    prisma.savedEvent.findMany.mockResolvedValue([
      { eventId: 'evt-saved', event: { category: 'CONCERT' } },
    ]);
    prisma.event.findMany.mockResolvedValue([
      {
        id: 'evt-sports',
        eventCode: 'SPRT-1',
        name: 'Cup Final',
        description: '',
        venue: 'Arena',
        organizer: 'Org',
        category: 'SPORTS',
        imageUrl: '',
        startsAt: new Date('2026-12-20T12:00:00.000Z'),
        ticketPriceCents: 3000,
        currency: 'USD',
        totalSeats: 100,
        availableSeats: 20,
        status: 'PUBLISHED',
        createdAt: fixedNow,
        updatedAt: fixedNow,
      },
      {
        id: 'evt-conf',
        eventCode: 'CONF-2',
        name: 'PG Internals',
        description: '',
        venue: 'Hall B',
        organizer: 'Guild',
        category: 'CONFERENCE',
        imageUrl: '',
        startsAt: new Date('2026-12-22T12:00:00.000Z'),
        ticketPriceCents: 9000,
        currency: 'USD',
        totalSeats: 100,
        availableSeats: 50,
        status: 'PUBLISHED',
        createdAt: fixedNow,
        updatedAt: fixedNow,
      },
    ]);

    const rec = await service.getRecommendations('user-1');
    expect(rec.items[0]?.eventCode).toBe('CONF-2');
    expect(rec.items[0]?.recommendationReason).toContain('conference');
  });
});
