import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { EventsService } from '../../src/modules/events/events.service.js';

describe('EventsService (TDD Spec)', () => {
  const fixedNow = new Date('2026-12-12T10:00:00.000Z');

  const createDeps = () => {
    const eventApi = {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    };
    const bookingApi = {
      count: vi.fn(),
    };
    const auditLogApi = {
      create: vi.fn().mockResolvedValue(undefined),
    };
    const queryRawFn = vi.fn().mockResolvedValue([
      {
        id: 'evt-2',
        event_code: 'OTHER-1',
        name: 'Other',
        description: '',
        venue: 'V',
        organizer: 'O',
        category: 'SPORTS',
        image_url: '',
        starts_at: new Date('2026-12-25T14:00:00.000Z'),
        ticket_price_cents: 1000,
        currency: 'USD',
        total_seats: 10,
        available_seats: 10,
        status: 'PUBLISHED',
      },
    ]);
    const tx = {
      event: eventApi,
      booking: bookingApi,
      auditLog: auditLogApi,
      $queryRaw: queryRawFn,
    };
    const prisma = {
      event: eventApi,
      booking: bookingApi,
      $transaction: vi
        .fn()
        .mockImplementation(async (cb: (client: typeof tx) => unknown) => cb(tx)),
    };
    const clock = { now: () => fixedNow };

    const service = new EventsService(prisma as never, clock as never);
    return { service, prisma, tx };
  };

  it('normalizes event code and category and stores price in integer cents on create', async () => {
    const { service, prisma } = createDeps();
    prisma.event.findFirst.mockResolvedValue(null);
    prisma.event.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: 'evt-1',
      ...data,
      status: 'PUBLISHED',
      createdAt: fixedNow,
      updatedAt: fixedNow,
    }));

    const created = await service.createEvent(
      {
        eventCode: '  conf-2026-a  ',
        name: 'Distributed Systems Summit',
        description: 'Engineering conference on resilient databases.',
        venue: 'Main Auditorium',
        organizer: 'SeatHarbor Live',
        category: 'conferences',
        startsAt: '2026-12-25T14:00:00.000Z',
        ticketPrice: 79.99,
        availableSeats: 120,
      },
      { id: 'admin-1', role: 'ADMIN' },
      'req-1',
    );

    expect(created.eventCode).toBe('CONF-2026-A');
    expect(created.category).toBe('CONFERENCE');
    expect(created.ticketPriceCents).toBe(7999);
    expect(created.ticketPrice).toBe(79.99);
    expect(created.totalSeats).toBe(120);
    expect(created.availableSeats).toBe(120);
  });

  it('rejects duplicate event codes on create and update with ConflictException', async () => {
    const { service, prisma } = createDeps();
    prisma.event.findFirst.mockResolvedValue({ id: 'evt-existing', eventCode: 'CONF-2026' });

    await expect(
      service.createEvent(
        {
          eventCode: 'conf-2026',
          name: 'Duplicate Event',
          venue: 'Hall B',
          category: 'concerts',
          startsAt: '2026-12-25T14:00:00.000Z',
          ticketPrice: 50,
          availableSeats: 20,
        },
        { id: 'admin-1', role: 'ADMIN' },
      ),
    ).rejects.toThrow(ConflictException);

    await expect(
      service.updateEvent('evt-2', { eventCode: 'CONF-2026' }, { id: 'admin-1', role: 'ADMIN' }),
    ).rejects.toThrow(ConflictException);
  });

  it('prevents deleting an event that already has bookings', async () => {
    const { service, prisma, tx } = createDeps();
    tx.$queryRaw.mockResolvedValueOnce([{ id: 'evt-1', event_code: 'E1', name: 'Event 1' }]);
    prisma.booking.count.mockResolvedValue(2);

    await expect(service.deleteEvent('evt-1', { id: 'admin-1', role: 'ADMIN' })).rejects.toThrow(
      ConflictException,
    );
    expect(prisma.event.delete).not.toHaveBeenCalled();
  });

  it('rejects add-seats with non-positive or non-integer counts and updates atomically when valid', async () => {
    const { service, prisma } = createDeps();
    await expect(service.addSeats('evt-1', 0, { id: 'admin-1', role: 'ADMIN' })).rejects.toThrow(
      BadRequestException,
    );

    const tx = {
      $queryRaw: vi.fn().mockResolvedValue([
        {
          id: 'evt-1',
          event_code: 'EVT-1',
          name: 'Jazz Night',
          description: '',
          venue: 'Blue Note',
          organizer: 'SeatHarbor Live',
          category: 'CONCERT',
          image_url: '',
          starts_at: new Date('2026-12-28T18:00:00.000Z'),
          ticket_price_cents: 4500,
          currency: 'USD',
          total_seats: 100,
          available_seats: 20,
          status: 'PUBLISHED',
          created_at: fixedNow,
          updated_at: fixedNow,
        },
      ]),
      event: {
        update: vi.fn().mockResolvedValue({
          id: 'evt-1',
          eventCode: 'EVT-1',
          name: 'Jazz Night',
          description: '',
          venue: 'Blue Note',
          organizer: 'SeatHarbor Live',
          category: 'CONCERT',
          imageUrl: '',
          startsAt: new Date('2026-12-28T18:00:00.000Z'),
          ticketPriceCents: 4500,
          currency: 'USD',
          totalSeats: 150,
          availableSeats: 70,
          status: 'PUBLISHED',
          createdAt: fixedNow,
          updatedAt: fixedNow,
        }),
      },
      auditLog: { create: vi.fn().mockResolvedValue(undefined) },
    };

    prisma.$transaction.mockImplementation(async (cb: (client: typeof tx) => unknown) => cb(tx));
    const updated = await service.addSeats('evt-1', 50, { id: 'admin-1', role: 'ADMIN' });
    expect(updated.availableSeats).toBe(70);
    expect(updated.totalSeats).toBe(150);

    tx.$queryRaw.mockResolvedValueOnce([]);
    await expect(service.addSeats('missing', 10, { id: 'admin-1', role: 'ADMIN' })).rejects.toThrow(
      NotFoundException,
    );

    tx.$queryRaw.mockResolvedValueOnce([
      {
        id: 'evt-past',
        event_code: 'EVT-PAST',
        name: 'Started Event',
        description: '',
        venue: 'Blue Note',
        organizer: 'SeatHarbor Live',
        category: 'CONCERT',
        image_url: '',
        starts_at: new Date('2026-12-12T09:00:00.000Z'),
        ticket_price_cents: 4500,
        currency: 'USD',
        total_seats: 100,
        available_seats: 20,
        status: 'PUBLISHED',
      },
    ]);
    await expect(
      service.addSeats('evt-past', 10, { id: 'admin-1', role: 'ADMIN' }),
    ).rejects.toThrow(ConflictException);
  });
});
