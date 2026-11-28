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
 * Urja's attendance slice: geolocation check-in and check-out, monitoring, and audited overrides.
 * Runs against the local MySQL database. Every row it creates uses one unique prefix and is
 * removed in afterAll.
 *
 * Doctor A has no weekly schedule, so a check-in is always "present". Doctor B is rostered every
 * day from 09:00, so a past day with no record is "absent". Late classification is unit tested.
 */

const PASSWORD = 'TestPass123!';
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
type Json = Record<string, any>;

// Clinic location for the tests (Kathmandu), with a 150 m radius.
const CLINIC_LAT = '27.7172000';
const CLINIC_LNG = '85.3240000';
const INSIDE = { lat: 27.7172, lng: 85.324 }; // 0 m
const OUTSIDE = { lat: 27.7272, lng: 85.324 }; // about 1.1 km north

function dateInDays(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

describe('Attendance: geolocation check-in, monitoring, and overrides (e2e)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let dataSource: DataSource;

  const prefix = `urja-att-${randomUUID().slice(0, 8)}`;
  const emailOf = (name: string) => `${prefix}-${name}@test.local`;
  const clinicSlug = `${prefix}-a`;

  let clinicId: string;
  let adminToken: string;
  let otherAdminToken: string;
  let doctorAToken: string;
  let doctorBToken: string;
  let unlinkedDoctorToken: string;

  let doctorAId: string;
  let doctorBId: string;
  let otherClinicDoctorId: string;

  const PAST = dateInDays(-3);
  const PAST_END = dateInDays(-1);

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

  async function auditCount(action: string, entityId: string): Promise<number> {
    const rows: { n: number }[] = await dataSource.query(
      'SELECT COUNT(*) AS n FROM audit_logs WHERE action = ? AND entity_id = ?',
      [action, entityId],
    );
    return Number(rows[0].n);
  }

  /** Items from the admin monitoring list for one doctor and one date. */
  async function adminDay(date: string, doctorId: string) {
    const res = await call('GET', `/api/admin/attendance?date=${date}&doctorId=${doctorId}`, { token: adminToken });
    expect(res.status).toBe(200);
    return res.body.items[0] as Json;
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
        name: 'Urja Attendance Clinic',
        slug: clinicSlug,
        status: ClinicStatus.ACTIVE,
        timezone: 'UTC',
        workingDays: ALL_DAYS,
        currency: 'GBP',
        latitude: CLINIC_LAT,
        longitude: CLINIC_LNG,
        attendanceRadiusMeters: 150,
      }),
    );
    const otherClinic = await clinicRepo.save(
      clinicRepo.create({
        name: 'Urja Attendance Clinic B',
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
    await makeUser(emailOf('doctor-a'), UserRole.DOCTOR, clinicId, 'Doctor A');
    await makeUser(emailOf('doctor-b'), UserRole.DOCTOR, clinicId, 'Doctor B');
    await makeUser(emailOf('doctor-unlinked'), UserRole.DOCTOR, clinicId, 'Unlinked');
    adminToken = await loginAs(emailOf('admin-a'));
    otherAdminToken = await loginAs(emailOf('admin-b'));
    doctorAToken = await loginAs(emailOf('doctor-a'));
    doctorBToken = await loginAs(emailOf('doctor-b'));
    unlinkedDoctorToken = await loginAs(emailOf('doctor-unlinked'));

    const createDoctor = async (token: string, fullName: string) => {
      const res = await call('POST', '/api/admin/doctors', {
        token,
        body: { fullName, specialty: 'General', consultationFee: 900, slotDurationMinutes: 30 },
      });
      expect(res.status).toBe(201);
      return res.body.id as string;
    };
    doctorAId = await createDoctor(adminToken, 'Dr Attendance A');
    doctorBId = await createDoctor(adminToken, 'Dr Attendance B');
    otherClinicDoctorId = await createDoctor(otherAdminToken, 'Dr Other Clinic');

    // Link the doctor login accounts to their doctor profiles. Doctor logins are not created by the
    // admin UI yet, so the test links them directly.
    const linkDoctor = async (doctorId: string, email: string) => {
      const users: { id: string }[] = await dataSource.query('SELECT id FROM users WHERE email = ?', [email]);
      await dataSource.query('UPDATE doctors SET user_id = ? WHERE id = ?', [users[0].id, doctorId]);
    };
    await linkDoctor(doctorAId, emailOf('doctor-a'));
    await linkDoctor(doctorBId, emailOf('doctor-b'));

    const schedule = await call('PUT', `/api/admin/doctors/${doctorBId}/weekly-schedule`, {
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

  describe('check-in and check-out', () => {
    it('refuses a check-in from outside the clinic radius (403), and audits the attempt', async () => {
      const res = await call('POST', '/api/doctor/attendance/check-in', { token: doctorAToken, body: OUTSIDE });
      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/within 150 m/);
      expect(await auditCount('attendance.geofence_rejected', doctorAId)).toBe(1);

      // Nothing was recorded for today.
      const today = await adminDay(new Date().toISOString().slice(0, 10), doctorAId);
      expect(today.id).toBeNull();
    });

    it('checks in from inside the radius: present, verified, with the distance', async () => {
      const res = await call('POST', '/api/doctor/attendance/check-in', { token: doctorAToken, body: INSIDE });
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({
        status: 'present',
        derived: false,
        geofenceVerified: true,
        checkInDistanceMeters: 0,
        isManualOverride: false,
      });
      expect(res.body.checkInAt).not.toBeNull();
      expect(res.body.checkOutAt).toBeNull();
    });

    it('allows only one check-in per day, with 409', async () => {
      const res = await call('POST', '/api/doctor/attendance/check-in', { token: doctorAToken, body: INSIDE });
      expect(res.status).toBe(409);
    });

    it('refuses a check-out from outside the radius (403), and audits it', async () => {
      const res = await call('POST', '/api/doctor/attendance/check-out', { token: doctorAToken, body: OUTSIDE });
      expect(res.status).toBe(403);
      expect(await auditCount('attendance.geofence_rejected', doctorAId)).toBe(2);
    });

    it('checks out from inside the radius', async () => {
      const res = await call('POST', '/api/doctor/attendance/check-out', { token: doctorAToken, body: INSIDE });
      expect(res.status).toBe(200);
      expect(res.body.checkOutAt).not.toBeNull();
      expect(res.body.checkOutDistanceMeters).toBe(0);
    });

    it('allows only one check-out per day, with 409', async () => {
      const res = await call('POST', '/api/doctor/attendance/check-out', { token: doctorAToken, body: INSIDE });
      expect(res.status).toBe(409);
    });

    it('refuses a check-out before any check-in, with 409', async () => {
      const res = await call('POST', '/api/doctor/attendance/check-out', { token: doctorBToken, body: INSIDE });
      expect(res.status).toBe(409);
    });

    it('refuses a point about 200 m away, which is just outside the 150 m radius (403)', async () => {
      // 0.0018 degrees of latitude is roughly 200 m. Doctor B has not checked in yet, so this
      // refusal is only about distance.
      const res = await call('POST', '/api/doctor/attendance/check-in', {
        token: doctorBToken,
        body: { lat: 27.7172 + 0.0018, lng: 85.324 },
      });
      expect(res.status).toBe(403);
    });

    it('refuses a doctor login that is not linked to a doctor profile (403)', async () => {
      const res = await call('POST', '/api/doctor/attendance/check-in', {
        token: unlinkedDoctorToken,
        body: INSIDE,
      });
      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/No doctor profile/);
    });

    it('refuses a clinic admin on the doctor routes (403)', async () => {
      const res = await call('POST', '/api/doctor/attendance/check-in', { token: adminToken, body: INSIDE });
      expect(res.status).toBe(403);
    });

    it('refuses a check-in when the clinic has no location set up (409), then works again once set', async () => {
      await dataSource.query('UPDATE clinics SET latitude = NULL, longitude = NULL WHERE id = ?', [clinicId]);
      try {
        const res = await call('POST', '/api/doctor/attendance/check-in', { token: doctorBToken, body: INSIDE });
        expect(res.status).toBe(409);
        expect(res.body.message).toMatch(/location is not set up/);
      } finally {
        await dataSource.query('UPDATE clinics SET latitude = ?, longitude = ? WHERE id = ?', [
          CLINIC_LAT,
          CLINIC_LNG,
          clinicId,
        ]);
      }
      const retry = await call('POST', '/api/doctor/attendance/check-in', { token: doctorBToken, body: INSIDE });
      expect(retry.status).toBe(201);
    });
  });

  describe('monitoring', () => {
    it('shows today’s check-in and check-out times for a doctor who has done both', async () => {
      const today = new Date().toISOString().slice(0, 10);
      const a = await adminDay(today, doctorAId);
      expect(a).toMatchObject({ status: 'present', doctor: { id: doctorAId }, geofenceVerified: true });
      expect(a.checkInAt).not.toBeNull();
      expect(a.checkOutAt).not.toBeNull();
    });

    it('marks a past day absent when the doctor was rostered and has no record', async () => {
      const b = await adminDay(PAST, doctorBId);
      expect(b).toMatchObject({ id: null, status: 'absent', derived: true });
    });

    it('shows no status for a past day when the doctor was not rostered', async () => {
      const a = await adminDay(PAST, doctorAId);
      expect(a).toMatchObject({ id: null, status: null, derived: false });
    });

    it('lists every doctor for each day in a range', async () => {
      const res = await call('GET', `/api/admin/attendance?from=${PAST}&to=${PAST_END}`, { token: adminToken });
      expect(res.status).toBe(200);
      // Three days, and every doctor in the clinic (A, B, and the unlinked login is not a doctor profile).
      const clinicDoctors = new Set(res.body.items.map((i: Json) => i.doctorId));
      expect(clinicDoctors).toEqual(new Set([doctorAId, doctorBId]));
      expect(res.body.items).toHaveLength(3 * 2);
    });

    it('filters to one doctor', async () => {
      const res = await call('GET', `/api/admin/attendance?from=${PAST}&to=${PAST_END}&doctorId=${doctorBId}`, {
        token: adminToken,
      });
      expect(res.body.items).toHaveLength(3);
      expect(res.body.items.every((i: Json) => i.doctorId === doctorBId)).toBe(true);
    });

    it('refuses a doctor id from another clinic (404)', async () => {
      const res = await call('GET', `/api/admin/attendance?date=${PAST}&doctorId=${otherClinicDoctorId}`, {
        token: adminToken,
      });
      expect(res.status).toBe(404);
    });

    it('refuses ranges longer than 31 days, one-sided ranges, and ranges that run backwards (400)', async () => {
      const long = await call('GET', '/api/admin/attendance?from=2026-01-01&to=2026-02-15', { token: adminToken });
      expect(long.status).toBe(400);

      const oneSided = await call('GET', `/api/admin/attendance?from=${PAST}`, { token: adminToken });
      expect(oneSided.status).toBe(400);

      const backwards = await call('GET', `/api/admin/attendance?from=${PAST_END}&to=${PAST}`, { token: adminToken });
      expect(backwards.status).toBe(400);
    });

    it('is refused to a doctor login (403)', async () => {
      const res = await call('GET', `/api/admin/attendance?date=${PAST}`, { token: doctorAToken });
      expect(res.status).toBe(403);
    });
  });

  describe('overrides', () => {
    it('records an override with a reason, marks it, and audits the old and new status', async () => {
      const res = await call('POST', '/api/admin/attendance', {
        token: adminToken,
        body: { doctorId: doctorBId, date: PAST, status: 'present', reason: 'Signed in on the paper register' },
      });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        status: 'present',
        derived: false,
        isManualOverride: true,
        overrideReason: 'Signed in on the paper register',
        geofenceVerified: false,
      });
      expect(await auditCount('attendance.overridden', res.body.id)).toBe(1);

      const audit: { metadata: string }[] = await dataSource.query(
        "SELECT metadata FROM audit_logs WHERE action = 'attendance.overridden' AND entity_id = ?",
        [res.body.id],
      );
      const meta = typeof audit[0].metadata === 'string' ? JSON.parse(audit[0].metadata) : audit[0].metadata;
      expect(meta).toMatchObject({ doctorId: doctorBId, date: PAST, from: null, to: 'present' });
    });

    it('a later override changes the status and records the previous one', async () => {
      const res = await call('POST', '/api/admin/attendance', {
        token: adminToken,
        body: { doctorId: doctorBId, date: PAST, status: 'late', reason: 'Arrived late after the scan' },
      });
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('late');

      const audit: { metadata: string }[] = await dataSource.query(
        "SELECT metadata FROM audit_logs WHERE action = 'attendance.overridden' AND entity_id = ? ORDER BY created_at DESC LIMIT 1",
        [res.body.id],
      );
      const meta = typeof audit[0].metadata === 'string' ? JSON.parse(audit[0].metadata) : audit[0].metadata;
      expect(meta).toMatchObject({ from: 'present', to: 'late' });
    });

    it('requires a reason of at least 3 characters (400)', async () => {
      const none = await call('POST', '/api/admin/attendance', {
        token: adminToken,
        body: { doctorId: doctorBId, date: PAST_END, status: 'present' },
      });
      expect(none.status).toBe(400);

      const short = await call('POST', '/api/admin/attendance', {
        token: adminToken,
        body: { doctorId: doctorBId, date: PAST_END, status: 'present', reason: 'ok' },
      });
      expect(short.status).toBe(400);
    });

    it('refuses a future date (400)', async () => {
      const res = await call('POST', '/api/admin/attendance', {
        token: adminToken,
        body: { doctorId: doctorBId, date: dateInDays(5), status: 'present', reason: 'Planned in advance' },
      });
      expect(res.status).toBe(400);
    });

    it('cannot be used on a doctor from another clinic (404)', async () => {
      const res = await call('POST', '/api/admin/attendance', {
        token: adminToken,
        body: { doctorId: otherClinicDoctorId, date: PAST, status: 'present', reason: 'Wrong clinic' },
      });
      expect(res.status).toBe(404);
    });

    it('is refused to a doctor login (403)', async () => {
      const res = await call('POST', '/api/admin/attendance', {
        token: doctorBToken,
        body: { doctorId: doctorBId, date: PAST, status: 'present', reason: 'Doctor editing own record' },
      });
      expect(res.status).toBe(403);
    });

    it('is not visible across clinics: another clinic cannot override this clinic’s doctor (404)', async () => {
      const res = await call('POST', '/api/admin/attendance', {
        token: otherAdminToken,
        body: { doctorId: doctorBId, date: PAST, status: 'present', reason: 'Cross clinic attempt' },
      });
      expect(res.status).toBe(404);
    });
  });

  describe('doctor history', () => {
    it('shows the doctor their own days, including absences and the override', async () => {
      const res = await call('GET', `/api/doctor/attendance/me?from=${PAST}&to=${PAST_END}`, {
        token: doctorBToken,
      });
      expect(res.status).toBe(200);
      expect(res.body.items).toHaveLength(3);
      expect(res.body.items[0]).toMatchObject({ date: PAST, status: 'late', isManualOverride: true });
      expect(res.body.items[1]).toMatchObject({ date: dateInDays(-2), status: 'absent', derived: true });
      expect(res.body.items[2]).toMatchObject({ date: PAST_END, status: 'absent', derived: true });
    });

    it('refuses a range longer than 31 days (400)', async () => {
      const res = await call('GET', '/api/doctor/attendance/me?from=2026-01-01&to=2026-02-15', {
        token: doctorBToken,
      });
      expect(res.status).toBe(400);
    });

    it('is refused to a clinic admin (403)', async () => {
      const res = await call('GET', `/api/doctor/attendance/me?from=${PAST}&to=${PAST_END}`, { token: adminToken });
      expect(res.status).toBe(403);
    });
  });
});
