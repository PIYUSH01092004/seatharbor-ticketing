import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  normalizeEventCategory,
  normalizeEventCode,
  parseMajorPriceToCents,
  type EventCategory,
  type EventStatus,
  type UserRole,
} from '@seatharbor/shared';
import { ClockService } from '../../common/clock/clock.service.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  CreateEventDto,
  ListEventsQueryDto,
  SearchEventsQueryDto,
  UpdateEventDto,
} from './dto/events.dto.js';
import { mapEventToResponse, type EventResponse } from './events.mapper.js';

interface ActorContext {
  id: string;
  role: UserRole;
}

interface LockedEventRow {
  id: string;
  event_code: string;
  name: string;
  description: string;
  venue: string;
  organizer: string;
  category: EventCategory;
  image_url: string;
  starts_at: Date;
  ticket_price_cents: number;
  currency: string;
  total_seats: number;
  available_seats: number;
  status: EventStatus;
}

@Injectable()
export class EventsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
  ) {}

  async listUpcomingEvents(query: ListEventsQueryDto) {
    return this.searchEvents({ ...query, includePast: false, includeCancelled: false });
  }

  async searchEvents(query: SearchEventsQueryDto) {
    const now = this.clock.now();
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 12, 50);
    const skip = (page - 1) * limit;

    const where: Prisma.EventWhereInput = {};
    const andClauses: Prisma.EventWhereInput[] = [];

    if (!query.includeCancelled) {
      andClauses.push({ status: 'PUBLISHED' });
    }
    if (!query.includePast) {
      andClauses.push({ startsAt: { gt: now } });
    }

    if (query.q?.trim()) {
      const term = query.q.trim();
      andClauses.push({
        OR: [
          { name: { contains: term, mode: 'insensitive' } },
          { venue: { contains: term, mode: 'insensitive' } },
          { eventCode: { contains: term, mode: 'insensitive' } },
          { description: { contains: term, mode: 'insensitive' } },
        ],
      });
    }

    if (query.name?.trim()) {
      andClauses.push({ name: { contains: query.name.trim(), mode: 'insensitive' } });
    }

    if (query.venue?.trim()) {
      andClauses.push({ venue: { contains: query.venue.trim(), mode: 'insensitive' } });
    }

    if (query.category?.trim()) {
      const normalized = normalizeEventCategory(query.category);
      if (!normalized) {
        throw new BadRequestException({
          code: 'INVALID_CATEGORY',
          message: 'Category must be one of concerts, conferences, sports, or theatre.',
        });
      }
      andClauses.push({ category: normalized });
    }

    const fromRaw = (query.dateFrom ?? query.startDate)?.trim();
    const toRaw = (query.dateTo ?? query.endDate)?.trim();
    if (fromRaw || toRaw) {
      const fromDate = fromRaw ? this.parseDateBound(fromRaw, 'start') : undefined;
      const toDate = toRaw ? this.parseDateBound(toRaw, 'end') : undefined;
      if (
        (fromDate && Number.isNaN(fromDate.getTime())) ||
        (toDate && Number.isNaN(toDate.getTime()))
      ) {
        throw new BadRequestException({
          code: 'INVALID_DATE_RANGE',
          message: 'Date filter values must be valid ISO dates.',
        });
      }
      if (fromDate && toDate && fromDate.getTime() > toDate.getTime()) {
        throw new BadRequestException({
          code: 'INVALID_DATE_RANGE',
          message: 'dateFrom must be before or equal to dateTo.',
        });
      }
      andClauses.push({
        startsAt: {
          ...(fromDate ? { gte: fromDate } : {}),
          ...(toDate ? { lte: toDate } : {}),
        },
      });
    }

    if (query.minPrice !== undefined || query.maxPrice !== undefined) {
      const minCents =
        query.minPrice !== undefined ? parseMajorPriceToCents(query.minPrice) : undefined;
      const maxCents =
        query.maxPrice !== undefined ? parseMajorPriceToCents(query.maxPrice) : undefined;

      if (minCents !== undefined && maxCents !== undefined && minCents > maxCents) {
        throw new BadRequestException({
          code: 'INVALID_PRICE_RANGE',
          message: 'minPrice must be less than or equal to maxPrice.',
        });
      }
      andClauses.push({
        ticketPriceCents: {
          ...(minCents !== undefined ? { gte: minCents } : {}),
          ...(maxCents !== undefined ? { lte: maxCents } : {}),
        },
      });
    }

    if (query.onlyAvailable) {
      andClauses.push({ availableSeats: { gt: 0 } });
    }

    if (andClauses.length > 0) {
      where.AND = andClauses;
    }

    const orderBy = this.buildOrderBy(query.sortBy, query.sortOrder);

    const [rows, total] = await Promise.all([
      this.prisma.event.findMany({
        where,
        orderBy,
        skip,
        take: limit,
      }),
      this.prisma.event.count({ where }),
    ]);

    return {
      items: rows.map((row) => mapEventToResponse(row, now)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async getEventById(id: string): Promise<EventResponse> {
    const event = await this.prisma.event.findUnique({ where: { id } });
    if (!event) {
      throw new NotFoundException({
        code: 'EVENT_NOT_FOUND',
        message: 'Event not found.',
      });
    }
    return mapEventToResponse(event, this.clock.now());
  }

  async createEvent(
    dto: CreateEventDto,
    actor: ActorContext,
    requestId?: string,
  ): Promise<EventResponse> {
    const normalizedCode = normalizeEventCode(dto.eventCode);
    const category = this.resolveCategoryOrThrow(dto.category);
    const startsAt = this.parseDateOrThrow(dto.startsAt);
    const ticketPriceCents = this.parsePriceOrThrow(dto.ticketPrice);

    if (!Number.isInteger(dto.availableSeats) || dto.availableSeats < 1) {
      throw new BadRequestException({
        code: 'INVALID_SEAT_COUNT',
        message: 'Available seats must be a whole number of at least 1.',
      });
    }

    const existing = await this.prisma.event.findFirst({
      where: { eventCode: { equals: normalizedCode, mode: 'insensitive' } },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException({
        code: 'DUPLICATE_EVENT_CODE',
        message: `Event code "${normalizedCode}" is already in use.`,
      });
    }

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const event = await tx.event.create({
          data: {
            eventCode: normalizedCode,
            name: dto.name.trim(),
            description: dto.description?.trim() ?? '',
            venue: dto.venue.trim(),
            organizer: dto.organizer?.trim() || 'SeatHarbor Live',
            category,
            imageUrl: dto.imageUrl?.trim() ?? '',
            startsAt,
            ticketPriceCents,
            currency: 'USD',
            totalSeats: dto.availableSeats,
            availableSeats: dto.availableSeats,
            status: 'PUBLISHED',
          },
        });

        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            actorRole: actor.role,
            action: 'EVENT_CREATED',
            entityType: 'Event',
            entityId: event.id,
            requestId: requestId ?? null,
            afterState: {
              eventCode: event.eventCode,
              name: event.name,
              ticketPriceCents: event.ticketPriceCents,
              totalSeats: event.totalSeats,
            },
          },
        });

        return event;
      });

      return mapEventToResponse(created, this.clock.now());
    } catch (err) {
      if ((err as { code?: string })?.code === 'P2002') {
        throw new ConflictException({
          code: 'DUPLICATE_EVENT_CODE',
          message: `Event code "${normalizedCode}" is already in use.`,
        });
      }
      throw err;
    }
  }

  async updateEvent(
    id: string,
    dto: UpdateEventDto,
    actor: ActorContext,
    requestId?: string,
  ): Promise<EventResponse> {
    const nextCategory =
      dto.category !== undefined ? this.resolveCategoryOrThrow(dto.category) : undefined;
    const nextStartsAt =
      dto.startsAt !== undefined ? this.parseDateOrThrow(dto.startsAt) : undefined;
    const nextPriceCents =
      dto.ticketPrice !== undefined ? this.parsePriceOrThrow(dto.ticketPrice) : undefined;
    const normalizedRequestedCode =
      dto.eventCode !== undefined ? normalizeEventCode(dto.eventCode) : undefined;

    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        const rows = await tx.$queryRaw<LockedEventRow[]>`
          SELECT id, event_code, name, description, venue, organizer, category, image_url, starts_at, ticket_price_cents, currency, total_seats, available_seats, status
          FROM events
          WHERE id = ${id}::uuid
          FOR UPDATE
        `;
        const existing = rows[0];
        if (!existing) {
          throw new NotFoundException({
            code: 'EVENT_NOT_FOUND',
            message: 'Event not found.',
          });
        }

        const nextCode = normalizedRequestedCode ?? existing.event_code;
        if (nextCode !== existing.event_code) {
          const collision = await tx.event.findFirst({
            where: {
              id: { not: id },
              eventCode: { equals: nextCode, mode: 'insensitive' },
            },
            select: { id: true },
          });
          if (collision) {
            throw new ConflictException({
              code: 'DUPLICATE_EVENT_CODE',
              message: `Event code "${nextCode}" is already in use by another event.`,
            });
          }
        }

        const nextEvent = await tx.event.update({
          where: { id },
          data: {
            eventCode: nextCode,
            name: dto.name !== undefined ? dto.name.trim() : existing.name,
            description:
              dto.description !== undefined ? dto.description.trim() : existing.description,
            venue: dto.venue !== undefined ? dto.venue.trim() : existing.venue,
            organizer:
              dto.organizer !== undefined
                ? dto.organizer.trim() || 'SeatHarbor Live'
                : existing.organizer,
            category: nextCategory ?? existing.category,
            startsAt: nextStartsAt ?? existing.starts_at,
            ticketPriceCents: nextPriceCents ?? existing.ticket_price_cents,
            status: dto.status ?? existing.status,
            imageUrl: dto.imageUrl !== undefined ? dto.imageUrl.trim() : existing.image_url,
          },
        });

        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            actorRole: actor.role,
            action: 'EVENT_UPDATED',
            entityType: 'Event',
            entityId: nextEvent.id,
            requestId: requestId ?? null,
            beforeState: {
              eventCode: existing.event_code,
              name: existing.name,
              ticketPriceCents: existing.ticket_price_cents,
              status: existing.status,
            },
            afterState: {
              eventCode: nextEvent.eventCode,
              name: nextEvent.name,
              ticketPriceCents: nextEvent.ticketPriceCents,
              status: nextEvent.status,
            },
          },
        });

        return nextEvent;
      });

      return mapEventToResponse(updated, this.clock.now());
    } catch (err) {
      if ((err as { code?: string })?.code === 'P2002') {
        throw new ConflictException({
          code: 'DUPLICATE_EVENT_CODE',
          message: `Event code "${normalizedRequestedCode ?? ''}" is already in use by another event.`,
        });
      }
      throw err;
    }
  }

  async deleteEvent(
    id: string,
    actor: ActorContext,
    requestId?: string,
  ): Promise<{ deleted: true; id: string }> {
    await this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<LockedEventRow[]>`
        SELECT id, event_code, name
        FROM events
        WHERE id = ${id}::uuid
        FOR UPDATE
      `;
      const existing = rows[0];
      if (!existing) {
        throw new NotFoundException({
          code: 'EVENT_NOT_FOUND',
          message: 'Event not found.',
        });
      }

      const bookingCount = await tx.booking.count({ where: { eventId: id } });
      if (bookingCount > 0) {
        throw new ConflictException({
          code: 'EVENT_HAS_BOOKINGS',
          message:
            'Cannot delete an event with existing booking records. Cancel the event status instead to preserve audit history.',
        });
      }

      await tx.event.delete({ where: { id } });

      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          actorRole: actor.role,
          action: 'EVENT_DELETED',
          entityType: 'Event',
          entityId: id,
          requestId: requestId ?? null,
          beforeState: {
            eventCode: existing.event_code,
            name: existing.name,
          },
        },
      });
    });

    return { deleted: true, id };
  }

  async addSeats(
    id: string,
    seats: number,
    actor: ActorContext,
    requestId?: string,
  ): Promise<EventResponse> {
    if (!Number.isInteger(seats) || seats < 1) {
      throw new BadRequestException({
        code: 'INVALID_SEAT_COUNT',
        message: 'Added seats must be a whole number of at least 1.',
      });
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<LockedEventRow[]>`
        SELECT id, event_code, name, total_seats, available_seats, status
        FROM events
        WHERE id = ${id}::uuid
        FOR UPDATE
      `;

      const locked = rows[0];
      if (!locked) {
        throw new NotFoundException({
          code: 'EVENT_NOT_FOUND',
          message: 'Event not found.',
        });
      }

      if (locked.status === 'CANCELLED') {
        throw new ConflictException({
          code: 'EVENT_CANCELLED',
          message: 'Cannot add seats to a cancelled event.',
        });
      }

      if (locked.starts_at <= this.clock.now()) {
        throw new ConflictException({
          code: 'EVENT_ALREADY_STARTED',
          message: 'Cannot add seats to an event that has already started.',
        });
      }

      const nextEvent = await tx.event.update({
        where: { id },
        data: {
          availableSeats: { increment: seats },
          totalSeats: { increment: seats },
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          actorRole: actor.role,
          action: 'SEATS_ADDED',
          entityType: 'Event',
          entityId: id,
          requestId: requestId ?? null,
          beforeState: {
            availableSeats: locked.available_seats,
            totalSeats: locked.total_seats,
          },
          afterState: {
            addedSeats: seats,
            availableSeats: nextEvent.availableSeats,
            totalSeats: nextEvent.totalSeats,
          },
        },
      });

      return nextEvent;
    });

    return mapEventToResponse(updated, this.clock.now());
  }

  private parseDateBound(raw: string, bound: 'start' | 'end'): Date {
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      return new Date(`${raw}${bound === 'end' ? 'T23:59:59.999Z' : 'T00:00:00.000Z'}`);
    }
    return new Date(raw);
  }

  private resolveCategoryOrThrow(input: string): EventCategory {
    const normalized = normalizeEventCategory(input);
    if (!normalized) {
      throw new BadRequestException({
        code: 'INVALID_CATEGORY',
        message: 'Category must be one of concerts, conferences, sports, or theatre.',
      });
    }
    return normalized;
  }

  private parseDateOrThrow(raw: string): Date {
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) {
      throw new BadRequestException({
        code: 'INVALID_DATE',
        message: 'startsAt must be a valid ISO-8601 date and time.',
      });
    }
    return d;
  }

  private parsePriceOrThrow(raw: number): number {
    try {
      return parseMajorPriceToCents(raw);
    } catch (err) {
      throw new BadRequestException({
        code: 'INVALID_PRICE',
        message: err instanceof Error ? err.message : 'Invalid ticket price.',
      });
    }
  }

  private buildOrderBy(
    sortBy?: ListEventsQueryDto['sortBy'],
    sortOrder?: ListEventsQueryDto['sortOrder'],
  ): Prisma.EventOrderByWithRelationInput {
    const dir = sortOrder ?? 'asc';
    switch (sortBy) {
      case 'price':
        return { ticketPriceCents: dir };
      case 'availability':
        return { availableSeats: dir };
      case 'createdAt':
        return { createdAt: dir };
      case 'startsAt':
      default:
        return { startsAt: dir };
    }
  }
}
