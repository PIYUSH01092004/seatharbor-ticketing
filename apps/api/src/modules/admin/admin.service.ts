import { Injectable } from '@nestjs/common';
import { centsToMajorAmount, escapeCsvCell } from '@seatharbor/shared';
import { ClockService } from '../../common/clock/clock.service.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { mapBookingToResponse } from '../bookings/bookings.mapper.js';
import { mapEventToResponse } from '../events/events.mapper.js';
import { PrismaService } from '../prisma/prisma.service.js';

interface EventSummarySqlRow {
  total_events: number;
  upcoming_events: number;
  sold_out_events: number;
  total_capacity: bigint;
  remaining_capacity: bigint;
}

interface CategoryBreakdownSqlRow {
  category: string;
  events: number;
  remaining_seats: number;
  tickets_sold: number;
  revenue_cents: bigint;
}

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
  ) {}

  async getAnalytics() {
    const now = this.clock.now();

    const [eventSummaryRows, confirmedAgg, confirmedLedgerCount, cancelledAgg, categoryRows] =
      await Promise.all([
        this.prisma.$queryRaw<EventSummarySqlRow[]>`
        SELECT
          COUNT(*)::int AS total_events,
          COUNT(*) FILTER (WHERE status = 'PUBLISHED' AND starts_at > ${now})::int AS upcoming_events,
          COUNT(*) FILTER (WHERE status = 'PUBLISHED' AND available_seats = 0)::int AS sold_out_events,
          COALESCE(SUM(total_seats), 0)::bigint AS total_capacity,
          COALESCE(SUM(available_seats), 0)::bigint AS remaining_capacity
        FROM events
      `,
        this.prisma.booking.aggregate({
          where: { status: 'CONFIRMED', event: { status: 'PUBLISHED' } },
          _count: { id: true },
          _sum: { ticketCount: true, totalPriceCents: true },
        }),
        this.prisma.booking.count({
          where: { status: 'CONFIRMED' },
        }),
        this.prisma.booking.aggregate({
          where: { status: 'CANCELLED' },
          _count: { id: true },
          _sum: { ticketCount: true, totalPriceCents: true },
        }),
        this.prisma.$queryRaw<CategoryBreakdownSqlRow[]>`
        WITH event_caps AS (
          SELECT
            category,
            COUNT(*)::int AS events,
            COALESCE(SUM(available_seats), 0)::int AS remaining_seats
          FROM events
          GROUP BY category
        ),
        booking_sales AS (
          SELECT
            e.category AS category,
            COALESCE(SUM(b.ticket_count), 0)::int AS tickets_sold,
            COALESCE(SUM(b.total_price_cents), 0)::bigint AS revenue_cents
          FROM bookings b
          INNER JOIN events e ON e.id = b.event_id
          WHERE b.status = 'CONFIRMED' AND e.status = 'PUBLISHED'
          GROUP BY e.category
        )
        SELECT
          ec.category,
          ec.events,
          ec.remaining_seats,
          COALESCE(bs.tickets_sold, 0)::int AS tickets_sold,
          COALESCE(bs.revenue_cents, 0)::bigint AS revenue_cents
        FROM event_caps ec
        LEFT JOIN booking_sales bs ON bs.category = ec.category
        ORDER BY ec.category ASC
      `,
      ]);

    const evtSummary = eventSummaryRows[0] ?? {
      total_events: 0,
      upcoming_events: 0,
      sold_out_events: 0,
      total_capacity: 0n,
      remaining_capacity: 0n,
    };

    const totalEvents = Number(evtSummary.total_events);
    const upcomingEvents = Number(evtSummary.upcoming_events);
    const soldOutEvents = Number(evtSummary.sold_out_events);
    const totalCapacity = Number(evtSummary.total_capacity);
    const remainingCapacity = Number(evtSummary.remaining_capacity);
    const ticketsSold = confirmedAgg._sum.ticketCount ?? 0;
    const confirmedRevenueCents = confirmedAgg._sum.totalPriceCents ?? 0;
    const cancelledValueCents = cancelledAgg._sum.totalPriceCents ?? 0;

    return {
      summary: {
        totalEvents,
        upcomingEvents,
        soldOutEvents,
        totalCapacity,
        remainingCapacity,
        ticketsSold,
        confirmedBookings: confirmedAgg._count.id,
        cancelledBookings: cancelledAgg._count.id,
        confirmedRevenueCents,
        confirmedRevenue: centsToMajorAmount(confirmedRevenueCents),
        cancelledValueCents,
        cancelledValue: centsToMajorAmount(cancelledValueCents),
        currency: 'USD',
      },
      bookingStatusDistribution: [
        { status: 'CONFIRMED', count: confirmedLedgerCount },
        { status: 'CANCELLED', count: cancelledAgg._count.id },
      ],
      categoryBreakdown: categoryRows.map((row) => {
        const revenueCents = Number(row.revenue_cents);
        return {
          category: row.category,
          events: Number(row.events),
          ticketsSold: Number(row.tickets_sold),
          revenueCents,
          remainingSeats: Number(row.remaining_seats),
          revenue: centsToMajorAmount(revenueCents),
        };
      }),
    };
  }

  async listAllEvents(page = 1, limit = 25) {
    const now = this.clock.now();
    const safeLimit = Math.min(Math.max(limit, 1), 50);
    const skip = (Math.max(page, 1) - 1) * safeLimit;

    const [rows, total] = await Promise.all([
      this.prisma.event.findMany({
        orderBy: { startsAt: 'desc' },
        skip,
        take: safeLimit,
        include: {
          _count: { select: { bookings: true } },
        },
      }),
      this.prisma.event.count(),
    ]);

    return {
      items: rows.map((row) => ({
        ...mapEventToResponse(row, now),
        bookingCount: row._count.bookings,
      })),
      meta: {
        page,
        limit: safeLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / safeLimit)),
      },
    };
  }

  async listAllBookings(
    page = 1,
    limit = 25,
    filters?: { status?: 'CONFIRMED' | 'CANCELLED'; q?: string },
  ) {
    const now = this.clock.now();
    const safeLimit = Math.min(Math.max(limit, 1), 50);
    const skip = (Math.max(page, 1) - 1) * safeLimit;

    const where: Prisma.BookingWhereInput = {};
    if (filters?.status) {
      where.status = filters.status;
    }
    if (filters?.q?.trim()) {
      const term = filters.q.trim();
      where.OR = [
        { bookingReference: { contains: term, mode: 'insensitive' } },
        { user: { name: { contains: term, mode: 'insensitive' } } },
        { user: { email: { contains: term, mode: 'insensitive' } } },
        { event: { eventCode: { contains: term, mode: 'insensitive' } } },
        { event: { name: { contains: term, mode: 'insensitive' } } },
      ];
    }

    const [rows, total] = await Promise.all([
      this.prisma.booking.findMany({
        where,
        orderBy: { bookedAt: 'desc' },
        skip,
        take: safeLimit,
        include: {
          user: { select: { id: true, name: true, email: true } },
          event: {
            select: {
              id: true,
              eventCode: true,
              name: true,
              venue: true,
              category: true,
              startsAt: true,
              ticketPriceCents: true,
              currency: true,
              status: true,
            },
          },
        },
      }),
      this.prisma.booking.count({ where }),
    ]);

    return {
      items: rows.map((row) => mapBookingToResponse(row, now)),
      meta: {
        page,
        limit: safeLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / safeLimit)),
      },
    };
  }

  async listAuditLogs(
    page = 1,
    limit = 30,
    filters?: { action?: string; entityType?: string; q?: string },
  ) {
    const safeLimit = Math.min(Math.max(limit, 1), 50);
    const skip = (Math.max(page, 1) - 1) * safeLimit;

    const where: Prisma.AuditLogWhereInput = {};
    if (filters?.action?.trim()) {
      where.action = { contains: filters.action.trim(), mode: 'insensitive' };
    }
    if (filters?.entityType?.trim()) {
      where.entityType = { contains: filters.entityType.trim(), mode: 'insensitive' };
    }
    if (filters?.q?.trim()) {
      const term = filters.q.trim();
      where.OR = [
        { action: { contains: term, mode: 'insensitive' } },
        { entityType: { contains: term, mode: 'insensitive' } },
        { entityId: { contains: term, mode: 'insensitive' } },
        { actor: { name: { contains: term, mode: 'insensitive' } } },
        { actor: { email: { contains: term, mode: 'insensitive' } } },
      ];
    }

    const [rows, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: safeLimit,
        include: {
          actor: { select: { id: true, name: true, email: true } },
        },
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return {
      items: rows.map((row) => ({
        id: row.id,
        actorId: row.actorId,
        actorRole: row.actorRole,
        actorName: row.actor?.name ?? null,
        actorEmail: row.actor?.email ?? null,
        action: row.action,
        entityType: row.entityType,
        entityId: row.entityId,
        requestId: row.requestId,
        beforeState: row.beforeState,
        afterState: row.afterState,
        createdAt: row.createdAt.toISOString(),
      })),
      meta: {
        page,
        limit: safeLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / safeLimit)),
      },
    };
  }

  async exportBookingsCsv(): Promise<string> {
    const rows = await this.prisma.booking.findMany({
      orderBy: { bookedAt: 'desc' },
      take: 50_000,
      include: {
        user: { select: { name: true, email: true } },
        event: { select: { eventCode: true, name: true, startsAt: true } },
      },
    });

    const header = [
      'BookingReference',
      'Status',
      'CustomerName',
      'CustomerEmail',
      'EventCode',
      'EventName',
      'EventStartsAtUTC',
      'TicketCount',
      'UnitPriceUSD',
      'TotalPriceUSD',
      'BookedAtUTC',
      'CancelledAtUTC',
    ]
      .map(escapeCsvCell)
      .join(',');

    const lines = rows.map((b) =>
      [
        b.bookingReference,
        b.status,
        b.user.name,
        b.user.email,
        b.event.eventCode,
        b.event.name,
        b.event.startsAt.toISOString(),
        b.ticketCount,
        centsToMajorAmount(b.unitPriceCents).toFixed(2),
        centsToMajorAmount(b.totalPriceCents).toFixed(2),
        b.bookedAt.toISOString(),
        b.cancelledAt ? b.cancelledAt.toISOString() : '',
      ]
        .map(escapeCsvCell)
        .join(','),
    );

    return [header, ...lines].join('\r\n');
  }
}
