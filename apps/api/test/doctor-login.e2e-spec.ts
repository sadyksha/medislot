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
 * Admin-created doctor portal logins: create, reset, enable and disable. Runs against the local
 * MySQL database. Every row uses one unique prefix and is removed in afterAll.
 */

const ADMIN_PASSWORD = 'AdminPass123!';
const INITIAL = 'Initial-Pass-2026';
const RESET = 'Reset-Pass-2026';
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
type Json = Record<string, any>;

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

describe('Doctor portal logins: admin create, reset, and disable (e2e)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let dataSource: DataSource;

  const prefix = `urja-login-${randomUUID().slice(0, 8)}`;
  const emailOf = (name: string) => `${prefix}-${name}@test.local`;

  let clinicId: string;
  let adminToken: string;
  let otherAdminToken: string;
  let doctorId: string;
  let secondDoctorId: string;
  let otherClinicDoctorId: string;
  const doctorEmail = `${prefix}-dr.asha@test.local`;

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

  async function signIn(email: string, password: string) {
    return call('POST', '/api/auth/login', { body: { email, password } });
  }

  async function makeAdmin(email: string, clinic: string, fullName: string) {
    const repo = dataSource.getRepository(User);
    await repo.save(
      repo.create({
        email,
        fullName,
        role: UserRole.CLINIC_ADMIN,
        clinicId: clinic,
        passwordHash: await bcrypt.hash(ADMIN_PASSWORD, 4),
        isActive: true,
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
    const clinic = await clinicRepo.save(
      clinicRepo.create({
        name: 'Login Clinic A',
        slug: `${prefix}-a`,
        status: ClinicStatus.ACTIVE,
        timezone: 'UTC',
        workingDays: ALL_DAYS,
        currency: 'GBP',
      }),
    );
    const otherClinic = await clinicRepo.save(
      clinicRepo.create({
        name: 'Login Clinic B',
        slug: `${prefix}-b`,
        status: ClinicStatus.ACTIVE,
        timezone: 'UTC',
        workingDays: ALL_DAYS,
        currency: 'GBP',
      }),
    );
    clinicId = clinic.id;

    await makeAdmin(emailOf('admin-a'), clinicId, 'Admin A');
    await makeAdmin(emailOf('admin-b'), otherClinic.id, 'Admin B');
    const a = await signIn(emailOf('admin-a'), ADMIN_PASSWORD);
    const b = await signIn(emailOf('admin-b'), ADMIN_PASSWORD);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    adminToken = a.body.accessToken as string;
    otherAdminToken = b.body.accessToken as string;

    const createDoctor = async (token: string, fullName: string) => {
      const res = await call('POST', '/api/admin/doctors', {
        token,
        body: { fullName, specialty: 'General', consultationFee: 900, slotDurationMinutes: 30 },
      });
      expect(res.status).toBe(201);
      return res.body.id as string;
    };
    doctorId = await createDoctor(adminToken, 'Dr Asha Login');
    secondDoctorId = await createDoctor(adminToken, 'Dr Second Login');
    otherClinicDoctorId = await createDoctor(otherAdminToken, 'Dr Other Clinic');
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

  describe('create', () => {
    it('reports no login before one is created', async () => {
      const res = await call('GET', `/api/admin/doctors/${doctorId}/login`, { token: adminToken });
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ hasLogin: false, email: null, isActive: false, lastLoginAt: null });
    });

    it('refuses a password shorter than 10 characters', async () => {
      const res = await call('POST', `/api/admin/doctors/${doctorId}/login`, {
        token: adminToken,
        body: { email: doctorEmail, password: 'short' },
      });
      expect(res.status).toBe(400);
    });

    it('creates the login, links it to the doctor, and never returns the password', async () => {
      const res = await call('POST', `/api/admin/doctors/${doctorId}/login`, {
        token: adminToken,
        body: { email: `  ${doctorEmail.toUpperCase()}  `, password: INITIAL },
      });
      expect(res.status).toBe(201);
      expect(res.body).toEqual({ hasLogin: true, email: doctorEmail, isActive: true, lastLoginAt: null });
      expect(JSON.stringify(res.body)).not.toContain(INITIAL);
    });

    it('the new doctor can sign in and reaches the Doctor Portal for their own clinic', async () => {
      const login = await signIn(doctorEmail, INITIAL);
      expect(login.status).toBe(200);

      const portal = await call('GET', `/api/doctor/bookings?date=${todayIso()}`, { token: login.body.accessToken });
      expect(portal.status).toBe(200);
      expect(portal.body.items).toEqual([]);
    });

    it('refuses a second login for the same doctor', async () => {
      const res = await call('POST', `/api/admin/doctors/${doctorId}/login`, {
        token: adminToken,
        body: { email: `${prefix}-other@test.local`, password: INITIAL },
      });
      expect(res.status).toBe(409);
      expect(res.body.message).toBe('This doctor already has a login');
    });

    it('refuses an email that another user already uses', async () => {
      const res = await call('POST', `/api/admin/doctors/${secondDoctorId}/login`, {
        token: adminToken,
        body: { email: emailOf('admin-a'), password: INITIAL },
      });
      expect(res.status).toBe(409);
      expect(res.body.message).toBe('That email is already in use');

      const status = await call('GET', `/api/admin/doctors/${secondDoctorId}/login`, { token: adminToken });
      expect(status.body.hasLogin).toBe(false);
    });
  });

  describe('access rules', () => {
    it('hides another clinic’s doctor (404 on every route)', async () => {
      const get = await call('GET', `/api/admin/doctors/${doctorId}/login`, { token: otherAdminToken });
      expect(get.status).toBe(404);
      const create = await call('POST', `/api/admin/doctors/${otherClinicDoctorId}/login`, {
        token: adminToken,
        body: { email: `${prefix}-x@test.local`, password: INITIAL },
      });
      expect(create.status).toBe(404);
    });

    it('a doctor cannot use the admin routes', async () => {
      const login = await signIn(doctorEmail, INITIAL);
      const res = await call('GET', `/api/admin/doctors/${doctorId}/login`, { token: login.body.accessToken });
      expect(res.status).toBe(403);
    });

    it('reset and status on a doctor with no login return 404', async () => {
      const reset = await call('PATCH', `/api/admin/doctors/${secondDoctorId}/login/password`, {
        token: adminToken,
        body: { password: RESET },
      });
      expect(reset.status).toBe(404);
      const status = await call('PATCH', `/api/admin/doctors/${secondDoctorId}/login/status`, {
        token: adminToken,
        body: { isActive: false },
      });
      expect(status.status).toBe(404);
    });
  });

  describe('reset password', () => {
    it('the old password stops working and existing sessions are signed out', async () => {
      const before = await signIn(doctorEmail, INITIAL);
      expect(before.status).toBe(200);
      const oldRefresh = before.body.refreshToken as string;

      const reset = await call('PATCH', `/api/admin/doctors/${doctorId}/login/password`, {
        token: adminToken,
        body: { password: RESET },
      });
      expect(reset.status).toBe(200);
      expect(reset.body.hasLogin).toBe(true);

      expect((await signIn(doctorEmail, INITIAL)).status).toBe(401);
      expect((await signIn(doctorEmail, RESET)).status).toBe(200);

      const refresh = await call('POST', '/api/auth/refresh', { body: { refreshToken: oldRefresh } });
      expect(refresh.status).toBe(401);
    });

    it('audits the reset without the password', async () => {
      const rows: { metadata: string }[] = await dataSource.query(
        'SELECT metadata FROM audit_logs WHERE action = ? AND entity_id = ?',
        ['doctor.login_password_reset', doctorId],
      );
      expect(rows.length).toBe(1);
      expect(rows[0].metadata).not.toContain(RESET);
    });
  });

  describe('disable and enable', () => {
    it('disabling stops sign-in and revokes refresh tokens; enabling restores sign-in', async () => {
      const login = await signIn(doctorEmail, RESET);
      expect(login.status).toBe(200);
      const refreshToken = login.body.refreshToken as string;

      const off = await call('PATCH', `/api/admin/doctors/${doctorId}/login/status`, {
        token: adminToken,
        body: { isActive: false },
      });
      expect(off.status).toBe(200);
      expect(off.body.isActive).toBe(false);

      expect((await signIn(doctorEmail, RESET)).status).toBe(401);
      const refresh = await call('POST', '/api/auth/refresh', { body: { refreshToken } });
      expect(refresh.status).toBe(401);

      const on = await call('PATCH', `/api/admin/doctors/${doctorId}/login/status`, {
        token: adminToken,
        body: { isActive: true },
      });
      expect(on.status).toBe(200);
      expect(on.body.isActive).toBe(true);
      expect((await signIn(doctorEmail, RESET)).status).toBe(200);
    });

    it('audits each change, and setting the same state again writes nothing new', async () => {
      const counts: { action: string; n: number }[] = await dataSource.query(
        'SELECT action, COUNT(*) AS n FROM audit_logs WHERE entity_id = ? GROUP BY action',
        [doctorId],
      );
      const byAction = Object.fromEntries(counts.map((c) => [c.action, Number(c.n)]));
      expect(byAction['doctor.login_created']).toBe(1);
      expect(byAction['doctor.login_disabled']).toBe(1);
      expect(byAction['doctor.login_enabled']).toBe(1);

      const again = await call('PATCH', `/api/admin/doctors/${doctorId}/login/status`, {
        token: adminToken,
        body: { isActive: true },
      });
      expect(again.status).toBe(200);
      const rows: { n: number }[] = await dataSource.query(
        'SELECT COUNT(*) AS n FROM audit_logs WHERE entity_id = ? AND action = ?',
        [doctorId, 'doctor.login_enabled'],
      );
      expect(Number(rows[0].n)).toBe(1);
    });

    it('rejects a non-boolean status', async () => {
      const res = await call('PATCH', `/api/admin/doctors/${doctorId}/login/status`, {
        token: adminToken,
        body: { isActive: 'no' },
      });
      expect(res.status).toBe(400);
    });
  });

  describe('Doctor self-service settings (profile & password)', () => {
    it('lets a doctor view and update their own public profile and change their password', async () => {
      const docEmail = emailOf('self-service-doc');
      const oldPass = 'DocPass123!';
      const newPass = 'NewDocPass456!';

      const createdDocRes = await call('POST', '/api/admin/doctors', {
        token: adminToken,
        body: { fullName: 'Dr Self Service', specialty: 'General', consultationFee: 500 },
      });
      expect(createdDocRes.status).toBe(201);
      const createdDoc: string = createdDocRes.body.id;
      const createdLogin = await call('POST', `/api/admin/doctors/${createdDoc}/login`, {
        token: adminToken,
        body: { email: docEmail, password: oldPass },
      });
      expect(createdLogin.status).toBe(201);

      const signIn = await call('POST', '/api/auth/login', {
        body: { email: docEmail, password: oldPass },
      });
      expect(signIn.status).toBe(200);
      const docToken: string = signIn.body.accessToken;

      const profile = await call('GET', '/api/doctor/profile', { token: docToken });
      expect(profile.status).toBe(200);
      expect(profile.body.fullName).toBe('Dr Self Service');
      expect(profile.body.clinic.slug).toBeDefined();

      const updated = await call('PATCH', '/api/doctor/profile', {
        token: docToken,
        body: {
          education: 'MBBS, MD',
          experienceYears: 9,
          bio: 'Focused on family medicine.',
        },
      });
      expect(updated.status).toBe(200);
      expect(updated.body.education).toBe('MBBS, MD');
      expect(updated.body.experienceYears).toBe(9);
      expect(updated.body.bio).toBe('Focused on family medicine.');

      // Wrong current password -> 401
      const wrongPass = await call('PATCH', '/api/auth/password', {
        token: docToken,
        body: { currentPassword: 'WrongPassword!', newPassword: newPass },
      });
      expect(wrongPass.status).toBe(401);

      // Valid password change -> 200 and new password works for login
      const changed = await call('PATCH', '/api/auth/password', {
        token: docToken,
        body: { currentPassword: oldPass, newPassword: newPass },
      });
      expect(changed.status).toBe(200);
      expect(changed.body.updated).toBe(true);

      const relogin = await call('POST', '/api/auth/login', {
        body: { email: docEmail, password: newPass },
      });
      expect(relogin.status).toBe(200);
    });
  });
});
