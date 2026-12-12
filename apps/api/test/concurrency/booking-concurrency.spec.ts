import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createAdminUser,
  createRealPostgresTestApp,
  type TestDbContext,
} from '../helpers/pg-test-harness.js';

describe('Real PostgreSQL Concurrency & Contention Suite', () => {
  let ctx: TestDbContext;
  let adminToken: string;

  const futureIso = (daysAhead = 14) => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() + daysAhead);
    return d.toISOString();
  };

  beforeAll(async () => {
    ctx = await createRealPostgresTestApp(5442);
  });

  afterAll(async () => {
    if (ctx) await ctx.stop();
  });

  beforeEach(async () => {
    await ctx.resetDatabase();
    await createAdminUser(ctx.prisma, 'admin@concurrency.test', 'AdminSecret123!');
    const login = await request(ctx.app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'admin@concurrency.test', password: 'AdminSecret123!' })
      .expect(200);
    adminToken = login.body.accessToken as string;
  });

  async function registerUsers(count: number): Promise<string[]> {
    const tokens: string[] = [];
    for (let i = 0; i < count; i += 1) {
      const res = await request(ctx.app.getHttpServer())
        .post('/api/auth/register')
        .send({
          name: `Contender ${i}`,
          email: `contender-${i}@example.com`,
          password: 'Password123!',
        })
        .expect(201);
      tokens.push(res.body.accessToken as string);
    }
    return tokens;
  }

  it('Scenario 1: 100 concurrent booking requests for 1 remaining ticket -> exactly 1 succeeds, 99 rejected, 0 oversell', async () => {
    const evtRes = await request(ctx.app.getHttpServer())
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'SCARCE-100-VS-1',
        name: 'Single Seat Showcase',
        venue: 'Chamber Studio',
        category: 'concerts',
        startsAt: futureIso(10),
        ticketPrice: 75,
        availableSeats: 1,
      })
      .expect(201);
    const eventId = evtRes.body.id as string;

    const userTokens = await registerUsers(25);

    const results = await Promise.all(
      Array.from({ length: 100 }, (_, idx) => {
        const token = userTokens[idx % userTokens.length]!;
        return request(ctx.app.getHttpServer())
          .post(`/api/events/${eventId}/book`)
          .set('Authorization', `Bearer ${token}`)
          .send({ tickets: 1 });
      }),
    );

    const succeeded = results.filter((r) => r.status === 201);
    const rejected = results.filter((r) => r.status === 409);

    expect(succeeded).toHaveLength(1);
    expect(rejected).toHaveLength(99);

    const finalEvent = await ctx.prisma.event.findUniqueOrThrow({ where: { id: eventId } });
    const confirmedCount = await ctx.prisma.booking.count({
      where: { eventId, status: 'CONFIRMED' },
    });

    expect(finalEvent.availableSeats).toBe(0);
    expect(confirmedCount).toBe(1);

    console.info(
      `[CONCURRENCY_100_VS_1] total=100 succeeded=${succeeded.length} rejected=${rejected.length} finalAvailableSeats=${finalEvent.availableSeats} confirmedBookings=${confirmedCount}`,
    );
  });

  it('Scenario 2: 40 concurrent 2-ticket requests for 10 seats -> exactly 5 succeed, inventory hits 0 cleanly', async () => {
    const evtRes = await request(ctx.app.getHttpServer())
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'BATCH-40-VS-10',
        name: 'Limited 10 Seat Workshop',
        venue: 'Lab A',
        category: 'conferences',
        startsAt: futureIso(10),
        ticketPrice: 50,
        availableSeats: 10,
      })
      .expect(201);
    const eventId = evtRes.body.id as string;

    const userTokens = await registerUsers(20);
    const results = await Promise.all(
      Array.from({ length: 40 }, (_, idx) =>
        request(ctx.app.getHttpServer())
          .post(`/api/events/${eventId}/book`)
          .set('Authorization', `Bearer ${userTokens[idx % userTokens.length]!}`)
          .send({ tickets: 2 }),
      ),
    );

    const succeeded = results.filter((r) => r.status === 201);
    const rejected = results.filter((r) => r.status === 409);

    expect(succeeded).toHaveLength(5);
    expect(rejected).toHaveLength(35);

    const finalEvent = await ctx.prisma.event.findUniqueOrThrow({ where: { id: eventId } });
    const sumTickets = await ctx.prisma.booking.aggregate({
      where: { eventId, status: 'CONFIRMED' },
      _sum: { ticketCount: true },
    });

    expect(finalEvent.availableSeats).toBe(0);
    expect(sumTickets._sum.ticketCount).toBe(10);
  });

  it('Scenario 3 & 4: concurrent idempotent retries create exactly 1 booking; payload mismatch fails with 409', async () => {
    const evtRes = await request(ctx.app.getHttpServer())
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'IDEM-TEST-1',
        name: 'Idempotency Concert',
        venue: 'Hall C',
        category: 'concerts',
        startsAt: futureIso(8),
        ticketPrice: 40,
        availableSeats: 10,
      })
      .expect(201);
    const eventId = evtRes.body.id as string;

    const [token] = await registerUsers(1);
    const idemKey = 'retry-key-concurrent-001';

    const retries = await Promise.all(
      Array.from({ length: 10 }, () =>
        request(ctx.app.getHttpServer())
          .post(`/api/events/${eventId}/book`)
          .set('Authorization', `Bearer ${token}`)
          .set('Idempotency-Key', idemKey)
          .send({ tickets: 2 }),
      ),
    );

    expect(retries.every((r) => r.status === 201 || r.status === 200)).toBe(true);
    const uniqueRefs = new Set(retries.map((r) => r.body.bookingReference));
    expect(uniqueRefs.size).toBe(1);

    const totalBookings = await ctx.prisma.booking.count({ where: { eventId } });
    const evtAfter = await ctx.prisma.event.findUniqueOrThrow({ where: { id: eventId } });
    expect(totalBookings).toBe(1);
    expect(evtAfter.availableSeats).toBe(8);

    // Reusing same Idempotency-Key with different ticket count returns 409 Conflict
    await request(ctx.app.getHttpServer())
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', idemKey)
      .send({ tickets: 3 })
      .expect(409);

    expect(await ctx.prisma.booking.count({ where: { eventId } })).toBe(1);
  });

  it('Scenario 5: 10 simultaneous cancellation requests on one booking -> exactly 1 succeeds, seats restored once', async () => {
    const evtRes = await request(ctx.app.getHttpServer())
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'DOUBLE-CANCEL-1',
        name: 'Double Cancel Safeguard',
        venue: 'Stage B',
        category: 'theatre',
        startsAt: futureIso(9),
        ticketPrice: 60,
        availableSeats: 10,
      })
      .expect(201);
    const eventId = evtRes.body.id as string;

    const [token] = await registerUsers(1);
    const bookingRes = await request(ctx.app.getHttpServer())
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${token}`)
      .send({ tickets: 3 })
      .expect(201);
    const bookingId = bookingRes.body.id as string;

    const cancelAttempts = await Promise.all(
      Array.from({ length: 10 }, () =>
        request(ctx.app.getHttpServer())
          .post(`/api/bookings/${bookingId}/cancel`)
          .set('Authorization', `Bearer ${token}`),
      ),
    );

    expect(cancelAttempts.filter((r) => r.status === 200)).toHaveLength(1);
    expect(cancelAttempts.filter((r) => r.status === 409)).toHaveLength(9);

    const evtFinal = await ctx.prisma.event.findUniqueOrThrow({ where: { id: eventId } });
    expect(evtFinal.availableSeats).toBe(10);
    expect(evtFinal.availableSeats).toBeLessThanOrEqual(evtFinal.totalSeats);
  });

  it('Scenario 6 & 7: concurrent add-seats + bookings maintain seat invariant, and concurrent duplicate event codes allow only 1', async () => {
    const evtRes = await request(ctx.app.getHttpServer())
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'CONC-SEAT-ADD-1',
        name: 'Dynamic Capacity Arena',
        venue: 'Arena 1',
        category: 'sports',
        startsAt: futureIso(12),
        ticketPrice: 55,
        availableSeats: 5,
      })
      .expect(201);
    const eventId = evtRes.body.id as string;
    const tokens = await registerUsers(15);

    const ops = [
      ...Array.from({ length: 20 }, (_, i) =>
        request(ctx.app.getHttpServer())
          .post(`/api/events/${eventId}/book`)
          .set('Authorization', `Bearer ${tokens[i % tokens.length]!}`)
          .send({ tickets: 1 }),
      ),
      request(ctx.app.getHttpServer())
        .post(`/api/events/${eventId}/add-seats`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ seats: 5 }),
    ];

    await Promise.all(ops);

    const evtFinal = await ctx.prisma.event.findUniqueOrThrow({ where: { id: eventId } });
    const confirmedSum = await ctx.prisma.booking.aggregate({
      where: { eventId, status: 'CONFIRMED' },
      _sum: { ticketCount: true },
    });

    expect(evtFinal.totalSeats).toBe(10);
    expect(evtFinal.totalSeats - evtFinal.availableSeats).toBe(confirmedSum._sum.ticketCount ?? 0);
    expect(evtFinal.availableSeats).toBeGreaterThanOrEqual(0);

    // Concurrent duplicate event code creation -> exactly 1 succeeds, 9 fail 409
    const createAttempts = await Promise.all(
      Array.from({ length: 10 }, (_, idx) =>
        request(ctx.app.getHttpServer())
          .post('/api/events')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({
            eventCode: idx % 2 === 0 ? 'RACE-CODE-1' : 'race-code-1',
            name: `Race Event ${idx}`,
            venue: 'Hall',
            category: 'concerts',
            startsAt: futureIso(15),
            ticketPrice: 30,
            availableSeats: 20,
          }),
      ),
    );

    expect(createAttempts.filter((r) => r.status === 201)).toHaveLength(1);
    expect(createAttempts.filter((r) => r.status === 409)).toHaveLength(9);
  });

  it('Scenario 8, 9 & 10: concurrent PUT duplicate code, DELETE vs book race (zero 500s), and concurrent check-in lock', async () => {
    // Scenario 8: Concurrent PUT updating eventCode to COLLIDE-PUT -> exactly 1 succeeds, 4 fail with 409 DUPLICATE_EVENT_CODE
    const e1 = await request(ctx.app.getHttpServer())
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'PUT-BASE-1',
        name: 'Put Base One',
        venue: 'Hall 1',
        category: 'conferences',
        startsAt: futureIso(10),
        ticketPrice: 40,
        availableSeats: 20,
      })
      .expect(201);

    const targets: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      const created = await request(ctx.app.getHttpServer())
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          eventCode: `PUT-RACE-${i}`,
          name: `Put Race ${i}`,
          venue: 'Hall 2',
          category: 'conferences',
          startsAt: futureIso(11),
          ticketPrice: 40,
          availableSeats: 10,
        })
        .expect(201);
      targets.push(created.body.id as string);
    }

    const putResults = await Promise.all(
      targets.map((id) =>
        request(ctx.app.getHttpServer())
          .put(`/api/events/${id}`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ eventCode: 'COLLIDE-PUT' }),
      ),
    );
    expect(putResults.every((r) => r.status !== 500)).toBe(true);
    expect(putResults.filter((r) => r.status === 200)).toHaveLength(1);
    expect(putResults.filter((r) => r.status === 409)).toHaveLength(4);
    expect(
      putResults
        .filter((r) => r.status === 409)
        .every((r) => r.body.code === 'DUPLICATE_EVENT_CODE'),
    ).toBe(true);

    // Scenario 9: Concurrent DELETE vs book on unbooked event -> zero 500 FK crashes
    const raceEventRes = await request(ctx.app.getHttpServer())
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'DEL-BOOK-RACE',
        name: 'Delete Book Race',
        venue: 'Studio',
        category: 'theatre',
        startsAt: futureIso(12),
        ticketPrice: 50,
        availableSeats: 5,
      })
      .expect(201);
    const raceEventId = raceEventRes.body.id as string;
    const [buyerToken] = await registerUsers(1);

    const [delRes, bookRes] = await Promise.all([
      request(ctx.app.getHttpServer())
        .delete(`/api/events/${raceEventId}`)
        .set('Authorization', `Bearer ${adminToken}`),
      request(ctx.app.getHttpServer())
        .post(`/api/events/${raceEventId}/book`)
        .set('Authorization', `Bearer ${buyerToken}`)
        .send({ tickets: 1 }),
    ]);
    expect(delRes.status).not.toBe(500);
    expect(bookRes.status).not.toBe(500);
    expect(delRes.status === 200 || delRes.status === 409).toBe(true);

    // Scenario 10: Concurrent ticket check-in -> exactly 1 succeeds (200), 9 rejected (409)
    const checkInBooking = await request(ctx.app.getHttpServer())
      .post(`/api/events/${e1.body.id as string}/book`)
      .set('Authorization', `Bearer ${buyerToken}`)
      .send({ tickets: 2 })
      .expect(201);
    const ref = checkInBooking.body.bookingReference as string;

    const checkInAttempts = await Promise.all(
      Array.from({ length: 10 }, () =>
        request(ctx.app.getHttpServer())
          .post(`/api/bookings/reference/${ref}/check-in`)
          .set('Authorization', `Bearer ${adminToken}`),
      ),
    );
    expect(checkInAttempts.filter((r) => r.status === 200)).toHaveLength(1);
    expect(checkInAttempts.filter((r) => r.status === 409)).toHaveLength(9);
  });
});
