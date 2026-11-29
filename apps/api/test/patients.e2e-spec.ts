import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { Booking, Clinic, Patient, User } from '../src/database/entities';
import { BookingSource, BookingStatus, ClinicStatus, UserRole } from '../src/database/enums';

/**
 * Patient directory. Runs against the local MySQL database through real HTTP. Patients and bookings
 * are seeded straight into the tables, so each test controls the visit history. Every row uses one
 * unique prefix and is removed in afterAll.
 */

const PASSWORD = 'TestPass123!';
type Json = Record<string, any>;

describe('Patient directory (e2e)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let dataSource: DataSource;

  const prefix = `urja-pat-${randomUUID().slice(0, 8)}`;
  const emailOf = (name: string) => `${prefix}-${name}@test.local`;

  let adminToken: string;
  let otherAdminToken: string;
  let doctorUserToken: string;
  let doctorId: string;
  let otherDoctorId: string;
  let clinicId: string;
  let otherClinicId: string;

  let sitaId: string;
  let ramId: string;
  let otherClinicPatientId: string;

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

  async function makePatient(clinic: string, fullName: string, phone: string): Promise<string> {
    const repo = dataSource.getRepository(Patient);
    const saved = await repo.save(repo.create({ clinicId: clinic, fullName, phone, email: null, notes: null }));
    return saved.id;
  }

  /** Inserts a booking directly. The generated active_slot_key is left to the database. */
  async function makeBooking(opts: {
    clinic: string;
    doctor: string;
    patient: string;
    ref: string;
    date: string;
    start: string;
    end: string;
    status: BookingStatus;
  }) {
    const repo = dataSource.getRepository(Booking);
    await repo.save(
      repo.create({
        clinicId: opts.clinic,
        doctorId: opts.doctor,
        patientId: opts.patient,
        bookingReference: `${prefix}-${opts.ref}`,
        bookingDate: opts.date,
        startTime: opts.start,
        endTime: opts.end,
        status: opts.status,
        source: BookingSource.PUBLIC,
      }),
    );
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
    const base = {
      status: ClinicStatus.ACTIVE,
      timezone: 'UTC',
      workingDays: [0, 1, 2, 3, 4, 5, 6],
      currency: 'GBP',
    };
    const clinic = await clinicRepo.save(clinicRepo.create({ ...base, name: 'Patients Clinic A', slug: `${prefix}-a` }));
    const otherClinic = await clinicRepo.save(
      clinicRepo.create({ ...base, name: 'Patients Clinic B', slug: `${prefix}-b` }),
    );
    clinicId = clinic.id;
    otherClinicId = otherClinic.id;

    await makeUser(emailOf('admin-a'), UserRole.CLINIC_ADMIN, clinicId, 'Admin Patients A');
    await makeUser(emailOf('admin-b'), UserRole.CLINIC_ADMIN, otherClinicId, 'Admin Patients B');
    await makeUser(emailOf('doctor'), UserRole.DOCTOR, clinicId, 'Doctor Without Profile');
    adminToken = await loginAs(emailOf('admin-a'));
    otherAdminToken = await loginAs(emailOf('admin-b'));
    doctorUserToken = await loginAs(emailOf('doctor'));

    const created = await call('POST', '/api/admin/doctors', {
      token: adminToken,
      body: { fullName: 'Dr Patients One', specialty: 'Dermatology', consultationFee: 800, slotDurationMinutes: 30 },
    });
    expect(created.status).toBe(201);
    doctorId = created.body.id;

    // Each clinic needs its own doctor, so the other clinic's booking does not reference clinic A.
    const otherCreated = await call('POST', '/api/admin/doctors', {
      token: otherAdminToken,
      body: { fullName: 'Dr Patients Two', specialty: 'Cardiology', consultationFee: 900, slotDurationMinutes: 30 },
    });
    expect(otherCreated.status).toBe(201);
    otherDoctorId = otherCreated.body.id;

    sitaId = await makePatient(clinicId, 'Sita Rai', '+9779800000001');
    ramId = await makePatient(clinicId, 'Ram Thapa', '+9779800000002');
    await makePatient(clinicId, 'Hari Gurung', '+9779800000003');
    otherClinicPatientId = await makePatient(otherClinicId, 'Sita Other Clinic', '+9779811111111');

    // Sita: two visits, one completed and one cancelled, plus a later confirmed one.
    await makeBooking({ clinic: clinicId, doctor: doctorId, patient: sitaId, ref: 'S1', date: '2026-01-10', start: '09:00:00', end: '09:30:00', status: BookingStatus.COMPLETED });
    await makeBooking({ clinic: clinicId, doctor: doctorId, patient: sitaId, ref: 'S2', date: '2026-02-10', start: '10:00:00', end: '10:30:00', status: BookingStatus.CANCELLED });
    await makeBooking({ clinic: clinicId, doctor: doctorId, patient: sitaId, ref: 'S3', date: '2026-03-05', start: '11:00:00', end: '11:30:00', status: BookingStatus.CONFIRMED });
    // Ram: only a cancelled booking, so visits must be 0 and lastVisitDate null.
    await makeBooking({ clinic: clinicId, doctor: doctorId, patient: ramId, ref: 'R1', date: '2026-02-20', start: '14:00:00', end: '14:30:00', status: BookingStatus.CANCELLED });
    // A booking for the other clinic's patient, which must not leak in.
    await makeBooking({ clinic: otherClinicId, doctor: otherDoctorId, patient: otherClinicPatientId, ref: 'O1', date: '2026-03-01', start: '09:00:00', end: '09:30:00', status: BookingStatus.COMPLETED });
  }, 60_000);

  describe('GET /api/admin/patients', () => {
    it('lists only this clinic patients with visit counts that skip cancelled bookings', async () => {
      const res = await call('GET', '/api/admin/patients', { token: adminToken });
      expect(res.status).toBe(200);
      expect(res.body.total).toBe(3);
      const names = res.body.items.map((i: Json) => i.fullName);
      expect(names).toEqual(['Hari Gurung', 'Ram Thapa', 'Sita Rai']);
      expect(names).not.toContain('Sita Other Clinic');

      const sita = res.body.items.find((i: Json) => i.id === sitaId);
      expect(sita.visits).toBe(2);
      expect(sita.lastVisitDate).toBe('2026-03-05');

      const ram = res.body.items.find((i: Json) => i.id === ramId);
      expect(ram.visits).toBe(0);
      expect(ram.lastVisitDate).toBeNull();
    });

    it('searches by name, case-insensitively, and by phone digits', async () => {
      const byName = await call('GET', '/api/admin/patients?search=sita', { token: adminToken });
      expect(byName.body.items.map((i: Json) => i.fullName)).toEqual(['Sita Rai']);

      const byPhone = await call('GET', '/api/admin/patients?search=0000002', { token: adminToken });
      expect(byPhone.body.items.map((i: Json) => i.fullName)).toEqual(['Ram Thapa']);
    });

    it('treats LIKE wildcards in the search as plain text', async () => {
      const percent = await call('GET', '/api/admin/patients?search=%25', { token: adminToken });
      expect(percent.status).toBe(200);
      expect(percent.body.total).toBe(0);

      const underscore = await call('GET', '/api/admin/patients?search=_', { token: adminToken });
      expect(underscore.body.total).toBe(0);
    });

    it('pages results and keeps the total for every match', async () => {
      const page1 = await call('GET', '/api/admin/patients?pageSize=2&page=1', { token: adminToken });
      const page2 = await call('GET', '/api/admin/patients?pageSize=2&page=2', { token: adminToken });
      expect(page1.body.total).toBe(3);
      expect(page1.body.items).toHaveLength(2);
      expect(page2.body.items).toHaveLength(1);
      expect(page2.body.items[0].fullName).toBe('Sita Rai');
    });

    it('rejects a page size over 100 with 400', async () => {
      const res = await call('GET', '/api/admin/patients?pageSize=101', { token: adminToken });
      expect(res.status).toBe(400);
    });

    it('returns 403 for a doctor login and 401 without a token', async () => {
      const doctor = await call('GET', '/api/admin/patients', { token: doctorUserToken });
      expect(doctor.status).toBe(403);
      const anon = await call('GET', '/api/admin/patients');
      expect(anon.status).toBe(401);
    });
  });

  describe('GET /api/admin/patients/:id', () => {
    it('returns the patient and every booking, newest first, including cancelled ones', async () => {
      const res = await call('GET', `/api/admin/patients/${sitaId}`, { token: adminToken });
      expect(res.status).toBe(200);
      expect(res.body.patient.fullName).toBe('Sita Rai');
      expect(res.body.bookingTotal).toBe(3);

      const statuses = res.body.bookings.map((b: Json) => b.status);
      expect(statuses).toEqual(['confirmed', 'cancelled', 'completed']);
      expect(res.body.bookings[0].date).toBe('2026-03-05');
      expect(res.body.bookings[0].doctor).toMatchObject({ id: doctorId, fullName: 'Dr Patients One' });
    });

    it('returns 404 for a patient in another clinic', async () => {
      const res = await call('GET', `/api/admin/patients/${otherClinicPatientId}`, { token: adminToken });
      expect(res.status).toBe(404);

      const fromOther = await call('GET', `/api/admin/patients/${sitaId}`, { token: otherAdminToken });
      expect(fromOther.status).toBe(404);
    });

    it('returns 400 for an id that is not a UUID', async () => {
      const res = await call('GET', '/api/admin/patients/not-a-uuid', { token: adminToken });
      expect(res.status).toBe(400);
    });
  });

  afterAll(async () => {
    if (dataSource) {
      // Matches every run of this suite, so rows left by an earlier failed run are removed too.
      const like = 'urja-pat-%';
      const clinicRows: { id: string }[] = await dataSource.query('SELECT id FROM clinics WHERE slug LIKE ?', [like]);
      const userRows: { id: string }[] = await dataSource.query('SELECT id FROM users WHERE email LIKE ?', [like]);
      const clinicIds = clinicRows.map((r) => r.id);
      const userIds = userRows.map((r) => r.id);

      // Child tables first, across all clinics, so no doctor is deleted while a booking still points at it.
      const tables = [
        'audit_logs',
        'doctor_attendances',
        'invoices',
        'bookings',
        'patients',
        'doctor_schedule_overrides',
        'doctor_schedules',
        'doctors',
      ];
      for (const table of tables) {
        for (const id of clinicIds) {
          await dataSource.query(`DELETE FROM ${table} WHERE clinic_id = ?`, [id]);
        }
      }
      for (const id of userIds) {
        await dataSource.query('DELETE FROM audit_logs WHERE actor_user_id = ?', [id]);
        await dataSource.query('DELETE FROM refresh_tokens WHERE user_id = ?', [id]);
      }
      await dataSource.query('DELETE FROM users WHERE email LIKE ?', ['urja-pat-%@test.local']);
      await dataSource.query('DELETE FROM clinics WHERE slug LIKE ?', [like]);
    }
    if (app) await app.close();
  });
});
