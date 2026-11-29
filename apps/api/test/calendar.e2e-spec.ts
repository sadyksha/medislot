import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { Clinic, User } from '../src/database/entities';
import { ClinicStatus, UserRole } from '../src/database/enums';

/**
 * Master calendar: one day across every doctor. Runs against the local MySQL database. Every row
 * uses one unique prefix and is removed in afterAll.
 */

const PASSWORD = 'TestPass123!';
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
type Json = Record<string, any>;

function dateInDays(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

describe('Master calendar: all doctors for one day (e2e)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let dataSource: DataSource;

  const prefix = `urja-cal-${randomUUID().slice(0, 8)}`;
  const emailOf = (name: string) => `${prefix}-${name}@test.local`;
  const clinicSlug = `${prefix}-a`;

  let clinicId: string;
  let adminToken: string;
  let otherAdminToken: string;
  let doctorToken: string;

  let doctorAId: string;
  let doctorBId: string;
  let doctorCId: string;

  const CAL_DATE = dateInDays(26);
  const PAST_DATE = dateInDays(-2);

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

  /** Books through the public API, the same path patients use. Returns the booking id and reference. */
  async function bookAt(doctorId: string, date: string, startTime: string, name: string, phone: string) {
    const res = await fetch(`${baseUrl}/api/public/${clinicSlug}/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        doctorId,
        date,
        startTime,
        patient: { fullName: name, phone, email: `${randomUUID().slice(0, 8)}@test.local` },
        idempotencyKey: randomUUID(),
      }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as Json;
    const row: { id: string }[] = await dataSource.query('SELECT id FROM bookings WHERE booking_reference = ?', [
      body.reference,
    ]);
    return { id: row[0].id, reference: body.reference as string };
  }

  async function calendar(date?: string, token = adminToken) {
    const qs = date === undefined ? '' : `?date=${date}`;
    return call('GET', `/api/admin/calendar${qs}`, { token });
  }

  /** The column for one doctor, by name. */
  function column(body: Json, fullName: string): Json {
    const col = (body.doctors as Json[]).find((d) => d.doctor.fullName === fullName);
    if (!col) throw new Error(`no column for ${fullName}`);
    return col;
  }

  beforeAll(async () => {
    process.env.RATE_LIMIT_ENABLED = 'false';

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    configureApp(app);
    await app.listen(0, '127.0.0.1');
    const address = app.getHttpServer().address() as { port: number };
    baseUrl = `http://127.0.0.1:${address.port}`;

    dataSource = app.get(DataSource);
    const clinicRepo = dataSource.getRepository(Clinic);
    const clinic = await clinicRepo.save(
      clinicRepo.create({
        name: 'Calendar Clinic A',
        slug: clinicSlug,
        status: ClinicStatus.ACTIVE,
        timezone: 'UTC',
        workingDays: ALL_DAYS,
        currency: 'GBP',
      }),
    );
    const otherClinic = await clinicRepo.save(
      clinicRepo.create({
        name: 'Calendar Clinic B',
        slug: `${prefix}-b`,
        status: ClinicStatus.ACTIVE,
        timezone: 'UTC',
        workingDays: ALL_DAYS,
        currency: 'GBP',
      }),
    );
    clinicId = clinic.id;

    await makeUser(emailOf('admin-a'), UserRole.CLINIC_ADMIN, clinicId, 'Admin A');
    await makeUser(emailOf('admin-b'), UserRole.CLINIC_ADMIN, otherClinic.id, 'Admin B');
    await makeUser(emailOf('doctor'), UserRole.DOCTOR, clinicId, 'Doctor Login');
    adminToken = await loginAs(emailOf('admin-a'));
    otherAdminToken = await loginAs(emailOf('admin-b'));
    doctorToken = await loginAs(emailOf('doctor'));

    const createDoctor = async (token: string, fullName: string) => {
      const res = await call('POST', '/api/admin/doctors', {
        token,
        body: { fullName, specialty: 'General', consultationFee: 900, slotDurationMinutes: 30 },
      });
      expect(res.status).toBe(201);
      return res.body.id as string;
    };
    const setSchedule = async (doctorId: string, startTime: string, endTime: string) => {
      const res = await call('PUT', `/api/admin/doctors/${doctorId}/weekly-schedule`, {
        token: adminToken,
        body: { intervals: ALL_DAYS.map((dayOfWeek) => ({ dayOfWeek, startTime, endTime })) },
      });
      expect(res.status).toBe(200);
    };

    doctorAId = await createDoctor(adminToken, 'Dr Cal Alpha');
    doctorBId = await createDoctor(adminToken, 'Dr Cal Beta');
    doctorCId = await createDoctor(adminToken, 'Dr Cal Gamma');
    await setSchedule(doctorAId, '09:00', '13:00');
    await setSchedule(doctorBId, '14:00', '16:00');
    await setSchedule(doctorCId, '09:00', '10:00');

    // Doctor A: one confirmed, one arrived, one booked then cancelled (its time must show as free).
    await bookAt(doctorAId, CAL_DATE, '09:00', 'Cal Patient One', '+9779800000081');
    const arrived = await bookAt(doctorAId, CAL_DATE, '09:30', 'Cal Patient Two', '+9779800000082');
    const cancelled = await bookAt(doctorAId, CAL_DATE, '10:00', 'Cal Patient Three', '+9779800000083');
    const progress = await call('PATCH', `/api/admin/bookings/${arrived.id}/status`, {
      token: adminToken,
      body: { status: 'arrived' },
    });
    expect(progress.status).toBe(200);
    const cancel = await call('POST', `/api/admin/bookings/${cancelled.id}/cancel`, {
      token: adminToken,
      body: { reason: 'calendar test' },
    });
    expect(cancel.status).toBe(200);

    // Doctor B: one booking in the afternoon.
    await bookAt(doctorBId, CAL_DATE, '14:30', 'Cal Patient Four', '+9779800000084');

    // Doctor C: booked, then deactivated. The booking must still show.
    await bookAt(doctorCId, CAL_DATE, '09:00', 'Cal Patient Five', '+9779800000085');
    const off = await call('PATCH', `/api/admin/doctors/${doctorCId}`, {
      token: adminToken,
      body: { isActive: false },
    });
    expect(off.status).toBe(200);

    // A doctor at another clinic must not appear in clinic A's calendar.
    await call('POST', '/api/admin/doctors', {
      token: otherAdminToken,
      body: { fullName: 'Dr Other Clinic', specialty: 'General', consultationFee: 900, slotDurationMinutes: 30 },
    });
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
        await dataSource.query('DELETE FROM doctor_attendances WHERE clinic_id = ?', p);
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

  it('defaults to today in the clinic timezone when no date is sent', async () => {
    const res = await calendar();
    expect(res.status).toBe(200);
    expect(res.body.date).toBe(dateInDays(0));
    expect(res.body.isToday).toBe(true);
    expect(res.body.timezone).toBe('UTC');
  });

  it('lists every doctor in the clinic, and no other clinic’s doctor', async () => {
    const res = await calendar(CAL_DATE);
    expect(res.status).toBe(200);
    const names = (res.body.doctors as Json[]).map((d) => d.doctor.fullName).sort();
    expect(names).toEqual(['Dr Cal Alpha', 'Dr Cal Beta', 'Dr Cal Gamma']);
    expect(res.body.isToday).toBe(false);
  });

  it('shows bookings in time order, with the patient and status', async () => {
    const res = await calendar(CAL_DATE);
    const alpha = column(res.body, 'Dr Cal Alpha');
    const first = alpha.blocks[0];
    expect(first).toMatchObject({
      kind: 'booking',
      startTime: '09:00',
      endTime: '09:30',
      status: 'confirmed',
      patient: { fullName: 'Cal Patient One', phone: '+9779800000081' },
    });
    const second = alpha.blocks[1];
    expect(second).toMatchObject({ kind: 'booking', startTime: '09:30', status: 'arrived' });
    const starts = alpha.blocks.map((b: Json) => b.startTime);
    expect(starts).toEqual([...starts].sort());
  });

  it('shows the time of a cancelled booking as free, and never offers a booked time as free', async () => {
    const res = await calendar(CAL_DATE);
    const alpha = column(res.body, 'Dr Cal Alpha');
    const tenAm = alpha.blocks.find((b: Json) => b.startTime === '10:00');
    expect(tenAm).toEqual({ kind: 'free', startTime: '10:00', endTime: '10:30' });
    const freeAt = (alpha.blocks as Json[]).filter((b) => b.kind === 'free').map((b) => b.startTime);
    expect(freeAt).not.toContain('09:00');
    expect(freeAt).not.toContain('09:30');
    // 09:00 to 13:00 in 30-minute slots is 8 slots. Two are booked, so 6 remain.
    expect(alpha.freeCount).toBe(6);
    expect(alpha.bookingCount).toBe(2);
  });

  it('counts active bookings by status, and leaves cancelled bookings out', async () => {
    const res = await calendar(CAL_DATE);
    // Confirmed: Alpha 09:00, Beta 14:30, Gamma 09:00. Arrived: Alpha 09:30. Cancelled is not counted.
    expect(res.body.counts.confirmed).toBe(3);
    expect(res.body.counts.arrived).toBe(1);
    expect(res.body.counts.cancelled).toBe(0);
  });

  it('keeps a deactivated doctor’s bookings on the calendar and marks them inactive', async () => {
    const res = await calendar(CAL_DATE);
    const gamma = column(res.body, 'Dr Cal Gamma');
    expect(gamma.doctor.isActive).toBe(false);
    expect(gamma.bookingCount).toBe(1);
    expect(gamma.blocks[0]).toMatchObject({ kind: 'booking', patient: { fullName: 'Cal Patient Five' } });
  });

  it('a past day shows the bookings it has, and no free times', async () => {
    const res = await calendar(PAST_DATE);
    expect(res.status).toBe(200);
    for (const col of res.body.doctors as Json[]) {
      expect(col.freeCount).toBe(0);
      expect(col.bookingCount).toBe(0);
    }
  });

  it('refuses a date that is not a real calendar day (400)', async () => {
    expect((await calendar('2026-02-30')).status).toBe(400);
    expect((await calendar('not-a-date')).status).toBe(400);
  });

  it('is refused to a doctor user (403)', async () => {
    const res = await calendar(CAL_DATE, doctorToken);
    expect(res.status).toBe(403);
  });

  it('shows only the caller’s own clinic', async () => {
    const res = await calendar(CAL_DATE, otherAdminToken);
    expect(res.status).toBe(200);
    const names = (res.body.doctors as Json[]).map((d) => d.doctor.fullName);
    expect(names).toEqual(['Dr Other Clinic']);
    expect(res.body.counts.confirmed).toBe(0);
  });
});
