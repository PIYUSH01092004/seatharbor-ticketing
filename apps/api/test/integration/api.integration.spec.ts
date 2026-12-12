import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createAdminUser,
  createRealPostgresTestApp,
  type TestDbContext,
} from '../helpers/pg-test-harness.js';

describe('SeatHarbor API + Real PostgreSQL Integration Suite', () => {
  let ctx: TestDbContext;
  let adminToken: string;
  let customerAToken: string;
  let customerBToken: string;

  const futureIso = (daysAhead: number) => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() + daysAhead);
    return d.toISOString();
  };

  const pastIso = (daysAgo: number) => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - daysAgo);
    return d.toISOString();
  };

  beforeAll(async () => {
    ctx = await createRealPostgresTestApp(5441);
  });

  afterAll(async () => {
    if (ctx) await ctx.stop();
  });

  beforeEach(async () => {
    await ctx.resetDatabase();

    await createAdminUser(ctx.prisma, 'admin@seatharbor.test', 'AdminSecret123!');
    const adminLogin = await request(ctx.app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'admin@seatharbor.test', password: 'AdminSecret123!' })
      .expect(200);
    adminToken = adminLogin.body.accessToken as string;

    const regA = await request(ctx.app.getHttpServer())
      .post('/api/auth/register')
      .send({ name: 'Alice User', email: 'alice@example.com', password: 'Password123!' })
      .expect(201);
    customerAToken = regA.body.accessToken as string;

    const regB = await request(ctx.app.getHttpServer())
      .post('/api/auth/register')
      .send({ name: 'Bob User', email: 'bob@example.com', password: 'Password123!' })
      .expect(201);
    customerBToken = regB.body.accessToken as string;
  });

  it('enforces auth security: password hashing, mass-assignment block, generic 401, JWT guard, correlation ID & security headers', async () => {
    const massAssignRes = await request(ctx.app.getHttpServer())
      .post('/api/auth/register')
      .send({
        name: 'Hacker',
        email: 'hacker@example.com',
        password: 'Password123!',
        role: 'ADMIN',
      })
      .expect(400);
    expect(massAssignRes.body.code).toBe('VALIDATION_ERROR');

    await request(ctx.app.getHttpServer())
      .post('/api/auth/register')
      .send({ name: 'Dup Alice', email: 'ALICE@example.com', password: 'Password123!' })
      .expect(409);

    const badLogin = await request(ctx.app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'alice@example.com', password: 'WrongPassword!' })
      .expect(401);
    expect(badLogin.body.message).toBe('Invalid email or password.');

    const meRes = await request(ctx.app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${customerAToken}`)
      .expect(200);
    expect(meRes.body.role).toBe('USER');
    expect(meRes.body.passwordHash).toBeUndefined();
    expect(meRes.headers['x-request-id']).toBeTruthy();
    expect(meRes.headers['x-content-type-options']).toBe('nosniff');

    await request(ctx.app.getHttpServer()).get('/api/bookings/me').expect(401);
    await request(ctx.app.getHttpServer())
      .get('/api/bookings/me')
      .set('Authorization', 'Bearer invalid.jwt.token')
      .expect(401);
  });

  it('enforces Admin RBAC, unique event codes (case-insensitive), search filters, and safe event deletion', async () => {
    // Non-admin blocked from admin endpoints
    await request(ctx.app.getHttpServer())
      .post('/api/events')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({
        eventCode: 'UNAUTH-1',
        name: 'Unauthorized Event',
        venue: 'Hall',
        category: 'concerts',
        startsAt: futureIso(5),
        ticketPrice: 50,
        availableSeats: 10,
      })
      .expect(403);

    await request(ctx.app.getHttpServer())
      .get('/api/admin/analytics')
      .set('Authorization', `Bearer ${customerAToken}`)
      .expect(403);

    // Create events across categories
    const concert = await request(ctx.app.getHttpServer())
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'conc-2026-1',
        name: 'Jazz Night Live',
        venue: 'Blue Note Bengaluru',
        category: 'concerts',
        startsAt: futureIso(10),
        ticketPrice: 49.99,
        availableSeats: 50,
      })
      .expect(201);
    expect(concert.body.eventCode).toBe('CONC-2026-1');
    expect(concert.body.category).toBe('CONCERT');

    // Duplicate event code rejected (case-insensitive)
    await request(ctx.app.getHttpServer())
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'CONC-2026-1',
        name: 'Duplicate Code',
        venue: 'Other Venue',
        category: 'conferences',
        startsAt: futureIso(12),
        ticketPrice: 80,
        availableSeats: 30,
      })
      .expect(409);

    const conf = await request(ctx.app.getHttpServer())
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'CONF-2026-1',
        name: 'Postgres Reliability Summit',
        venue: 'Mumbai Convention Hall',
        category: 'conferences',
        startsAt: futureIso(20),
        ticketPrice: 120,
        availableSeats: 100,
      })
      .expect(201);

    const pastEvt = await request(ctx.app.getHttpServer())
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'PAST-2026-1',
        name: 'Earlier Theatre Show',
        venue: 'Studio Theatre',
        category: 'theatre',
        startsAt: pastIso(2),
        ticketPrice: 30,
        availableSeats: 20,
      })
      .expect(201);

    // GET /api/events excludes past events
    const upcomingRes = await request(ctx.app.getHttpServer()).get('/api/events').expect(200);
    expect(upcomingRes.body.items).toHaveLength(2);

    // Search filters: name, venue, category, date range, price range
    const byCategory = await request(ctx.app.getHttpServer())
      .get('/api/events/search')
      .query({ category: 'conferences', minPrice: 100, maxPrice: 150, venue: 'Mumbai' })
      .expect(200);
    expect(byCategory.body.items).toHaveLength(1);
    expect(byCategory.body.items[0].id).toBe(conf.body.id);

    const byDateRange = await request(ctx.app.getHttpServer())
      .get('/api/events/search')
      .query({ dateFrom: futureIso(8), dateTo: futureIso(15), name: 'Jazz' })
      .expect(200);
    expect(byDateRange.body.items).toHaveLength(1);
    expect(byDateRange.body.items[0].id).toBe(concert.body.id);

    // Deleting an unbooked event succeeds
    await request(ctx.app.getHttpServer())
      .delete(`/api/events/${pastEvt.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    // Updating event code to existing code fails with 409
    await request(ctx.app.getHttpServer())
      .put(`/api/events/${conf.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ eventCode: 'conc-2026-1' })
      .expect(409);
  });

  it('enforces booking invariants, price snapshot immutability, BOLA ownership, cancellation, and add-seats', async () => {
    const evtRes = await request(ctx.app.getHttpServer())
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'SPRT-2026-1',
        name: 'Champions Track Finals',
        venue: 'Marina Circuit',
        category: 'sports',
        startsAt: futureIso(7),
        ticketPrice: 45.5,
        availableSeats: 5,
      })
      .expect(201);
    const eventId = evtRes.body.id as string;

    // Invalid ticket counts (0, negative, float, > available) never mutate inventory
    for (const badTickets of [0, -1, 1.5]) {
      await request(ctx.app.getHttpServer())
        .post(`/api/events/${eventId}/book`)
        .set('Authorization', `Bearer ${customerAToken}`)
        .send({ tickets: badTickets })
        .expect(400);
    }

    await request(ctx.app.getHttpServer())
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ tickets: 6 })
      .expect(409);

    const afterInvalid = await request(ctx.app.getHttpServer())
      .get(`/api/events/${eventId}`)
      .expect(200);
    expect(afterInvalid.body.availableSeats).toBe(5);

    // Valid booking by Alice
    const bookRes = await request(ctx.app.getHttpServer())
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${customerAToken}`)
      .set('Idempotency-Key', 'alice-first-booking')
      .send({ tickets: 2 })
      .expect(201);

    expect(bookRes.body.ticketCount).toBe(2);
    expect(bookRes.body.unitPrice).toBe(45.5);
    expect(bookRes.body.totalPrice).toBe(91);
    expect(bookRes.body.status).toBe('CONFIRMED');
    const bookingId = bookRes.body.id as string;
    const bookingRef = bookRes.body.bookingReference as string;

    // Admin raises price to $99.00 — existing booking MUST preserve $45.50 / $91.00
    await request(ctx.app.getHttpServer())
      .put(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ ticketPrice: 99 })
      .expect(200);

    const aliceBookings = await request(ctx.app.getHttpServer())
      .get('/api/bookings/me')
      .set('Authorization', `Bearer ${customerAToken}`)
      .expect(200);
    expect(aliceBookings.body.items).toHaveLength(1);
    expect(aliceBookings.body.items[0].unitPrice).toBe(45.5);
    expect(aliceBookings.body.items[0].totalPrice).toBe(91);
    expect(aliceBookings.body.items[0].event.currentTicketPrice).toBe(99);

    // Admin cannot delete event with bookings
    await request(ctx.app.getHttpServer())
      .delete(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(409);

    // Bob cannot cancel Alice's booking or read her ticket reference (BOLA check)
    await request(ctx.app.getHttpServer())
      .post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${customerBToken}`)
      .expect(403);

    await request(ctx.app.getHttpServer())
      .get(`/api/bookings/reference/${bookingRef}`)
      .set('Authorization', `Bearer ${customerBToken}`)
      .expect(403);

    // Alice can inspect her verifiable ticket reference; separate ticket checked in cannot be cancelled
    await request(ctx.app.getHttpServer())
      .get(`/api/bookings/reference/${bookingRef}`)
      .set('Authorization', `Bearer ${customerAToken}`)
      .expect(200);

    const checkInTicket = await request(ctx.app.getHttpServer())
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${customerBToken}`)
      .send({ tickets: 1 })
      .expect(201);
    const bobBookingId = checkInTicket.body.id as string;
    const bobRef = checkInTicket.body.bookingReference as string;

    await request(ctx.app.getHttpServer())
      .post(`/api/bookings/reference/${bobRef}/check-in`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    await request(ctx.app.getHttpServer())
      .post(`/api/bookings/reference/${bobRef}/check-in`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(409);

    // Checked-in booking cannot be cancelled afterwards
    await request(ctx.app.getHttpServer())
      .post(`/api/bookings/${bobBookingId}/cancel`)
      .set('Authorization', `Bearer ${customerBToken}`)
      .expect(409);

    // Admin adds 10 seats (200 OK per API contract)
    const addedRes = await request(ctx.app.getHttpServer())
      .post(`/api/events/${eventId}/add-seats`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ seats: 10 })
      .expect(200);
    expect(addedRes.body.availableSeats).toBe(12); // 5 - 2 - 1 + 10
    expect(addedRes.body.totalSeats).toBe(15);

    // Alice cancels before start -> seats restored, double cancel rejected
    const cancelRes = await request(ctx.app.getHttpServer())
      .post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${customerAToken}`)
      .expect(200);
    expect(cancelRes.body.status).toBe('CANCELLED');
    expect(cancelRes.body.totalPrice).toBe(91);

    await request(ctx.app.getHttpServer())
      .post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${customerAToken}`)
      .expect(409);

    const afterCancelEvt = await request(ctx.app.getHttpServer())
      .get(`/api/events/${eventId}`)
      .expect(200);
    expect(afterCancelEvt.body.availableSeats).toBe(14);

    // Admin analytics & CSV export & audit log
    const analytics = await request(ctx.app.getHttpServer())
      .get('/api/admin/analytics')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(analytics.body.summary.cancelledBookings).toBe(1);
    expect(analytics.body.summary.confirmedRevenueCents).toBe(9900);

    const audit = await request(ctx.app.getHttpServer())
      .get('/api/admin/audit-logs')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(audit.body.items.length).toBeGreaterThanOrEqual(4);

    // Admin CSV export returns text/csv and neutralizes formula payloads
    await request(ctx.app.getHttpServer())
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'CSV-INJ-1',
        name: '=HYPERLINK("http://evil.example","Click")',
        venue: 'Main Hall',
        category: 'conferences',
        startsAt: futureIso(12),
        ticketPrice: 20,
        availableSeats: 5,
      })
      .expect(201);

    const csvEvent = await ctx.prisma.event.findUniqueOrThrow({
      where: { eventCode: 'CSV-INJ-1' },
    });
    await request(ctx.app.getHttpServer())
      .post(`/api/events/${csvEvent.id}/book`)
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ tickets: 1 })
      .expect(201);

    const csvRes = await request(ctx.app.getHttpServer())
      .get('/api/admin/export/bookings.csv')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.text).toContain('"\'=HYPERLINK');
  });

  it('rejects past-event bookings & cancellations and verifies PostgreSQL CHECK constraints & rollbacks', async () => {
    const pastEvt = await ctx.prisma.event.create({
      data: {
        eventCode: 'PAST-CHECK-1',
        name: 'Already Started',
        venue: 'Old Hall',
        category: 'THEATRE',
        startsAt: new Date(pastIso(1)),
        ticketPriceCents: 2500,
        totalSeats: 10,
        availableSeats: 10,
      },
    });

    await request(ctx.app.getHttpServer())
      .post(`/api/events/${pastEvt.id}/book`)
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ tickets: 1 })
      .expect(409);

    // PostgreSQL CHECK constraint blocks negative available_seats even via raw SQL
    await expect(
      ctx.prisma.$executeRawUnsafe(
        `UPDATE events SET available_seats = -1 WHERE id = '${pastEvt.id}';`,
      ),
    ).rejects.toThrow();

    // Transaction rollback guarantee: forced failure mid-transaction leaves inventory untouched
    await expect(
      ctx.prisma.$transaction(async (tx) => {
        await tx.event.update({
          where: { id: pastEvt.id },
          data: { availableSeats: { decrement: 3 } },
        });
        throw new Error('Simulated mid-transaction DB failure');
      }),
    ).rejects.toThrow('Simulated mid-transaction DB failure');

    const refreshed = await ctx.prisma.event.findUniqueOrThrow({ where: { id: pastEvt.id } });
    expect(refreshed.availableSeats).toBe(10);

    // Health endpoint verifies live DB readiness
    const health = await request(ctx.app.getHttpServer()).get('/api/health').expect(200);
    expect(health.body.database).toBe('up');
  });

  it('hardens adversarial scenarios: idempotency edge cases, type coercion, INT4 overflow, cancelled events, past cancellations, constraints, and filters', async () => {
    // 1. Missing event with Idempotency-Key returns 404 (not 500 FK crash)
    await request(ctx.app.getHttpServer())
      .post('/api/events/00000000-0000-4000-8000-000000000000/book')
      .set('Authorization', `Bearer ${customerAToken}`)
      .set('Idempotency-Key', 'missing-evt-key-1')
      .send({ tickets: 1 })
      .expect(404);

    // 2. Malformed JSON and invalid UUID parameters return 400 (never 500)
    const malformed = await request(ctx.app.getHttpServer())
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email":')
      .expect(400);
    expect(['INVALID_JSON_PAYLOAD', 'VALIDATION_ERROR']).toContain(malformed.body.code);

    await request(ctx.app.getHttpServer()).get('/api/events/not-a-uuid').expect(400);

    // 3. Whitespace-only registration rejected; trimmed email succeeds
    await request(ctx.app.getHttpServer())
      .post('/api/auth/register')
      .send({ name: '   ', email: 'ws@example.com', password: '        ' })
      .expect(400);

    await request(ctx.app.getHttpServer())
      .post('/api/auth/register')
      .send({
        name: '  Trimmed User  ',
        email: '  trimmed@example.com  ',
        password: 'Password123!',
      })
      .expect(201);

    // 4. Create events covering capacity > 100, exact date-only range, INT4 overflow guard, and past-cancellation
    const bigEvtRes = await request(ctx.app.getHttpServer())
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'ADV-BIG-200',
        name: 'Stadium Cup Qualifier',
        venue: 'East Bowl',
        category: 'sports',
        startsAt: futureIso(5),
        ticketPrice: 25,
        availableSeats: 200,
      })
      .expect(201);
    const bigEvtId = bigEvtRes.body.id as string;

    // Coercion attacks: booleans, nulls, invalid numbers MUST fail 400
    await request(ctx.app.getHttpServer())
      .post(`/api/events/${bigEvtId}/book`)
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ tickets: true })
      .expect(400);
    await request(ctx.app.getHttpServer())
      .post(`/api/events/${bigEvtId}/book`)
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ tickets: null })
      .expect(400);
    await request(ctx.app.getHttpServer())
      .put(`/api/events/${bigEvtId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ ticketPrice: null })
      .expect(400);

    // Whole-number booking > 100 succeeds when <= availableSeats, and > availableSeats yields 409 INSUFFICIENT_SEATS
    const over100Res = await request(ctx.app.getHttpServer())
      .post(`/api/events/${bigEvtId}/book`)
      .set('Authorization', `Bearer ${customerAToken}`)
      .set('Idempotency-Key', 'big-order-120')
      .send({ tickets: 120 })
      .expect(201);
    expect(over100Res.body.ticketCount).toBe(120);

    const insufficientRes = await request(ctx.app.getHttpServer())
      .post(`/api/events/${bigEvtId}/book`)
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ tickets: 150 })
      .expect(409);
    expect(insufficientRes.body.code).toBe('INSUFFICIENT_SEATS');

    // 5. INT4 total price ceiling returns 400 BOOKING_TOTAL_TOO_LARGE (never 500 PG 22003)
    const luxuryEvt = await request(ctx.app.getHttpServer())
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'ADV-LUX-1M',
        name: 'Private Charter Experience',
        venue: 'VIP Lounge',
        category: 'concerts',
        startsAt: futureIso(6),
        ticketPrice: 1_000_000,
        availableSeats: 25,
      })
      .expect(201);
    const overflowRes = await request(ctx.app.getHttpServer())
      .post(`/api/events/${luxuryEvt.body.id as string}/book`)
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ tickets: 22 })
      .expect(400);
    expect(overflowRes.body.code).toBe('BOOKING_TOTAL_TOO_LARGE');

    // 6. Expired idempotency key is purged and reusable safely; in-progress null responseBody returns 409
    await ctx.prisma.bookingIdempotencyKey.updateMany({
      where: { key: 'big-order-120' },
      data: { expiresAt: new Date(pastIso(2)) },
    });
    const reusedAfterExpiry = await request(ctx.app.getHttpServer())
      .post(`/api/events/${bigEvtId}/book`)
      .set('Authorization', `Bearer ${customerAToken}`)
      .set('Idempotency-Key', 'big-order-120')
      .send({ tickets: 5 })
      .expect(201);
    expect(reusedAfterExpiry.body.idempotentReplay).toBeUndefined();
    expect(reusedAfterExpiry.body.ticketCount).toBe(5);

    const alice = await ctx.prisma.user.findUniqueOrThrow({
      where: { email: 'alice@example.com' },
    });
    await ctx.prisma.bookingIdempotencyKey.create({
      data: {
        userId: alice.id,
        eventId: bigEvtId,
        key: 'in-progress-key-1',
        requestHash: reusedAfterExpiry.body
          ? (
              await ctx.prisma.bookingIdempotencyKey.findUniqueOrThrow({
                where: { userId_key: { userId: alice.id, key: 'big-order-120' } },
              })
            ).requestHash
          : '',
        responseBody: undefined,
        expiresAt: new Date(futureIso(1)),
      },
    });
    const inProgRes = await request(ctx.app.getHttpServer())
      .post(`/api/events/${bigEvtId}/book`)
      .set('Authorization', `Bearer ${customerAToken}`)
      .set('Idempotency-Key', 'in-progress-key-1')
      .send({ tickets: 5 })
      .expect(409);
    expect(inProgRes.body.code).toBe('IDEMPOTENCY_IN_PROGRESS');

    // 7. Real PostgreSQL post-start cancellation block + CHECK (available_seats <= total_seats) + ON DELETE RESTRICT
    const shiftBooking = await request(ctx.app.getHttpServer())
      .post(`/api/events/${luxuryEvt.body.id as string}/book`)
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ tickets: 1 })
      .expect(201);
    await ctx.prisma.event.update({
      where: { id: luxuryEvt.body.id as string },
      data: { startsAt: new Date(Date.now() - 1000) },
    });
    await request(ctx.app.getHttpServer())
      .post(`/api/bookings/${shiftBooking.body.id as string}/cancel`)
      .set('Authorization', `Bearer ${customerAToken}`)
      .expect(409);

    await expect(
      ctx.prisma.$executeRawUnsafe(
        `UPDATE events SET available_seats = total_seats + 1 WHERE id = '${luxuryEvt.body.id as string}';`,
      ),
    ).rejects.toThrow();

    await expect(
      ctx.prisma.$executeRawUnsafe(
        `DELETE FROM events WHERE id = '${luxuryEvt.body.id as string}';`,
      ),
    ).rejects.toThrow();

    // 8. Cancelled event blocks bookings, add-seats, check-in, and excludes from default public catalog
    await request(ctx.app.getHttpServer())
      .put(`/api/events/${bigEvtId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'CANCELLED', imageUrl: '' })
      .expect(200);

    await request(ctx.app.getHttpServer())
      .post(`/api/events/${bigEvtId}/book`)
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ tickets: 1 })
      .expect(409);

    await request(ctx.app.getHttpServer())
      .post(`/api/events/${bigEvtId}/add-seats`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ seats: 5 })
      .expect(409);

    await request(ctx.app.getHttpServer())
      .post(`/api/bookings/reference/${over100Res.body.bookingReference as string}/check-in`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(409);

    const searchIncludePast = await request(ctx.app.getHttpServer())
      .get('/api/events/search?includePast=true')
      .expect(200);
    expect(
      (searchIncludePast.body.items as Array<{ id: string }>).some((e) => e.id === bigEvtId),
    ).toBe(false);

    // Invalid boolean query param rejected cleanly with 400
    await request(ctx.app.getHttpServer()).get('/api/events/search?includePast=bogus').expect(400);

    // Date-only dateTo includes same-day events
    const sameDayDate = new Date(futureIso(5)).toISOString().slice(0, 10);
    const sameDaySearch = await request(ctx.app.getHttpServer())
      .get(`/api/events/search?includeCancelled=true&dateFrom=${sameDayDate}&dateTo=${sameDayDate}`)
      .expect(200);
    expect((sameDaySearch.body.items as Array<{ id: string }>).some((e) => e.id === bigEvtId)).toBe(
      true,
    );

    // 9. Saved Events + Recommendations + Admin filters
    const liveRecEvt = await request(ctx.app.getHttpServer())
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'SAVED-REC-1',
        name: 'Saved Concert Recommendation',
        venue: 'Music Hall',
        category: 'concerts',
        startsAt: futureIso(9),
        ticketPrice: 35,
        availableSeats: 50,
      })
      .expect(201);

    await request(ctx.app.getHttpServer())
      .post(`/api/saved-events/${liveRecEvt.body.id as string}`)
      .set('Authorization', `Bearer ${customerAToken}`)
      .expect(201);

    const savedList = await request(ctx.app.getHttpServer())
      .get('/api/saved-events')
      .set('Authorization', `Bearer ${customerAToken}`)
      .expect(200);
    expect(savedList.body.items).toHaveLength(1);

    const recList = await request(ctx.app.getHttpServer())
      .get('/api/saved-events/recommendations')
      .set('Authorization', `Bearer ${customerAToken}`)
      .expect(200);
    expect(recList.body.items.length).toBeGreaterThanOrEqual(1);

    const filteredBookings = await request(ctx.app.getHttpServer())
      .get(
        `/api/admin/bookings?status=CONFIRMED&q=${encodeURIComponent(over100Res.body.bookingReference as string)}`,
      )
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(filteredBookings.body.items).toHaveLength(1);

    const filteredAudit = await request(ctx.app.getHttpServer())
      .get('/api/admin/audit-logs?action=BOOKING_CREATED')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(filteredAudit.body.items.length).toBeGreaterThanOrEqual(1);
  });
});
