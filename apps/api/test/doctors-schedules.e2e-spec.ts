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
 * Urja's slice: departments, doctors, weekly schedules, and date overrides. Runs against the
 * local MySQL database. Every row it creates uses one unique prefix and is removed in afterAll.
 */

const PASSWORD = 'TestPass123!';
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
type Json = Record<string, any>;

function dateInDays(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function weekdayOfDate(iso: string): number {
  return new Date(`${iso}T00:00:00Z`).getUTCDay();
}

describe('Doctors, departments, schedules, and overrides (e2e)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let dataSource: DataSource;

  const prefix = `urja-${randomUUID().slice(0, 8)}`;
  const emailOf = (name: string) => `${prefix}-${name}@test.local`;
  const clinicSlug = `${prefix}-a`;

  let clinicId: string;
  let otherClinicId: string;
  let adminToken: string;
  let otherAdminToken: string;
  let doctorToken: string;

  let departmentId: string;
  let doctorId: string;
  let doctorSlug: string;
  let otherClinicDoctorId: string;

  // Target dates for booking and override tests. Far enough out to avoid "today" edge cases.
  const bookingDate = dateInDays(10);
  const bookingWeekday = weekdayOfDate(bookingDate);
  const dayOffDate = dateInDays(11);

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

  /** Weekly schedule body: 09:00 to 13:00 on each listed day, 30-minute slots. */
  function weekly(days: number[], start = '09:00', end = '13:00') {
    return days.map((dayOfWeek) => ({ dayOfWeek, startTime: start, endTime: end }));
  }

  async function createBooking(date: string, startTime: string, name: string) {
    const res = await fetch(`${baseUrl}/api/public/${clinicSlug}/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        doctorId,
        date,
        startTime,
        patient: {
          fullName: name,
          phone: `+9779${Math.floor(10_000_000 + Math.random() * 89_999_999)}`,
          email: `${randomUUID().slice(0, 8)}@test.local`,
        },
        idempotencyKey: randomUUID(),
      }),
    });
    return { status: res.status, body: (await res.json()) as Json };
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

    const clinicA = await clinicRepo.save(
      clinicRepo.create({
        name: 'Urja Clinic A',
        slug: clinicSlug,
        status: ClinicStatus.ACTIVE,
        timezone: 'UTC',
        workingDays: ALL_DAYS,
        currency: 'GBP',
      }),
    );
    const clinicB = await clinicRepo.save(
      clinicRepo.create({
        name: 'Urja Clinic B',
        slug: `${prefix}-b`,
        status: ClinicStatus.ACTIVE,
        timezone: 'UTC',
        workingDays: ALL_DAYS,
        currency: 'GBP',
      }),
    );
    clinicId = clinicA.id;
    otherClinicId = clinicB.id;

    await makeUser(emailOf('admin-a'), UserRole.CLINIC_ADMIN, clinicId, 'Admin A');
    await makeUser(emailOf('admin-b'), UserRole.CLINIC_ADMIN, otherClinicId, 'Admin B');
    await makeUser(emailOf('doctor-a'), UserRole.DOCTOR, clinicId, 'Doctor A');

    adminToken = await loginAs(emailOf('admin-a'));
    otherAdminToken = await loginAs(emailOf('admin-b'));
    doctorToken = await loginAs(emailOf('doctor-a'));

    // A doctor in the other clinic, to prove tenant isolation.
    const other = await call('POST', '/api/admin/doctors', {
      token: otherAdminToken,
      body: { fullName: 'Dr Other Clinic', specialty: 'General' },
    });
    expect(other.status).toBe(201);
    otherClinicDoctorId = other.body.id;
  });

  afterAll(async () => {
    if (dataSource) {
      const like = `${prefix}%`;
      const clinicRows: { id: string }[] = await dataSource.query(
        'SELECT id FROM clinics WHERE slug LIKE ?',
        [like],
      );
      const clinicIds = clinicRows.map((r) => r.id);
      const userRows: { id: string }[] = await dataSource.query(
        'SELECT id FROM users WHERE email LIKE ?',
        [like],
      );
      const userIds = userRows.map((r) => r.id);

      for (const id of clinicIds) {
        const p = [id];
        await dataSource.query('DELETE FROM audit_logs WHERE clinic_id = ?', p);
        await dataSource.query('DELETE FROM bookings WHERE clinic_id = ?', p);
        await dataSource.query('DELETE FROM patients WHERE clinic_id = ?', p);
        await dataSource.query('DELETE FROM doctor_schedule_overrides WHERE clinic_id = ?', p);
        await dataSource.query('DELETE FROM doctor_schedules WHERE clinic_id = ?', p);
        await dataSource.query('DELETE FROM doctors WHERE clinic_id = ?', p);
        await dataSource.query('DELETE FROM departments WHERE clinic_id = ?', p);
      }
      if (userIds.length) {
        const ph = userIds.map(() => '?').join(',');
        await dataSource.query(`DELETE FROM audit_logs WHERE actor_user_id IN (${ph})`, userIds);
        await dataSource.query(`DELETE FROM refresh_tokens WHERE user_id IN (${ph})`, userIds);
      }
      await dataSource.query('DELETE FROM users WHERE email LIKE ?', [like]);
      await dataSource.query('DELETE FROM clinics WHERE slug LIKE ?', [like]);
    }
    if (app) {
      await app.close();
    }
  });

  describe('departments', () => {
    it('creates a department and rejects a duplicate name', async () => {
      const created = await call('POST', '/api/admin/departments', {
        token: adminToken,
        body: { name: 'Cardiology', description: 'Heart care' },
      });
      expect(created.status).toBe(201);
      departmentId = created.body.id;
      expect(created.body.isActive).toBe(true);

      const dup = await call('POST', '/api/admin/departments', {
        token: adminToken,
        body: { name: 'Cardiology' },
      });
      expect(dup.status).toBe(409);
    });

    it('rejects a name that is too short', async () => {
      const res = await call('POST', '/api/admin/departments', {
        token: adminToken,
        body: { name: 'A' },
      });
      expect(res.status).toBe(400);
    });

    it('lists departments with doctor counts and can deactivate one', async () => {
      const list = await call('GET', '/api/admin/departments', { token: adminToken });
      expect(list.status).toBe(200);
      expect(list.body.find((d: Json) => d.id === departmentId)).toMatchObject({ name: 'Cardiology' });

      const patched = await call('PATCH', `/api/admin/departments/${departmentId}`, {
        token: adminToken,
        body: { isActive: false },
      });
      expect(patched.status).toBe(200);
      expect(patched.body.isActive).toBe(false);

      // Re-activate so the doctor tests below can use it.
      await call('PATCH', `/api/admin/departments/${departmentId}`, {
        token: adminToken,
        body: { isActive: true },
      });
    });
  });

  describe('doctors', () => {
    it('creates a doctor with a generated slug and default slot length', async () => {
      const res = await call('POST', '/api/admin/doctors', {
        token: adminToken,
        body: {
          fullName: 'Dr. Schedule Test',
          specialty: 'Cardiology',
          departmentId,
          consultationFee: 1500,
        },
      });
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({
        fullName: 'Dr. Schedule Test',
        slug: 'dr-schedule-test',
        slotDurationMinutes: 30,
        consultationFee: 1500,
        department: { id: departmentId, name: 'Cardiology' },
      });
      doctorId = res.body.id;
      doctorSlug = res.body.slug;
    });

    it('gives a second doctor with the same name a unique slug', async () => {
      const res = await call('POST', '/api/admin/doctors', {
        token: adminToken,
        body: { fullName: 'Dr. Schedule Test', specialty: 'General' },
      });
      expect(res.status).toBe(201);
      expect(res.body.slug).toBe('dr-schedule-test-2');
      expect(doctorSlug).toBe('dr-schedule-test');
    });

    it('rejects a slot length that is not a multiple of 5 minutes', async () => {
      const res = await call('POST', '/api/admin/doctors', {
        token: adminToken,
        body: { fullName: 'Dr Bad Slot', specialty: 'General', slotDurationMinutes: 7 },
      });
      expect(res.status).toBe(400);
    });

    it('rejects a department that is inactive', async () => {
      await call('PATCH', `/api/admin/departments/${departmentId}`, {
        token: adminToken,
        body: { isActive: false },
      });
      const res = await call('POST', '/api/admin/doctors', {
        token: adminToken,
        body: { fullName: 'Dr Inactive Dept', specialty: 'General', departmentId },
      });
      expect(res.status).toBe(400);
      await call('PATCH', `/api/admin/departments/${departmentId}`, {
        token: adminToken,
        body: { isActive: true },
      });
    });

    it('searches and filters the doctor list', async () => {
      const search = await call('GET', '/api/admin/doctors?q=schedule%20test', { token: adminToken });
      expect(search.status).toBe(200);
      expect(search.body.length).toBe(2);

      const byDept = await call('GET', `/api/admin/doctors?departmentId=${departmentId}`, {
        token: adminToken,
      });
      expect(byDept.body.map((d: Json) => d.id)).toEqual([doctorId]);
    });

    it('updates a doctor profile', async () => {
      const res = await call('PATCH', `/api/admin/doctors/${doctorId}`, {
        token: adminToken,
        body: { specialty: 'Interventional Cardiology', slotDurationMinutes: 20, departmentId: null },
      });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        specialty: 'Interventional Cardiology',
        slotDurationMinutes: 20,
        departmentId: null,
      });
    });

    it('keeps other clinics out (tenant isolation)', async () => {
      const read = await call('GET', `/api/admin/doctors/${doctorId}`, { token: otherAdminToken });
      expect(read.status).toBe(404);

      const patch = await call('PATCH', `/api/admin/doctors/${doctorId}`, {
        token: otherAdminToken,
        body: { specialty: 'Hacked' },
      });
      expect(patch.status).toBe(404);

      const mine = await call('GET', `/api/admin/doctors/${otherClinicDoctorId}`, {
        token: adminToken,
      });
      expect(mine.status).toBe(404);
    });

    it('blocks doctor users and other roles from the admin doctor routes', async () => {
      const res = await call('GET', '/api/admin/doctors', { token: doctorToken });
      expect(res.status).toBe(403);
    });
  });

  describe('weekly schedule', () => {
    it('saves a valid weekly schedule and returns it', async () => {
      const res = await call('PUT', `/api/admin/doctors/${doctorId}/weekly-schedule`, {
        token: adminToken,
        body: { intervals: weekly(ALL_DAYS) },
      });
      expect(res.status).toBe(200);
      expect(res.body.intervals).toHaveLength(7);
      expect(res.body.intervals[0]).toMatchObject({ startTime: '09:00', endTime: '13:00' });
      expect(res.body.conflictingBookings).toEqual([]);

      const read = await call('GET', `/api/admin/doctors/${doctorId}/weekly-schedule`, {
        token: adminToken,
      });
      expect(read.body.intervals).toHaveLength(7);
    });

    it('rejects overlapping intervals on the same day', async () => {
      const res = await call('PUT', `/api/admin/doctors/${doctorId}/weekly-schedule`, {
        token: adminToken,
        body: {
          intervals: [
            { dayOfWeek: 1, startTime: '09:00', endTime: '12:00' },
            { dayOfWeek: 1, startTime: '11:30', endTime: '14:00' },
          ],
        },
      });
      expect(res.status).toBe(400);
      expect(res.body.message.join(' ')).toMatch(/must not overlap/);
    });

    it('rejects an end time before the start time and malformed times', async () => {
      const backwards = await call('PUT', `/api/admin/doctors/${doctorId}/weekly-schedule`, {
        token: adminToken,
        body: { intervals: [{ dayOfWeek: 1, startTime: '13:00', endTime: '09:00' }] },
      });
      expect(backwards.status).toBe(400);

      const malformed = await call('PUT', `/api/admin/doctors/${doctorId}/weekly-schedule`, {
        token: adminToken,
        body: { intervals: [{ dayOfWeek: 1, startTime: '9am', endTime: '13:00' }] },
      });
      expect(malformed.status).toBe(400);
    });

    it('refuses to save hours that would strand an existing booking, until confirmed', async () => {
      // Book 10:00 on the booking date through the public API.
      const booked = await createBooking(bookingDate, '10:00', 'Conflict Patient');
      expect(booked.status).toBe(201);
      const reference = booked.body.reference as string;

      const withoutBookingDay = weekly(ALL_DAYS.filter((d) => d !== bookingWeekday));
      const blocked = await call('PUT', `/api/admin/doctors/${doctorId}/weekly-schedule`, {
        token: adminToken,
        body: { intervals: withoutBookingDay },
      });
      expect(blocked.status).toBe(409);
      expect(blocked.body.conflictingBookings).toHaveLength(1);
      expect(blocked.body.conflictingBookings[0]).toMatchObject({
        bookingDate,
        startTime: '10:00',
        patientName: 'Conflict Patient',
      });

      // Confirming saves the schedule but does not cancel the booking.
      const confirmed = await call('PUT', `/api/admin/doctors/${doctorId}/weekly-schedule`, {
        token: adminToken,
        body: { intervals: withoutBookingDay, confirmConflicts: true },
      });
      expect(confirmed.status).toBe(200);
      expect(confirmed.body.conflictingBookings).toHaveLength(1);

      const rows = await dataSource.query('SELECT status FROM bookings WHERE booking_reference = ?', [
        reference,
      ]);
      expect(rows[0].status).toBe('confirmed');

      // Restore the full week for the remaining tests.
      const restored = await call('PUT', `/api/admin/doctors/${doctorId}/weekly-schedule`, {
        token: adminToken,
        body: { intervals: weekly(ALL_DAYS), confirmConflicts: true },
      });
      expect(restored.status).toBe(200);
    });
  });

  describe('date overrides', () => {
    let overrideId: string;

    it('adds a day off and public slots for that date are empty', async () => {
      const before = await fetch(
        `${baseUrl}/api/public/${clinicSlug}/slots?doctorId=${doctorId}&date=${dayOffDate}`,
      );
      const beforeBody = (await before.json()) as { slots: unknown[] };
      expect(beforeBody.slots.length).toBeGreaterThan(0);

      const res = await call('POST', `/api/admin/doctors/${doctorId}/date-overrides`, {
        token: adminToken,
        body: { overrideDate: dayOffDate, type: 'day_off', reason: 'Leave' },
      });
      expect(res.status).toBe(201);
      overrideId = res.body.override.id;
      expect(res.body.conflictingBookings).toEqual([]);

      const after = await fetch(
        `${baseUrl}/api/public/${clinicSlug}/slots?doctorId=${doctorId}&date=${dayOffDate}`,
      );
      const afterBody = (await after.json()) as { slots: unknown[] };
      expect(afterBody.slots).toEqual([]);
    });

    it('lists overrides in a date range', async () => {
      const res = await call(
        'GET',
        `/api/admin/doctors/${doctorId}/date-overrides?from=${dayOffDate}&to=${dayOffDate}`,
        { token: adminToken },
      );
      expect(res.status).toBe(200);
      expect(res.body.map((o: Json) => o.id)).toEqual([overrideId]);
    });

    it('rejects past dates, missing times, and an inverted range', async () => {
      const past = await call('POST', `/api/admin/doctors/${doctorId}/date-overrides`, {
        token: adminToken,
        body: { overrideDate: dateInDays(-3), type: 'day_off' },
      });
      expect(past.status).toBe(400);

      const missingEnd = await call('POST', `/api/admin/doctors/${doctorId}/date-overrides`, {
        token: adminToken,
        body: { overrideDate: dateInDays(20), type: 'custom_hours', startTime: '09:00' },
      });
      expect(missingEnd.status).toBe(400);

      const inverted = await call(
        'GET',
        `/api/admin/doctors/${doctorId}/date-overrides?from=${dayOffDate}&to=${dateInDays(1)}`,
        { token: adminToken },
      );
      expect(inverted.status).toBe(400);
    });

    it('asks before blocking a slot that overlaps a booking, and does not cancel it', async () => {
      const booked = await createBooking(bookingDate, '11:00', 'Blocked Patient');
      expect(booked.status).toBe(201);

      const blocked = await call('POST', `/api/admin/doctors/${doctorId}/date-overrides`, {
        token: adminToken,
        body: { overrideDate: bookingDate, type: 'blocked_slot', startTime: '10:45', endTime: '11:15' },
      });
      expect(blocked.status).toBe(409);
      expect(blocked.body.conflictingBookings).toHaveLength(1);
      expect(blocked.body.conflictingBookings[0]).toMatchObject({ startTime: '11:00' });

      const confirmed = await call('POST', `/api/admin/doctors/${doctorId}/date-overrides`, {
        token: adminToken,
        body: {
          overrideDate: bookingDate,
          type: 'blocked_slot',
          startTime: '10:45',
          endTime: '11:15',
          confirmConflicts: true,
        },
      });
      expect(confirmed.status).toBe(201);

      const rows = await dataSource.query(
        "SELECT status FROM bookings WHERE clinic_id = ? AND doctor_id = ? AND booking_date = ? AND start_time = '11:00:00'",
        [clinicId, doctorId, bookingDate],
      );
      expect(rows[0].status).toBe('confirmed');
    });

    it('unblocking restores availability', async () => {
      const list = await call(
        'GET',
        `/api/admin/doctors/${doctorId}/date-overrides?from=${bookingDate}&to=${bookingDate}`,
        { token: adminToken },
      );
      const blockId = list.body.find((o: Json) => o.type === 'blocked_slot').id;

      const removed = await call('DELETE', `/api/admin/doctors/${doctorId}/date-overrides/${blockId}`, {
        token: adminToken,
      });
      expect(removed.status).toBe(200);
      expect(removed.body.availabilityRecalculated).toBe(true);

      const slots = await fetch(
        `${baseUrl}/api/public/${clinicSlug}/slots?doctorId=${doctorId}&date=${bookingDate}`,
      );
      const body = (await slots.json()) as { slots: { startTime: string }[] };
      expect(body.slots.map((s) => s.startTime)).toContain('10:40');
    });

    it('does not let another clinic remove an override', async () => {
      const res = await call('DELETE', `/api/admin/doctors/${doctorId}/date-overrides/${overrideId}`, {
        token: otherAdminToken,
      });
      expect(res.status).toBe(404);
    });

    it('removes the day off so the date is bookable again', async () => {
      const res = await call('DELETE', `/api/admin/doctors/${doctorId}/date-overrides/${overrideId}`, {
        token: adminToken,
      });
      expect(res.status).toBe(200);

      const slots = await fetch(
        `${baseUrl}/api/public/${clinicSlug}/slots?doctorId=${doctorId}&date=${dayOffDate}`,
      );
      const body = (await slots.json()) as { slots: unknown[] };
      expect(body.slots.length).toBeGreaterThan(0);
    });
  });

  describe('doctor removal and audit', () => {
    it('refuses to remove a doctor with upcoming bookings', async () => {
      const res = await call('DELETE', `/api/admin/doctors/${doctorId}`, { token: adminToken });
      expect(res.status).toBe(409);
      expect(res.body.upcomingBookingsCount).toBeGreaterThanOrEqual(1);
    });

    it('soft-deletes a doctor with no upcoming bookings', async () => {
      const created = await call('POST', '/api/admin/doctors', {
        token: adminToken,
        body: { fullName: 'Dr Temporary', specialty: 'General' },
      });
      const tempId = created.body.id;

      const removed = await call('DELETE', `/api/admin/doctors/${tempId}`, { token: adminToken });
      expect(removed.status).toBe(200);

      const read = await call('GET', `/api/admin/doctors/${tempId}`, { token: adminToken });
      expect(read.status).toBe(404);

      const rows = await dataSource.query('SELECT deleted_at FROM doctors WHERE id = ?', [tempId]);
      expect(rows[0].deleted_at).not.toBeNull();
    });

    it('writes audit rows for schedule and override changes', async () => {
      const rows: { action: string }[] = await dataSource.query(
        'SELECT action FROM audit_logs WHERE clinic_id = ?',
        [clinicId],
      );
      const actions = new Set(rows.map((r) => r.action));
      expect([...actions]).toEqual(
        expect.arrayContaining([
          'department.created',
          'doctor.created',
          'doctor.updated',
          'doctor_schedule.updated',
          'doctor_schedule_override.created',
          'doctor_schedule_override.deleted',
          'doctor.deleted',
        ]),
      );
    });
  });
});
