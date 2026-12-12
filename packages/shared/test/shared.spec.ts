import { describe, expect, it } from 'vitest';
import {
  calculateBookingTotalCents,
  canCancelBooking,
  centsToMajorAmount,
  computeEventLifecycle,
  createEventSchema,
  escapeCsvCell,
  isEventBookable,
  normalizeEventCategory,
  normalizeEventCode,
  parseMajorPriceToCents,
  updateEventSchema,
} from '../src/index.js';

describe('Shared Domain & Money Primitives (TDD)', () => {
  it('parses major decimal prices to exact integer cents without floating-point drift', () => {
    expect(parseMajorPriceToCents(19.99)).toBe(1999);
    expect(parseMajorPriceToCents('19.99')).toBe(1999);
    expect(parseMajorPriceToCents('50')).toBe(5000);
    expect(parseMajorPriceToCents('0.5')).toBe(50);
    expect(() => parseMajorPriceToCents(-5)).toThrow();
    expect(() => parseMajorPriceToCents('12.345')).toThrow();
  });

  it('computes exact booking totals in minor units and rejects INT4 overflow', () => {
    const unitCents = parseMajorPriceToCents(19.99);
    const totalCents = calculateBookingTotalCents(unitCents, 3);
    expect(totalCents).toBe(5997);
    expect(centsToMajorAmount(totalCents)).toBe(59.97);
    expect(() => calculateBookingTotalCents(1000, 0)).toThrow();
    expect(() => calculateBookingTotalCents(100_000_000, 22)).toThrow();
  });

  it('normalizes singular, plural, and spelling variations of event categories', () => {
    expect(normalizeEventCategory('concerts')).toBe('CONCERT');
    expect(normalizeEventCategory('Concert')).toBe('CONCERT');
    expect(normalizeEventCategory('conferences')).toBe('CONFERENCE');
    expect(normalizeEventCategory('sports')).toBe('SPORTS');
    expect(normalizeEventCategory('theater')).toBe('THEATRE');
    expect(normalizeEventCategory('theatre')).toBe('THEATRE');
    expect(normalizeEventCategory('invalid')).toBeNull();
  });

  it('normalizes event codes consistently', () => {
    expect(normalizeEventCode('  conf-2026-a  ')).toBe('CONF-2026-A');
  });

  it('computes event lifecycle states and bookability accurately from UTC timestamps', () => {
    const now = new Date('2026-12-20T10:00:00.000Z');
    const future = new Date('2026-12-20T12:00:00.000Z');
    const started = new Date('2026-12-20T09:00:00.000Z');
    const completed = new Date('2026-12-20T04:00:00.000Z');

    expect(computeEventLifecycle(future, 'PUBLISHED', now)).toBe('UPCOMING');
    expect(computeEventLifecycle(started, 'PUBLISHED', now)).toBe('STARTED');
    expect(computeEventLifecycle(completed, 'PUBLISHED', now)).toBe('COMPLETED');
    expect(computeEventLifecycle(future, 'CANCELLED', now)).toBe('CANCELLED');

    expect(isEventBookable(future, 'PUBLISHED', 5, now)).toBe(true);
    expect(isEventBookable(future, 'PUBLISHED', 0, now)).toBe(false);
    expect(isEventBookable(started, 'PUBLISHED', 5, now)).toBe(false);
    expect(isEventBookable(future, 'CANCELLED', 5, now)).toBe(false);
  });

  it('evaluates booking cancellation eligibility including checked-in status', () => {
    const now = new Date('2026-12-20T10:00:00.000Z');
    const future = new Date('2026-12-20T12:00:00.000Z');
    const past = new Date('2026-12-20T09:00:00.000Z');

    expect(canCancelBooking('CONFIRMED', future, now, null)).toBe(true);
    expect(canCancelBooking('CANCELLED', future, now, null)).toBe(false);
    expect(canCancelBooking('CONFIRMED', past, now, null)).toBe(false);
    expect(canCancelBooking('CONFIRMED', future, now, now)).toBe(false);
  });

  it('neutralizes CSV formula injection payloads including leading whitespace and newlines cleanly', () => {
    expect(escapeCsvCell('=CMD("calc")')).toBe('"\'=CMD(""calc"")"');
    expect(escapeCsvCell('+1+1')).toBe('"\'+1+1"');
    expect(escapeCsvCell('-10')).toBe('"\'-10"');
    expect(escapeCsvCell('@SUM(A1)')).toBe('"\'@SUM(A1)"');
    expect(escapeCsvCell(' =CMD()')).toBe('"\' =CMD()"');
    expect(escapeCsvCell('\n=CMD()')).toBe('"\'\n=CMD()"');
    expect(escapeCsvCell('Normal "Event" Name')).toBe('"Normal ""Event"" Name"');
  });

  it('validates create and update event schemas with shared DTO rules', () => {
    const valid = createEventSchema.safeParse({
      eventCode: 'CONF-2026',
      name: 'Systems Summit',
      description: '',
      venue: 'Bengaluru Hall',
      organizer: '',
      category: 'conferences',
      startsAt: '2026-12-28T14:00',
      ticketPrice: 49.99,
      availableSeats: 200,
      imageUrl: '/images/events/conference.svg',
    });
    expect(valid.success).toBe(true);

    const badDecimals = updateEventSchema.safeParse({
      eventCode: 'CONF-2026',
      name: 'Systems Summit',
      venue: 'Bengaluru Hall',
      category: 'conferences',
      startsAt: '2026-12-28T14:00:00.000Z',
      ticketPrice: 49.999,
      status: 'PUBLISHED',
      imageUrl: '',
    });
    expect(badDecimals.success).toBe(false);
  });
});
