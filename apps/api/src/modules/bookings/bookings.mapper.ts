import {
  canCancelBooking,
  centsToMajorAmount,
  type BookingStatus,
  type EventCategory,
  type EventStatus,
} from '@seatharbor/shared';

export interface BookingWithEventShape {
  id: string;
  bookingReference: string;
  userId: string;
  eventId: string;
  ticketCount: number;
  unitPriceCents: number;
  totalPriceCents: number;
  currency: string;
  status: BookingStatus;
  bookedAt: Date;
  cancelledAt: Date | null;
  checkedInAt: Date | null;
  checkedInBy: string | null;
  user?: {
    id: string;
    name: string;
    email: string;
  };
  event: {
    id: string;
    eventCode: string;
    name: string;
    venue: string;
    category: EventCategory;
    startsAt: Date;
    ticketPriceCents: number;
    currency: string;
    status: EventStatus;
  };
}

export interface BookingResponse {
  id: string;
  bookingReference: string;
  userId: string;
  eventId: string;
  ticketCount: number;
  unitPrice: number;
  unitPriceCents: number;
  totalPrice: number;
  totalPriceCents: number;
  currency: string;
  status: BookingStatus;
  canCancel: boolean;
  bookedAt: string;
  cancelledAt: string | null;
  checkedInAt: string | null;
  idempotentReplay?: boolean;
  holder?: {
    id: string;
    name: string;
    email: string;
  };
  event: {
    id: string;
    eventCode: string;
    name: string;
    venue: string;
    category: EventCategory;
    startsAt: string;
    currentTicketPrice: number;
    status: EventStatus;
  };
}

export function mapBookingToResponse(
  booking: BookingWithEventShape,
  now: Date,
  idempotentReplay = false,
): BookingResponse {
  return {
    id: booking.id,
    bookingReference: booking.bookingReference,
    userId: booking.userId,
    eventId: booking.eventId,
    ticketCount: booking.ticketCount,
    unitPrice: centsToMajorAmount(booking.unitPriceCents),
    unitPriceCents: booking.unitPriceCents,
    totalPrice: centsToMajorAmount(booking.totalPriceCents),
    totalPriceCents: booking.totalPriceCents,
    currency: booking.currency,
    status: booking.status,
    canCancel: canCancelBooking(booking.status, booking.event.startsAt, now, booking.checkedInAt),
    bookedAt: booking.bookedAt.toISOString(),
    cancelledAt: booking.cancelledAt ? booking.cancelledAt.toISOString() : null,
    checkedInAt: booking.checkedInAt ? booking.checkedInAt.toISOString() : null,
    ...(idempotentReplay ? { idempotentReplay: true } : {}),
    ...(booking.user ? { holder: booking.user } : {}),
    event: {
      id: booking.event.id,
      eventCode: booking.event.eventCode,
      name: booking.event.name,
      venue: booking.event.venue,
      category: booking.event.category,
      startsAt: booking.event.startsAt.toISOString(),
      currentTicketPrice: centsToMajorAmount(booking.event.ticketPriceCents),
      status: booking.event.status,
    },
  };
}
