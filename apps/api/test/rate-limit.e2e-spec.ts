import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'crypto';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';

/** Rate limits are enabled here. This file runs in its own app instance, so counters start at zero. */
describe('Rate limiting (e2e)', () => {
  let app: INestApplication;
  let baseUrl: string;

  beforeAll(async () => {
    process.env.RATE_LIMIT_ENABLED = 'true';

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    configureApp(app);
    await app.listen(0, '127.0.0.1');
    const address = app.getHttpServer().address() as { port: number };
    baseUrl = `http://127.0.0.1:${address.port}/api`;
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  it('returns 429 on the 11th login attempt within a minute', async () => {
    const email = `ratelimit-${randomUUID().slice(0, 8)}@test.local`;
    const statuses: number[] = [];

    for (let i = 0; i < 11; i++) {
      const res = await fetch(`${baseUrl}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: 'WrongPass123!' }),
      });
      statuses.push(res.status);
    }

    expect(statuses.slice(0, 10).every((s) => s === 401)).toBe(true);
    expect(statuses[10]).toBe(429);
  });

  it('returns 429 on the 11th public booking attempt within a minute', async () => {
    // An empty body fails validation (400). The throttle runs first, so these attempts still count.
    const url = `${baseUrl}/public/no-such-clinic-${randomUUID().slice(0, 8)}/bookings`;
    const statuses: number[] = [];

    for (let i = 0; i < 11; i++) {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      statuses.push(res.status);
    }

    expect(statuses.slice(0, 10).every((s) => s === 400)).toBe(true);
    expect(statuses[10]).toBe(429);
  });
});
