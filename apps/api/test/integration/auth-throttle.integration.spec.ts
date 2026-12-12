import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createRealPostgresTestApp, type TestDbContext } from '../helpers/pg-test-harness.js';

describe('Auth Rate Limiting Integration (Real PostgreSQL)', () => {
  let ctx: TestDbContext;
  let prevAuthLimit: string | undefined;

  beforeAll(async () => {
    prevAuthLimit = process.env.AUTH_THROTTLE_LIMIT;
    ctx = await createRealPostgresTestApp(5442, { authThrottleLimit: '2' });
  });

  afterAll(async () => {
    process.env.AUTH_THROTTLE_LIMIT = prevAuthLimit;
    if (ctx) await ctx.stop();
  });

  beforeEach(async () => {
    await ctx.resetDatabase();
    await request(ctx.app.getHttpServer())
      .post('/api/auth/register')
      .send({ name: 'Alice User', email: 'alice@example.com', password: 'Password123!' })
      .expect(201);
  });

  it('enforces AUTH_THROTTLE_LIMIT on repeated failed login attempts with HTTP 429', async () => {
    await request(ctx.app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'alice@example.com', password: 'WrongPassword!' })
      .expect(401);

    await request(ctx.app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'alice@example.com', password: 'WrongPassword!' })
      .expect(401);

    const throttled = await request(ctx.app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'alice@example.com', password: 'WrongPassword!' })
      .expect(429);

    expect(throttled.body.code).toBe('RATE_LIMIT_EXCEEDED');
  });
});
