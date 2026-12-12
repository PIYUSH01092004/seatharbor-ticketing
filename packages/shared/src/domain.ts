export const USER_ROLES = ['USER', 'ADMIN'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const EVENT_CATEGORIES = ['CONCERT', 'CONFERENCE', 'SPORTS', 'THEATRE'] as const;
export type EventCategory = (typeof EVENT_CATEGORIES)[number];

export const EVENT_STATUSES = ['PUBLISHED', 'CANCELLED'] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number];

export const EVENT_LIFECYCLE_STATES = ['UPCOMING', 'STARTED', 'COMPLETED', 'CANCELLED'] as const;
export type EventLifecycleState = (typeof EVENT_LIFECYCLE_STATES)[number];

export const BOOKING_STATUSES = ['CONFIRMED', 'CANCELLED'] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const CATEGORY_LABELS: Record<EventCategory, string> = {
  CONCERT: 'Concerts',
  CONFERENCE: 'Conferences',
  SPORTS: 'Sports',
  THEATRE: 'Theatre',
};

const CATEGORY_ALIAS_MAP: Record<string, EventCategory> = {
  concert: 'CONCERT',
  concerts: 'CONCERT',
  conference: 'CONFERENCE',
  conferences: 'CONFERENCE',
  sport: 'SPORTS',
  sports: 'SPORTS',
  theatre: 'THEATRE',
  theater: 'THEATRE',
  theatres: 'THEATRE',
  theaters: 'THEATRE',
};

/**
 * Normalizes singular/plural and case-insensitive category strings
 * (e.g. "concerts", "CONCERT", "theater") into canonical EventCategory values.
 */
export function normalizeEventCategory(input: string): EventCategory | null {
  const key = input.trim().toLowerCase();
  return CATEGORY_ALIAS_MAP[key] ?? null;
}

/**
 * Normalizes event codes consistently (trimmed uppercase) so case-variants
 * like "conf-1" and "CONF-1" cannot collide as separate events.
 */
export function normalizeEventCode(input: string): string {
  return input.trim().toUpperCase();
}
