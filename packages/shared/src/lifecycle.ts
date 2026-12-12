import type { BookingStatus, EventLifecycleState, EventStatus } from './domain.js';

const DEFAULT_EVENT_DURATION_MS = 4 * 60 * 60 * 1000;

export function computeEventLifecycle(
  startsAt: Date,
  status: EventStatus,
  now: Date = new Date(),
): EventLifecycleState {
  if (status === 'CANCELLED') {
    return 'CANCELLED';
  }
  const startMs = startsAt.getTime();
  const nowMs = now.getTime();
  if (startMs > nowMs) {
    return 'UPCOMING';
  }
  if (startMs + DEFAULT_EVENT_DURATION_MS > nowMs) {
    return 'STARTED';
  }
  return 'COMPLETED';
}

export function isEventBookable(
  startsAt: Date,
  status: EventStatus,
  availableSeats: number,
  now: Date = new Date(),
): boolean {
  return (
    status === 'PUBLISHED' &&
    startsAt.getTime() > now.getTime() &&
    Number.isInteger(availableSeats) &&
    availableSeats > 0
  );
}

export function canCancelBooking(
  bookingStatus: BookingStatus,
  eventStartsAt: Date,
  now: Date = new Date(),
  checkedInAt?: Date | string | null,
): boolean {
  return bookingStatus === 'CONFIRMED' && !checkedInAt && eventStartsAt.getTime() > now.getTime();
}
