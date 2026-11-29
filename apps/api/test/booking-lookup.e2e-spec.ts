import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { Clinic, User } from '../src/database/entities';
import { ClinicStatus, UserRole } from '../src/database/enums';
import { MailMessage, MailService } from '../src/modules/mail/mail.service';

/**
 * Ramu's slice: patient booking lookup with an emailed one-time code. Runs against the local MySQL
 * database. MailService is replaced by a recorder, so the test can read the code the patient would get.
 */

const PASSWORD = 'TestPass123!';
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
type Json = Record<string, any>;

function dateInDays(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** Lets background sends (fire-and-forget in the service) finish before we inspect the recorder. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

describe('Booking lookup with one-time codes (e2e)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let dataSource: DataSource;
  const sent: MailMessage[] = [];

  const prefix = `ramulook-${randomUUID().slice(0, 8)}`;
  const emailOf = (name: string) => `${prefix}-${name}@test.local`;
  const clinicSlug = `${prefix}-a`;
  const patientEmail = `Asha.${prefix}@Test.local`; // Mixed case on purpose: lookups must be case-insensitive.

  let clinicId: string;
  let adminToken: string;
  let doctorId: string;
  let bookingReference: string;

  async function call(
    method: string,
    path: string,
    options: { token?: string; body?: unknown } = {},
  ): Promise<{ status: number; body: Json }> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (options.token) headers.Authorization = `Bearer ${options.token}`;
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    const text = await res.text();
    return { status: res.status, body: text ? (JSON.parse(text) as Json) : {} };
  }

  async function makeUser(email: string, role: UserRole, clinic: string | null, fullName: string) {
    const repo = dataSource.getRepository(User);
    await repo.save(
      repo.create({
        email,
        fullName,
        role,
        clinicId: clinic,
        passwordHash: await bcrypt.hash(PASSWORD, 4),
        isActive: true,
      }),
    );
  }

  async function loginAs(email: string): Promise<string> {
    const res = await call('POST', '/api/auth/login', { body: { email, password: PASSWORD } });
    if (res.status !== 200) throw new Error(`login failed for ${email}: ${JSON.stringify(res.body)}`);
    return res.body.accessToken as string;
  }

  /** Pulls the 6-digit code out of the most recent email sent to this address. */
  function latestCodeFor(email: string): string {
    const message = [...sent].reverse().find((m) => m.to === email);
    const match = message ? /Your code is (\d{6})/.exec(message.text) : null;
    if (!match) throw new Error(`no code email found for ${email}`);
    return match[1];
  }

  function countSentTo(email: string): number {
    return sent.filter((m) => m.to === email).length;
  }

  const requestCode = (email: string) =>
    call('POST', `/api/public/${clinicSlug}/lookup/request-code`, { body: { email } });
  const verifyCode = (email: string, code: string) =>
    call('POST', `/api/public/${clinicSlug}/lookup/verify-code`, { body: { email, code } });

  beforeAll(async () => {
    process.env.RATE_LIMIT_ENABLED = 'false';

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailService)
      .useValue({
        send: async (message: MailMessage) => {
          sent.push(message);
        },
      })
      .compile();
    app = moduleRef.createNestApplication({ logger: false });
    configureApp(app);
    await app.listen(0, '127.0.0.1');
    const address = app.getHttpServer().address() as { port: number };
    baseUrl = `http://127.0.0.1:${address.port}`;

    dataSource = app.get(DataSource);
    const clinicRepo = dataSource.getRepository(Clinic);
    const clinic = await clinicRepo.save(
      clinicRepo.create({
        name: 'Ramu Lookup Clinic',
        slug: clinicSlug,
        status: ClinicStatus.ACTIVE,
        timezone: 'UTC',
        workingDays: ALL_DAYS,
        currency: 'GBP',
      }),
    );
    clinicId = clinic.id;

    await makeUser(emailOf('admin'), UserRole.CLINIC_ADMIN, clinicId, 'Admin');
    adminToken = await loginAs(emailOf('admin'));

    const doctor = await call('POST', '/api/admin/doctors', {
      token: adminToken,
      body: { fullName: 'Dr Lookup', specialty: 'General', consultationFee: 900, slotDurationMinutes: 30 },
    });
    expect(doctor.status).toBe(201);
    doctorId = doctor.body.id;

    const schedule = await call('PUT', `/api/admin/doctors/${doctorId}/weekly-schedule`, {
      token: adminToken,
      body: {
        intervals: ALL_DAYS.map((dayOfWeek) => ({ dayOfWeek, startTime: '09:00', endTime: '13:00' })),
      },
    });
    expect(schedule.status).toBe(200);
  });

  afterAll(async () => {
    if (dataSource) {
      const like = `${prefix}%`;
      const clinicRows: { id: string }[] = await dataSource.query('SELECT id FROM clinics WHERE slug LIKE ?', [like]);
      const userRows: { id: string }[] = await dataSource.query('SELECT id FROM users WHERE email LIKE ?', [like]);
      const userIds = userRows.map((r) => r.id);

      for (const { id } of clinicRows) {
        const p = [id];
        await dataSource.query('DELETE FROM audit_logs WHERE clinic_id = ?', p);
        await dataSource.query('DELETE FROM otp_verifications WHERE clinic_id = ?', p);
        await dataSource.query('DELETE FROM invoices WHERE clinic_id = ?', p);
        await dataSource.query('DELETE FROM bookings WHERE clinic_id = ?', p);
        await dataSource.query('DELETE FROM patients WHERE clinic_id = ?', p);
        await dataSource.query('DELETE FROM doctor_schedule_overrides WHERE clinic_id = ?', p);
        await dataSource.query('DELETE FROM doctor_schedules WHERE clinic_id = ?', p);
        await dataSource.query('DELETE FROM doctors WHERE clinic_id = ?', p);
      }
      if (userIds.length) {
        const ph = userIds.map(() => '?').join(',');
        await dataSource.query(`DELETE FROM audit_logs WHERE actor_user_id IN (${ph})`, userIds);
        await dataSource.query(`DELETE FROM refresh_tokens WHERE user_id IN (${ph})`, userIds);
      }
      await dataSource.query('DELETE FROM users WHERE email LIKE ?', [like]);
      await dataSource.query('DELETE FROM clinics WHERE slug LIKE ?', [like]);
    }
    if (app) await app.close();
  });

  describe('booking requires an email', () => {
    it('rejects a public booking without an email', async () => {
      const res = await call('POST', `/api/public/${clinicSlug}/bookings`, {
        body: {
          doctorId,
          date: dateInDays(20),
          startTime: '09:00',
          patient: { fullName: 'No Email', phone: '+447700900555' },
          idempotencyKey: randomUUID(),
        },
      });
      expect(res.status).toBe(400);
    });

    it('creates a booking with an email, stored in lowercase', async () => {
      const res = await call('POST', `/api/public/${clinicSlug}/bookings`, {
        body: {
          doctorId,
          date: dateInDays(20),
          startTime: '09:00',
          patient: { fullName: 'Asha Lookup', phone: '+447700900123', email: patientEmail },
          idempotencyKey: randomUUID(),
        },
      });
      expect(res.status).toBe(201);
      bookingReference = res.body.reference;

      const rows: { email: string }[] = await dataSource.query('SELECT email FROM patients WHERE clinic_id = ?', [
        clinicId,
      ]);
      expect(rows[0].email).toBe(patientEmail.toLowerCase());
    });
  });

  describe('requesting a code', () => {
    it('answers the same way for an unknown email and sends nothing', async () => {
      const unknown = `nobody.${prefix}@test.local`;
      const res = await requestCode(unknown);
      expect(res.status).toBe(202);
      await settle();
      expect(countSentTo(unknown)).toBe(0);
    });

    it('sends a code to a patient email, matching case-insensitively', async () => {
      sent.length = 0;
      const res = await requestCode(patientEmail.toUpperCase());
      expect(res.status).toBe(202);
      expect(res.body.message).toMatch(/code has been sent/);
      await settle();
      expect(countSentTo(patientEmail.toLowerCase())).toBe(1);
      expect(latestCodeFor(patientEmail.toLowerCase())).toMatch(/^\d{6}$/);
    });
  });

  describe('verifying a code', () => {
    it('rejects a wrong code', async () => {
      const real = latestCodeFor(patientEmail.toLowerCase());
      const wrong = real === '000000' ? '111111' : '000000';
      const res = await verifyCode(patientEmail, wrong);
      expect(res.status).toBe(400);
    });

    it('locks the code after five wrong guesses, even with the right one', async () => {
      const real = latestCodeFor(patientEmail.toLowerCase());
      const wrong = real === '000000' ? '111111' : '000000';
      for (let i = 0; i < 5; i++) {
        await verifyCode(patientEmail, wrong);
      }
      const res = await verifyCode(patientEmail, real);
      expect(res.status).toBe(400);
    });

    it('accepts a fresh code once, then refuses to reuse it', async () => {
      const requested = await requestCode(patientEmail);
      expect(requested.status).toBe(202);
      await settle();
      const code = latestCodeFor(patientEmail.toLowerCase());

      const ok = await verifyCode(patientEmail, code);
      expect(ok.status).toBe(200);
      expect(ok.body.bookings).toHaveLength(1);
      expect(ok.body.bookings[0]).toMatchObject({
        reference: bookingReference,
        status: 'confirmed',
        startTime: '09:00',
        isPast: false,
        doctor: { fullName: 'Dr Lookup' },
      });
      expect(ok.body.clinic.name).toBe('Ramu Lookup Clinic');

      const replay = await verifyCode(patientEmail, code);
      expect(replay.status).toBe(400);
    });

    it('refuses a code for an email that never asked for one', async () => {
      const res = await verifyCode(`stranger.${prefix}@test.local`, '123456');
      expect(res.status).toBe(400);
    });

    it('rejects a code that is not six digits, before any lookup', async () => {
      const res = await verifyCode(patientEmail, '12ab');
      expect(res.status).toBe(400);
    });
  });

  describe('request limits', () => {
    it('stops sending codes after three requests in the window, without an error', async () => {
      // Requests so far: one in "sends a code" and one in "accepts a fresh code". This is the third.
      const third = await requestCode(patientEmail);
      expect(third.status).toBe(202);
      await settle();
      const before = countSentTo(patientEmail.toLowerCase());

      const fourth = await requestCode(patientEmail);
      expect(fourth.status).toBe(202);
      expect(fourth.body.message).toBe(
        'If this email has bookings with the clinic, a code has been sent. It expires in 10 minutes.',
      );
      await settle();
      expect(countSentTo(patientEmail.toLowerCase())).toBe(before);
    });
  });
});
