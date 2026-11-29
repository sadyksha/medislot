import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { Clinic, Doctor, DoctorSchedule } from '../src/database/entities';
import { ClinicStatus } from '../src/database/enums';

/**
 * Runs against the local MySQL database (see apps/api/.env). Creates an isolated clinic with its
 * own doctor and schedule, then removes every row it created in afterAll.
 */

const CONCURRENT_PATIENTS = 25;

function dateInDays(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

describe('Public booking API (e2e, real HTTP + MySQL)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let dataSource: DataSource;

  const slug = `e2e-${randomUUID().slice(0, 8)}`;
  const date = dateInDays(3);
  let clinicId: string;
  let doctorId: string;

  beforeAll(async () => {
    process.env.RATE_LIMIT_ENABLED = 'false';

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    configureApp(app);
    await app.listen(0, '127.0.0.1');
    const address = app.getHttpServer().address() as { port: number };
    baseUrl = `http://127.0.0.1:${address.port}/api/public/${slug}`;

    dataSource = app.get(DataSource);

    const clinic = await dataSource.getRepository(Clinic).save(
      dataSource.getRepository(Clinic).create({
        name: 'E2E Clinic',
        slug,
        status: ClinicStatus.ACTIVE,
        timezone: 'UTC',
        workingDays: [0, 1, 2, 3, 4, 5, 6],
        currency: 'GBP',
      }),
    );
    clinicId = clinic.id;

    const doctor = await dataSource.getRepository(Doctor).save(
      dataSource.getRepository(Doctor).create({
        clinicId,
        fullName: 'Dr. E2E',
        slug: 'dr-e2e',
        specialty: 'Testing',
        consultationFee: '1000.00',
        slotDurationMinutes: 30,
        isActive: true,
      }),
    );
    doctorId = doctor.id;

    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
    await dataSource.getRepository(DoctorSchedule).save(
      dataSource.getRepository(DoctorSchedule).create({
        clinicId,
        doctorId,
        dayOfWeek: weekday,
        startTime: '09:00:00',
        endTime: '12:00:00',
        isActive: true,
      }),
    );
  });

  afterAll(async () => {
    if (dataSource && clinicId) {
      const params = [clinicId];
      await dataSource.query('DELETE FROM audit_logs WHERE clinic_id = ?', params);
      await dataSource.query('DELETE FROM bookings WHERE clinic_id = ?', params);
      await dataSource.query('DELETE FROM patients WHERE clinic_id = ?', params);
      await dataSource.query('DELETE FROM doctor_schedules WHERE clinic_id = ?', params);
      await dataSource.query('DELETE FROM doctor_schedule_overrides WHERE clinic_id = ?', params);
      await dataSource.query('DELETE FROM doctors WHERE clinic_id = ?', params);
      await dataSource.query('DELETE FROM clinics WHERE id = ?', params);
    }
    if (app) {
      await app.close();
    }
  });

  function bookingBody(startTime: string, key: string, name = 'Test Patient') {
    return {
      doctorId,
      date,
      startTime,
      patient: {
        fullName: name,
        phone: `+9779${Math.floor(10_000_000 + Math.random() * 89_999_999)}`,
        email: `${randomUUID().slice(0, 8)}@test.local`,
      },
      idempotencyKey: key,
    };
  }

  async function post(body: unknown) {
    const res = await fetch(`${baseUrl}/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return { status: res.status, body: (await res.json()) as Record<string, any> };
  }

  async function activeBookingsAt(startTime: string): Promise<number> {
    const rows = await dataSource.query(
      `SELECT COUNT(*) AS n FROM bookings
       WHERE clinic_id = ? AND doctor_id = ? AND booking_date = ? AND start_time = ? AND status <> 'cancelled'`,
      [clinicId, doctorId, date, `${startTime}:00`],
    );
    return Number(rows[0].n);
  }

  it('lists the doctor and reports availability for the test date', async () => {
    const res = await fetch(`${baseUrl}/slots?doctorId=${doctorId}&date=${date}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { slots: { startTime: string }[] };
    expect(body.slots.map((s) => s.startTime)).toEqual(['09:00', '09:30', '10:00', '10:30', '11:00', '11:30']);
  });

  it('lets exactly one of many simultaneous patients book the same slot', async () => {
    const attempts = Array.from({ length: CONCURRENT_PATIENTS }, (_, i) =>
      post(bookingBody('09:00', randomUUID(), `Patient ${i}`)),
    );
    const results = await Promise.all(attempts);

    const created = results.filter((r) => r.status === 201);
    const conflicts = results.filter((r) => r.status === 409);

    expect(created).toHaveLength(1);
    expect(conflicts).toHaveLength(CONCURRENT_PATIENTS - 1);
    expect(await activeBookingsAt('09:00')).toBe(1);
  });

  it('returns one booking to many retries that share an idempotency key', async () => {
    const key = randomUUID();
    const results = await Promise.all(
      Array.from({ length: 8 }, () => post(bookingBody('10:00', key, 'Retrying Patient'))),
    );

    const statuses = results.map((r) => r.status).sort();
    expect(statuses.every((s) => s === 200 || s === 201)).toBe(true);
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);

    const references = new Set(results.map((r) => r.body.reference));
    expect(references.size).toBe(1);
    expect(await activeBookingsAt('10:00')).toBe(1);
  });

  it('does not block bookings for different slots that run at the same time', async () => {
    const starts = ['10:30', '11:00', '11:30'];
    const results = await Promise.all(starts.map((s) => post(bookingBody(s, randomUUID()))));
    expect(results.map((r) => r.status)).toEqual([201, 201, 201]);
  });

  it('removes booked slots from the public slot list', async () => {
    const res = await fetch(`${baseUrl}/slots?doctorId=${doctorId}&date=${date}`);
    const body = (await res.json()) as { slots: { startTime: string }[] };
    // 09:00, 10:00, 10:30, 11:00, and 11:30 were booked by the earlier tests. Only 09:30 is left.
    expect(body.slots.map((s) => s.startTime)).toEqual(['09:30']);
  });

  it('rejects a reused idempotency key for a different slot', async () => {
    const key = randomUUID();
    const first = await post(bookingBody('09:30', key));
    expect(first.status).toBe(201);

    const reuse = await post(bookingBody('09:00', key));
    expect(reuse.status).toBe(409);
  });

  it('looks up, cancels, and reschedules a booking by reference code', async () => {
    // Look up an unknown reference -> 404
    const missing = await fetch(`${baseUrl}/bookings/MS-2026-NOPE1`);
    expect(missing.status).toBe(404);

    // Find the confirmed booking at 09:30 from the previous test
    const rows: { booking_reference: string }[] = await dataSource.query(
      `SELECT booking_reference FROM bookings WHERE clinic_id = ? AND booking_date = ? AND start_time = '09:30:00' AND status = 'confirmed' LIMIT 1`,
      [clinicId, date],
    );
    const ref0930 = rows[0].booking_reference;

    const lookup = await fetch(`${baseUrl}/bookings/${ref0930.toLowerCase()}`);
    expect(lookup.status).toBe(200);
    const lookupBody = (await lookup.json()) as Record<string, any>;
    expect(lookupBody.reference).toBe(ref0930);
    expect(lookupBody.status).toBe('confirmed');

    // Cancel 09:30 -> releases the slot
    const cancelRes = await fetch(`${baseUrl}/bookings/${ref0930}/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'Changed my mind' }),
    });
    expect(cancelRes.status).toBe(201);
    const cancelBody = (await cancelRes.json()) as Record<string, any>;
    expect(cancelBody.status).toBe('cancelled');
    expect(cancelBody.cancellationReason).toBe('Changed my mind');

    // Second cancel -> 409
    const cancelAgain = await fetch(`${baseUrl}/bookings/${ref0930}/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(cancelAgain.status).toBe(409);

    // Reschedule the 10:00 booking into the now-free 09:30 slot
    const rows1000: { booking_reference: string }[] = await dataSource.query(
      `SELECT booking_reference FROM bookings WHERE clinic_id = ? AND booking_date = ? AND start_time = '10:00:00' AND status = 'confirmed' LIMIT 1`,
      [clinicId, date],
    );
    const ref1000 = rows1000[0].booking_reference;

    const resched = await fetch(`${baseUrl}/bookings/${ref1000}/reschedule`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date, startTime: '09:30' }),
    });
    expect(resched.status).toBe(201);
    const reschedBody = (await resched.json()) as Record<string, any>;
    expect(reschedBody.status).toBe('confirmed');
    expect(reschedBody.startTime).toBe('09:30');
    expect(reschedBody.reference).not.toBe(ref1000);
  });
});
