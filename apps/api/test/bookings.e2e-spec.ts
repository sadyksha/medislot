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
 * Urja's Appointments slice: staff booking list, progress, cancel, and reschedule. Runs against the
 * local MySQL database. Every row it creates uses one unique prefix and is removed in afterAll.
 * Each test group uses its own date, so groups cannot change each other's counts.
 */

const PASSWORD = 'TestPass123!';
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
type Json = Record<string, any>;

function dateInDays(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

describe('Bookings management: list, progress, cancel, reschedule (e2e)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let dataSource: DataSource;

  const prefix = `urja-bk-${randomUUID().slice(0, 8)}`;
  const emailOf = (name: string) => `${prefix}-${name}@test.local`;
  const clinicSlug = `${prefix}-a`;

  let clinicId: string;
  let adminToken: string;
  let otherAdminToken: string;
  let doctorToken: string;
  let doctorId: string;

  const LIST_DATE = dateInDays(20);
  const PROGRESS_DATE = dateInDays(21);
  const CANCEL_DATE = dateInDays(22);
  const MOVE_DATE = dateInDays(23);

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

  /** Books through the public API, the same path patients use. Returns the new booking's id. */
  async function bookAt(date: string, startTime: string, name: string, phone: string, withDoctorId = doctorId) {
    const res = await fetch(`${baseUrl}/api/public/${clinicSlug}/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        doctorId: withDoctorId,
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

  /** Start times the public site would offer for this day. Used to confirm slots are released or taken. */
  async function publicSlotTimes(date: string): Promise<string[]> {
    const res = await fetch(`${baseUrl}/api/public/${clinicSlug}/slots?doctorId=${doctorId}&date=${date}`);
    const body = (await res.json()) as { slots: { startTime: string }[] };
    return body.slots.map((s) => s.startTime);
  }

  async function bookingRow(id: string) {
    const rows: { status: string; cancellation_reason: string | null; rescheduled_from_id: string | null }[] =
      await dataSource.query(
        'SELECT status, cancellation_reason, rescheduled_from_id FROM bookings WHERE id = ?',
        [id],
      );
    return rows[0];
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
        name: 'Urja Bookings Clinic A',
        slug: clinicSlug,
        status: ClinicStatus.ACTIVE,
        timezone: 'UTC',
        workingDays: ALL_DAYS,
        currency: 'GBP',
      }),
    );
    const otherClinic = await clinicRepo.save(
      clinicRepo.create({
        name: 'Urja Bookings Clinic B',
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
    adminToken = await loginAs(emailOf('admin-a'));
    otherAdminToken = await loginAs(emailOf('admin-b'));
    doctorToken = await loginAs(emailOf('doctor-a'));

    const doctor = await call('POST', '/api/admin/doctors', {
      token: adminToken,
      body: { fullName: 'Dr Urja Bookings', specialty: 'General', consultationFee: 900, slotDurationMinutes: 30 },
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

  describe('list', () => {
    let chandraReference: string;

    beforeAll(async () => {
      await bookAt(LIST_DATE, '09:00', 'Asha Bookings', '+9779800000001');
      await bookAt(LIST_DATE, '09:30', 'Bikash Bookings', '+9779800000002');
      chandraReference = (await bookAt(LIST_DATE, '10:00', 'Chandra Bookings', '+9779800000003')).reference;
    });

    it('lists one day in time order, with doctor and patient details', async () => {
      const res = await call('GET', `/api/admin/bookings?date=${LIST_DATE}`, { token: adminToken });
      expect(res.status).toBe(200);
      expect(res.body.total).toBe(3);
      expect(res.body.items.map((b: Json) => b.startTime)).toEqual(['09:00', '09:30', '10:00']);
      expect(res.body.items[0]).toMatchObject({
        status: 'confirmed',
        source: 'public',
        doctor: { fullName: 'Dr Urja Bookings' },
        patient: { fullName: 'Asha Bookings', phone: '+9779800000001' },
      });
    });

    it('defaults to today (clinic-local) when no date is given', async () => {
      // The clinic timezone is UTC in this test, so today is the UTC date.
      const today = new Date().toISOString().slice(0, 10);
      const res = await call('GET', '/api/admin/bookings', { token: adminToken });
      expect(res.status).toBe(200);
      expect(res.body.items.every((b: Json) => b.bookingDate === today)).toBe(true);
      expect(res.body.total).toBe(0); // No bookings were made for today in this file.
    });

    it('pages through results', async () => {
      const page2 = await call('GET', `/api/admin/bookings?date=${LIST_DATE}&pageSize=2&page=2`, { token: adminToken });
      expect(page2.body.total).toBe(3);
      expect(page2.body.items).toHaveLength(1);
      expect(page2.body.items[0].startTime).toBe('10:00');
    });

    it('filters by a date range, and needs both ends', async () => {
      const ok = await call('GET', `/api/admin/bookings?from=${LIST_DATE}&to=${dateInDays(25)}`, { token: adminToken });
      expect(ok.status).toBe(200);
      expect(ok.body.total).toBeGreaterThanOrEqual(3);

      const onlyFrom = await call('GET', `/api/admin/bookings?from=${LIST_DATE}`, { token: adminToken });
      expect(onlyFrom.status).toBe(400);

      const mixed = await call('GET', `/api/admin/bookings?date=${LIST_DATE}&from=${LIST_DATE}&to=${LIST_DATE}`, {
        token: adminToken,
      });
      expect(mixed.status).toBe(400);
    });

    it('refuses a range longer than 93 days, and one that ends before it starts', async () => {
      const tooLong = await call('GET', `/api/admin/bookings?from=2026-01-01&to=2026-04-04`, { token: adminToken });
      expect(tooLong.status).toBe(400);

      const backwards = await call('GET', `/api/admin/bookings?from=${LIST_DATE}&to=2026-01-01`, {
        token: adminToken,
      });
      expect(backwards.status).toBe(400);
    });

    it('searches by patient name, phone, or booking reference', async () => {
      const byName = await call('GET', `/api/admin/bookings?date=${LIST_DATE}&q=Bikash`, { token: adminToken });
      expect(byName.body.total).toBe(1);
      expect(byName.body.items[0].patient.fullName).toBe('Bikash Bookings');

      const byPhone = await call('GET', `/api/admin/bookings?date=${LIST_DATE}&q=0000003`, { token: adminToken });
      expect(byPhone.body.total).toBe(1);
      expect(byPhone.body.items[0].patient.fullName).toBe('Chandra Bookings');

      const byRef = await call('GET', `/api/admin/bookings?date=${LIST_DATE}&q=${chandraReference}`, {
        token: adminToken,
      });
      expect(byRef.body.total).toBe(1);
      expect(byRef.body.items[0].reference).toBe(chandraReference);
    });

    it('treats wildcard characters in a search as plain text', async () => {
      const res = await call('GET', `/api/admin/bookings?date=${LIST_DATE}&q=${encodeURIComponent('%')}`, {
        token: adminToken,
      });
      expect(res.status).toBe(200);
      expect(res.body.total).toBe(0);
    });

    it('is refused to a doctor user (403)', async () => {
      const res = await call('GET', `/api/admin/bookings?date=${LIST_DATE}`, { token: doctorToken });
      expect(res.status).toBe(403);
    });
  });

  describe('progress', () => {
    let bookingId: string;

    beforeAll(async () => {
      bookingId = (await bookAt(PROGRESS_DATE, '09:00', 'Progress Patient', '+9779800000010')).id;
    });

    it('walks confirmed, arrived, in session, completed', async () => {
      for (const status of ['arrived', 'in_session', 'completed']) {
        const res = await call('PATCH', `/api/admin/bookings/${bookingId}/status`, {
          token: adminToken,
          body: { status },
        });
        expect(res.status).toBe(200);
        expect(res.body.status).toBe(status);
      }
    });

    it('refuses to move a completed booking back, with 409', async () => {
      const res = await call('PATCH', `/api/admin/bookings/${bookingId}/status`, {
        token: adminToken,
        body: { status: 'arrived' },
      });
      expect(res.status).toBe(409);
    });

    it('refuses to skip a step, with 409', async () => {
      const other = await bookAt(PROGRESS_DATE, '09:30', 'Skip Patient', '+9779800000011');
      const res = await call('PATCH', `/api/admin/bookings/${other.id}/status`, {
        token: adminToken,
        body: { status: 'completed' },
      });
      expect(res.status).toBe(409);
    });

    it('does not accept cancelled through this route (400). Cancel has its own route.', async () => {
      const other = await bookAt(PROGRESS_DATE, '10:00', 'Route Patient', '+9779800000012');
      const res = await call('PATCH', `/api/admin/bookings/${other.id}/status`, {
        token: adminToken,
        body: { status: 'cancelled' },
      });
      expect(res.status).toBe(400);
    });

    it('marks no-show from confirmed', async () => {
      const other = await bookAt(PROGRESS_DATE, '10:30', 'Missed Patient', '+9779800000013');
      const res = await call('PATCH', `/api/admin/bookings/${other.id}/status`, {
        token: adminToken,
        body: { status: 'no_show' },
      });
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('no_show');
    });

    it('writes an audit row for each status change', async () => {
      const rows: { n: number }[] = await dataSource.query(
        "SELECT COUNT(*) AS n FROM audit_logs WHERE action = 'booking.status_changed' AND entity_id = ?",
        [bookingId],
      );
      expect(Number(rows[0].n)).toBe(3);
    });

    it("cannot be changed by another clinic (404)", async () => {
      const res = await call('PATCH', `/api/admin/bookings/${bookingId}/status`, {
        token: otherAdminToken,
        body: { status: 'arrived' },
      });
      expect(res.status).toBe(404);
    });
  });

  describe('cancel', () => {
    it('cancels a confirmed booking and releases its slot to patients', async () => {
      const booked = await bookAt(CANCEL_DATE, '11:00', 'Cancel Me', '+9779800000020');
      expect(await publicSlotTimes(CANCEL_DATE)).not.toContain('11:00');

      const res = await call('POST', `/api/admin/bookings/${booked.id}/cancel`, {
        token: adminToken,
        body: { reason: 'Patient asked by phone' },
      });
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('cancelled');
      expect(res.body.cancellationReason).toBe('Patient asked by phone');
      expect(res.body.cancelledAt).not.toBeNull();

      expect(await publicSlotTimes(CANCEL_DATE)).toContain('11:00');
    });

    it('refuses a second cancel, with 409', async () => {
      const booked = await bookAt(CANCEL_DATE, '11:30', 'Twice Patient', '+9779800000021');
      await call('POST', `/api/admin/bookings/${booked.id}/cancel`, { token: adminToken, body: {} });
      const again = await call('POST', `/api/admin/bookings/${booked.id}/cancel`, { token: adminToken, body: {} });
      expect(again.status).toBe(409);
    });

    it('refuses to cancel a booking the patient has already arrived for, with 409', async () => {
      const booked = await bookAt(CANCEL_DATE, '12:00', 'Arrived Patient', '+9779800000022');
      await call('PATCH', `/api/admin/bookings/${booked.id}/status`, { token: adminToken, body: { status: 'arrived' } });
      const res = await call('POST', `/api/admin/bookings/${booked.id}/cancel`, { token: adminToken, body: {} });
      expect(res.status).toBe(409);
      expect((await bookingRow(booked.id)).status).toBe('arrived');
    });

    it('cannot be done by another clinic (404)', async () => {
      const booked = await bookAt(CANCEL_DATE, '12:30', 'Foreign Patient', '+9779800000023');
      const res = await call('POST', `/api/admin/bookings/${booked.id}/cancel`, {
        token: otherAdminToken,
        body: {},
      });
      expect(res.status).toBe(404);
    });
  });

  describe('reschedule', () => {
    it('moves a booking to another open slot: new booking, old one cancelled, slots swapped', async () => {
      const original = await bookAt(MOVE_DATE, '12:00', 'Move Me', '+9779800000030');

      const res = await call('POST', `/api/admin/bookings/${original.id}/reschedule`, {
        token: adminToken,
        body: { date: MOVE_DATE, startTime: '12:30' },
      });
      expect(res.status).toBe(200);
      expect(res.body.startTime).toBe('12:30');
      expect(res.body.reference).not.toBe(original.reference);
      expect(res.body.rescheduledFromId).toBe(original.id);
      expect(res.body.patient.fullName).toBe('Move Me');

      expect((await bookingRow(original.id)).status).toBe('cancelled');
      expect((await bookingRow(res.body.id)).status).toBe('confirmed');

      const slots = await publicSlotTimes(MOVE_DATE);
      expect(slots).toContain('12:00');
      expect(slots).not.toContain('12:30');
    });

    it('writes a booking.rescheduled audit row on the new booking', async () => {
      const original = await bookAt(MOVE_DATE, '09:00', 'Audited Move', '+9779800000031');
      const res = await call('POST', `/api/admin/bookings/${original.id}/reschedule`, {
        token: adminToken,
        body: { date: MOVE_DATE, startTime: '09:30' },
      });
      const rows: { n: number }[] = await dataSource.query(
        "SELECT COUNT(*) AS n FROM audit_logs WHERE action = 'booking.rescheduled' AND entity_id = ?",
        [res.body.id],
      );
      expect(Number(rows[0].n)).toBe(1);
    });

    it('refuses to move to the same date and time, with 400', async () => {
      const booked = await bookAt(MOVE_DATE, '10:00', 'Same Slot', '+9779800000032');
      const res = await call('POST', `/api/admin/bookings/${booked.id}/reschedule`, {
        token: adminToken,
        body: { date: MOVE_DATE, startTime: '10:00' },
      });
      expect(res.status).toBe(400);
    });

    it('refuses a past date, with 400', async () => {
      const booked = await bookAt(MOVE_DATE, '10:30', 'Past Target', '+9779800000033');
      const res = await call('POST', `/api/admin/bookings/${booked.id}/reschedule`, {
        token: adminToken,
        body: { date: dateInDays(-1), startTime: '10:00' },
      });
      expect(res.status).toBe(400);
    });

    it('keeps the original booking when the new slot is taken (rollback)', async () => {
      await bookAt(MOVE_DATE, '09:00', 'Holds Slot', '+9779800000040');
      const mover = await bookAt(MOVE_DATE, '11:00', 'Stays Put', '+9779800000041');

      const res = await call('POST', `/api/admin/bookings/${mover.id}/reschedule`, {
        token: adminToken,
        body: { date: MOVE_DATE, startTime: '09:00' },
      });
      expect(res.status).toBe(409);

      // The old booking must still be confirmed, and its slot still taken.
      expect((await bookingRow(mover.id)).status).toBe('confirmed');
      expect(await publicSlotTimes(MOVE_DATE)).not.toContain('11:00');
    });

    it('refuses to move an arrived booking, with 409', async () => {
      const booked = await bookAt(MOVE_DATE, '11:30', 'Arrived Mover', '+9779800000042');
      await call('PATCH', `/api/admin/bookings/${booked.id}/status`, { token: adminToken, body: { status: 'arrived' } });
      const res = await call('POST', `/api/admin/bookings/${booked.id}/reschedule`, {
        token: adminToken,
        body: { date: MOVE_DATE, startTime: '12:00' },
      });
      expect(res.status).toBe(409);
    });

    it('cannot be done by another clinic (404)', async () => {
      const booked = await bookAt(MOVE_DATE, '12:00', 'Foreign Mover', '+9779800000043');
      const res = await call('POST', `/api/admin/bookings/${booked.id}/reschedule`, {
        token: otherAdminToken,
        body: { date: MOVE_DATE, startTime: '12:30' },
      });
      expect(res.status).toBe(404);
    });
  });

  describe('doctor portal', () => {
    const PORTAL_DATE = dateInDays(24);
    let secondDoctorId: string;
    let secondDoctorToken: string;
    let unlinkedToken: string;
    let mineFirst: { id: string; reference: string };
    let mineSecond: { id: string; reference: string };
    let theirs: { id: string; reference: string };

    beforeAll(async () => {
      // Doctor A's login is linked to the profile used above. Doctor B gets a second profile.
      await dataSource.query('UPDATE doctors SET user_id = (SELECT id FROM users WHERE email = ?) WHERE id = ?', [
        emailOf('doctor-a'),
        doctorId,
      ]);
      await makeUser(emailOf('doctor-b'), UserRole.DOCTOR, clinicId, 'Doctor B');
      await makeUser(emailOf('doctor-unlinked'), UserRole.DOCTOR, clinicId, 'Doctor Unlinked');
      secondDoctorToken = await loginAs(emailOf('doctor-b'));
      unlinkedToken = await loginAs(emailOf('doctor-unlinked'));

      const second = await call('POST', '/api/admin/doctors', {
        token: adminToken,
        body: { fullName: 'Dr Portal Second', specialty: 'General', consultationFee: 900, slotDurationMinutes: 30 },
      });
      expect(second.status).toBe(201);
      secondDoctorId = second.body.id;
      const schedule = await call('PUT', `/api/admin/doctors/${secondDoctorId}/weekly-schedule`, {
        token: adminToken,
        body: {
          intervals: ALL_DAYS.map((dayOfWeek) => ({ dayOfWeek, startTime: '09:00', endTime: '13:00' })),
        },
      });
      expect(schedule.status).toBe(200);
      await dataSource.query('UPDATE doctors SET user_id = (SELECT id FROM users WHERE email = ?) WHERE id = ?', [
        emailOf('doctor-b'),
        secondDoctorId,
      ]);

      mineFirst = await bookAt(PORTAL_DATE, '09:00', 'Portal Mine One', '+9779800000070');
      mineSecond = await bookAt(PORTAL_DATE, '09:30', 'Portal Mine Two', '+9779800000071');
      theirs = await bookAt(PORTAL_DATE, '10:00', 'Portal Theirs', '+9779800000072', secondDoctorId);
    });

    it('shows a doctor only their own bookings for the day', async () => {
      const res = await call('GET', `/api/doctor/bookings?date=${PORTAL_DATE}`, { token: doctorToken });
      expect(res.status).toBe(200);
      expect(res.body.total).toBe(2);
      const refs = res.body.items.map((i: Json) => i.reference).sort();
      expect(refs).toEqual([mineFirst.reference, mineSecond.reference].sort());
      expect(res.body.items.every((i: Json) => i.doctor.id === doctorId)).toBe(true);
    });

    it("does not reveal another doctor's booking by id (404), and the other doctor sees it", async () => {
      const hidden = await call('GET', `/api/doctor/bookings/${theirs.id}`, { token: doctorToken });
      expect(hidden.status).toBe(404);
      const shown = await call('GET', `/api/doctor/bookings/${theirs.id}`, { token: secondDoctorToken });
      expect(shown.status).toBe(200);
      expect(shown.body.reference).toBe(theirs.reference);
    });

    it('progresses my own visit, and the audit row names the doctor role as actor', async () => {
      for (const status of ['arrived', 'in_session']) {
        const res = await call('PATCH', `/api/doctor/bookings/${mineFirst.id}/status`, {
          token: doctorToken,
          body: { status },
        });
        expect(res.status).toBe(200);
        expect(res.body.status).toBe(status);
      }
      const rows: { actor_role: string }[] = await dataSource.query(
        "SELECT actor_role FROM audit_logs WHERE action = 'booking.status_changed' AND entity_id = ?",
        [mineFirst.id],
      );
      expect(rows.length).toBe(2);
      expect(rows.every((r) => r.actor_role === 'doctor')).toBe(true);
    });

    it("cannot progress another doctor's booking (404), and it stays confirmed", async () => {
      const res = await call('PATCH', `/api/doctor/bookings/${theirs.id}/status`, {
        token: doctorToken,
        body: { status: 'arrived' },
      });
      expect(res.status).toBe(404);
      expect((await bookingRow(theirs.id)).status).toBe('confirmed');
    });

    it('cannot cancel or reschedule, because those routes are staff-only (403)', async () => {
      const cancel = await call('POST', `/api/admin/bookings/${mineSecond.id}/cancel`, {
        token: doctorToken,
        body: { reason: 'nope' },
      });
      expect(cancel.status).toBe(403);
      const move = await call('POST', `/api/admin/bookings/${mineSecond.id}/reschedule`, {
        token: doctorToken,
        body: { date: PORTAL_DATE, startTime: '12:00' },
      });
      expect(move.status).toBe(403);
    });

    it('refuses a doctor login that is not linked to a profile (403)', async () => {
      const res = await call('GET', `/api/doctor/bookings?date=${PORTAL_DATE}`, { token: unlinkedToken });
      expect(res.status).toBe(403);
    });

    it('refuses the portal to staff (403)', async () => {
      const res = await call('GET', `/api/doctor/bookings?date=${PORTAL_DATE}`, { token: adminToken });
      expect(res.status).toBe(403);
    });
  });
});
