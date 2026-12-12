import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  calculateBookingTotalCents,
  MAX_TICKETS_PER_REQUEST,
  type BookingStatus,
  type EventCategory,
  type EventStatus,
  type UserRole,
} from '@seatharbor/shared';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { ClockService } from '../../common/clock/clock.service.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { MyBookingsQueryDto } from './dto/bookings.dto.js';
import {
  mapBookingToResponse,
  type BookingResponse,
  type BookingWithEventShape,
} from './bookings.mapper.js';

interface ActorContext {
  id: string;
  role: UserRole;
}

interface LockedEventRow {
  id: string;
  event_code: string;
  name: string;
  venue: string;
  category: EventCategory;
  starts_at: Date;
  ticket_price_cents: number;
  currency: string;
  total_seats: number;
  available_seats: number;
  status: EventStatus;
}

interface LockedBookingRow {
  id: string;
  booking_reference: string;
  user_id: string;
  event_id: string;
  ticket_count: number;
  unit_price_cents: number;
  total_price_cents: number;
  currency: string;
  status: BookingStatus;
  checked_in_at: Date | null;
}

interface LockedCancelEventRow {
  id: string;
  starts_at: Date;
  available_seats: number;
  total_seats: number;
}

const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class BookingsService {
  private readonly logger = new Logger(BookingsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
  ) {}

  async bookTickets(
    eventId: string,
    tickets: number,
    actor: ActorContext,
    rawIdempotencyKey?: string,
    requestId?: string,
  ): Promise<BookingResponse> {
    if (!Number.isInteger(tickets) || tickets < 1 || tickets > MAX_TICKETS_PER_REQUEST) {
      throw new BadRequestException({
        code: 'INVALID_TICKET_COUNT',
        message: `Ticket quantity must be a whole number between 1 and ${MAX_TICKETS_PER_REQUEST.toLocaleString()}.`,
      });
    }

    const idempotencyKey = rawIdempotencyKey?.trim() || undefined;
    if (idempotencyKey && idempotencyKey.length > 128) {
      throw new BadRequestException({
        code: 'INVALID_IDEMPOTENCY_KEY',
        message: 'Idempotency-Key must be at most 128 characters.',
      });
    }

    return this.prisma.$transaction(
      async (tx) => {
        const eventRows = await tx.$queryRaw<LockedEventRow[]>`
          SELECT id, event_code, name, venue, category, starts_at, ticket_price_cents, currency, total_seats, available_seats, status
          FROM events
          WHERE id = ${eventId}::uuid
          FOR UPDATE
        `;

        const event = eventRows[0];
        if (!event) {
          throw new NotFoundException({
            code: 'EVENT_NOT_FOUND',
            message: 'Event not found.',
          });
        }

        const now = this.clock.now();
        let claimedKeyId: string | undefined;

        if (idempotencyKey) {
          const requestHash = this.hashBookingPayload(eventId, tickets);
          const expiresAt = new Date(now.getTime() + IDEMPOTENCY_TTL_MS);
          const candidateId = randomUUID();

          for (let attempt = 0; attempt < 3; attempt++) {
            await tx.$executeRaw`
              DELETE FROM booking_idempotency_keys
              WHERE user_id = ${actor.id}::uuid
                AND key = ${idempotencyKey}
                AND expires_at <= ${now}
            `;

            const inserted = await tx.$queryRaw<Array<{ id: string }>>`
              INSERT INTO booking_idempotency_keys (id, user_id, event_id, key, request_hash, expires_at)
              VALUES (${candidateId}::uuid, ${actor.id}::uuid, ${eventId}::uuid, ${idempotencyKey}, ${requestHash}, ${expiresAt})
              ON CONFLICT (user_id, key) DO NOTHING
              RETURNING id
            `;

            if (inserted.length > 0) {
              claimedKeyId = inserted[0]?.id;
              break;
            }

            const existing = await tx.bookingIdempotencyKey.findUnique({
              where: {
                userId_key: { userId: actor.id, key: idempotencyKey },
              },
            });

            if (!existing) {
              continue;
            }

            if (existing.requestHash !== requestHash) {
              throw new ConflictException({
                code: 'IDEMPOTENCY_KEY_CONFLICT',
                message: 'Idempotency-Key has already been used with a different booking request.',
              });
            }

            if (!existing.responseBody) {
              throw new ConflictException({
                code: 'IDEMPOTENCY_IN_PROGRESS',
                message:
                  'A booking request with this Idempotency-Key is currently in progress. Please retry.',
              });
            }

            if (existing.bookingId) {
              const liveBooking = await tx.booking.findUnique({
                where: { id: existing.bookingId },
                include: {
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
              });
              if (liveBooking) {
                return mapBookingToResponse(liveBooking, now, true);
              }
            }

            return {
              ...(existing.responseBody as unknown as BookingResponse),
              idempotentReplay: true,
            };
          }

          if (!claimedKeyId) {
            throw new ConflictException({
              code: 'CONCURRENCY_CONFLICT',
              message: 'Could not claim idempotency key; please retry.',
            });
          }
        }

        if (event.status !== 'PUBLISHED') {
          throw new ConflictException({
            code: 'EVENT_CANCELLED',
            message: 'This event has been cancelled and is no longer accepting bookings.',
          });
        }

        if (new Date(event.starts_at).getTime() <= now.getTime()) {
          throw new ConflictException({
            code: 'EVENT_ALREADY_STARTED',
            message: 'Cannot book tickets for an event that has already started.',
          });
        }

        if (event.available_seats < tickets) {
          throw new ConflictException({
            code: 'INSUFFICIENT_SEATS',
            message:
              event.available_seats === 0
                ? 'This event is sold out.'
                : `Only ${event.available_seats} seat(s) remain for this event.`,
          });
        }

        const unitPriceCents = event.ticket_price_cents;
        let totalPriceCents: number;
        try {
          totalPriceCents = calculateBookingTotalCents(unitPriceCents, tickets);
        } catch (err) {
          throw new BadRequestException({
            code: 'BOOKING_TOTAL_TOO_LARGE',
            message: err instanceof Error ? err.message : 'Booking total exceeds supported limit.',
          });
        }

        await tx.event.update({
          where: { id: eventId },
          data: { availableSeats: { decrement: tickets } },
        });

        let created: BookingWithEventShape | undefined;
        let bookingReference = '';

        for (let refAttempt = 0; refAttempt < 5; refAttempt++) {
          bookingReference = this.generateBookingReference();
          try {
            created = await tx.booking.create({
              data: {
                bookingReference,
                userId: actor.id,
                eventId,
                ticketCount: tickets,
                unitPriceCents,
                totalPriceCents,
                currency: event.currency,
                status: 'CONFIRMED',
              },
              include: {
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
            });
            break;
          } catch (err) {
            if ((err as { code?: string })?.code === 'P2002' && refAttempt < 4) {
              continue;
            }
            throw err;
          }
        }

        if (!created) {
          throw new ConflictException({
            code: 'BOOKING_REFERENCE_COLLISION',
            message: 'Unable to allocate unique booking reference; please retry.',
          });
        }

        const responsePayload = mapBookingToResponse(created, now, false);

        if (idempotencyKey && claimedKeyId) {
          await tx.bookingIdempotencyKey.update({
            where: { id: claimedKeyId },
            data: {
              bookingId: created.id,
              responseStatus: 201,
              responseBody: responsePayload as unknown as Prisma.InputJsonValue,
            },
          });
        }

        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            actorRole: actor.role,
            action: 'BOOKING_CREATED',
            entityType: 'Booking',
            entityId: created.id,
            requestId: requestId ?? null,
            beforeState: {
              availableSeats: event.available_seats,
            },
            afterState: {
              bookingReference,
              eventId,
              ticketCount: tickets,
              unitPriceCents,
              totalPriceCents,
              availableSeats: event.available_seats - tickets,
            },
          },
        });

        // Local dev notification abstraction log (no unconfigured SMTP claimed)
        this.logger.log(
          `[LOCAL_NOTIFICATION] Booking confirmation ${bookingReference} queued for user=${actor.id} event=${event.event_code} tickets=${tickets}`,
        );

        return responsePayload;
      },
      {
        isolationLevel: 'ReadCommitted',
        maxWait: 5000,
        timeout: 15000,
      },
    );
  }

  async getMyBookings(userId: string, query: MyBookingsQueryDto) {
    const now = this.clock.now();
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 20, 50);
    const skip = (page - 1) * limit;

    const where: Prisma.BookingWhereInput = {
      userId,
      ...(query.status ? { status: query.status } : {}),
    };

    const [rows, total] = await Promise.all([
      this.prisma.booking.findMany({
        where,
        orderBy: { bookedAt: 'desc' },
        skip,
        take: limit,
        include: {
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
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async cancelBooking(
    bookingId: string,
    actor: ActorContext,
    requestId?: string,
  ): Promise<BookingResponse> {
    return this.prisma.$transaction(
      async (tx) => {
        const bookingRows = await tx.$queryRaw<LockedBookingRow[]>`
          SELECT id, booking_reference, user_id, event_id, ticket_count, unit_price_cents, total_price_cents, currency, status, checked_in_at
          FROM bookings
          WHERE id = ${bookingId}::uuid
          FOR UPDATE
        `;

        const booking = bookingRows[0];
        if (!booking) {
          throw new NotFoundException({
            code: 'BOOKING_NOT_FOUND',
            message: 'Booking not found.',
          });
        }

        if (booking.user_id !== actor.id) {
          throw new ForbiddenException({
            code: 'FORBIDDEN_BOOKING_ACCESS',
            message: 'Only the owner of this booking can cancel it.',
          });
        }

        if (booking.status === 'CANCELLED') {
          throw new ConflictException({
            code: 'BOOKING_ALREADY_CANCELLED',
            message: 'This booking has already been cancelled.',
          });
        }

        if (booking.checked_in_at !== null && booking.checked_in_at !== undefined) {
          throw new ConflictException({
            code: 'TICKET_ALREADY_CHECKED_IN',
            message: 'Checked-in tickets cannot be cancelled.',
          });
        }

        const eventRows = await tx.$queryRaw<LockedCancelEventRow[]>`
          SELECT id, starts_at, available_seats, total_seats
          FROM events
          WHERE id = ${booking.event_id}::uuid
          FOR UPDATE
        `;

        const event = eventRows[0];
        if (!event) {
          throw new NotFoundException({
            code: 'EVENT_NOT_FOUND',
            message: 'Associated event not found.',
          });
        }

        const now = this.clock.now();
        if (new Date(event.starts_at).getTime() <= now.getTime()) {
          throw new ConflictException({
            code: 'EVENT_ALREADY_STARTED',
            message: 'Bookings cannot be cancelled after the event has started.',
          });
        }

        const updatedBooking = await tx.booking.update({
          where: { id: bookingId },
          data: {
            status: 'CANCELLED',
            cancelledAt: now,
          },
          include: {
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
        });

        await tx.event.update({
          where: { id: booking.event_id },
          data: { availableSeats: { increment: booking.ticket_count } },
        });

        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            actorRole: actor.role,
            action: 'BOOKING_CANCELLED',
            entityType: 'Booking',
            entityId: bookingId,
            requestId: requestId ?? null,
            beforeState: {
              status: booking.status,
              availableSeats: event.available_seats,
            },
            afterState: {
              status: 'CANCELLED',
              restoredTickets: booking.ticket_count,
              availableSeats: event.available_seats + booking.ticket_count,
            },
          },
        });

        this.logger.log(
          `[LOCAL_NOTIFICATION] Cancellation confirmation ${booking.booking_reference} queued for user=${actor.id}`,
        );

        return mapBookingToResponse(updatedBooking, now);
      },
      {
        isolationLevel: 'ReadCommitted',
        maxWait: 5000,
        timeout: 15000,
      },
    );
  }

  async getByReference(reference: string, actor: ActorContext): Promise<BookingResponse> {
    const normalized = reference.trim().toUpperCase();
    const booking = await this.prisma.booking.findUnique({
      where: { bookingReference: normalized },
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
    });

    if (!booking) {
      throw new NotFoundException({
        code: 'TICKET_NOT_FOUND',
        message: 'Ticket booking reference not found.',
      });
    }

    if (booking.userId !== actor.id && actor.role !== 'ADMIN') {
      throw new ForbiddenException({
        code: 'FORBIDDEN_TICKET_ACCESS',
        message: 'You do not have permission to view this ticket.',
      });
    }

    return mapBookingToResponse(booking, this.clock.now());
  }

  async checkInByReference(
    reference: string,
    actor: ActorContext,
    requestId?: string,
  ): Promise<BookingResponse> {
    const normalized = reference.trim().toUpperCase();
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<
        Array<{ id: string; event_id: string; status: BookingStatus; checked_in_at: Date | null }>
      >`
        SELECT id, event_id, status, checked_in_at
        FROM bookings
        WHERE booking_reference = ${normalized}
        FOR UPDATE
      `;

      const row = rows[0];
      if (!row) {
        throw new NotFoundException({
          code: 'TICKET_NOT_FOUND',
          message: 'Ticket booking reference not found.',
        });
      }

      if (row.status !== 'CONFIRMED') {
        throw new ConflictException({
          code: 'TICKET_CANCELLED',
          message: 'Cancelled bookings cannot be checked in.',
        });
      }

      if (row.checked_in_at) {
        throw new ConflictException({
          code: 'TICKET_ALREADY_CHECKED_IN',
          message: 'This ticket reference has already been checked in.',
        });
      }

      const eventRows = await tx.$queryRaw<Array<{ id: string; status: EventStatus }>>`
        SELECT id, status
        FROM events
        WHERE id = ${row.event_id}::uuid
        FOR UPDATE
      `;
      if (eventRows[0]?.status === 'CANCELLED') {
        throw new ConflictException({
          code: 'EVENT_CANCELLED',
          message: 'Tickets for a cancelled event cannot be checked in.',
        });
      }

      const now = this.clock.now();
      const updated = await tx.booking.update({
        where: { id: row.id },
        data: {
          checkedInAt: now,
          checkedInBy: actor.id,
        },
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
      });

      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          actorRole: actor.role,
          action: 'TICKET_CHECKED_IN',
          entityType: 'Booking',
          entityId: row.id,
          requestId: requestId ?? null,
          afterState: { bookingReference: normalized, checkedInAt: now.toISOString() },
        },
      });

      return mapBookingToResponse(updated, now);
    });
  }

  private hashBookingPayload(eventId: string, tickets: number): string {
    return createHash('sha256').update(JSON.stringify({ eventId, tickets })).digest('hex');
  }

  private generateBookingReference(): string {
    return `SH-${randomBytes(6).toString('hex').toUpperCase()}`;
  }
}
