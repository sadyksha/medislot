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
 * Platform & Booking Core: login, refresh rotation, roles, tenant isolation, Super Admin, and
 * clinic settings. Runs against the local MySQL database. Every row it creates uses one unique
 * prefix and is removed in afterAll.
 */

const PASSWORD = 'TestPass123!';
type Json = Record<string, any>;

describe('Platform & Booking Core (e2e)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let dataSource: DataSource;

  const prefix = `plat-${randomUUID().slice(0, 8)}`;
  const emailOf = (name: string) => `${prefix}-${name}@test.local`;

  let clinicAId: string;
  let clinicBId: string;
  let superAdminToken: string;
  let adminAToken: string;
  let adminARefresh: string;
  let adminBToken: string;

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

  async function login(email: string) {
    return call('POST', '/auth/login', { body: { email, password: PASSWORD } });
  }

  async function makeUser(
    email: string,
    role: UserRole,
    clinicId: string | null,
    fullName: string,
  ): Promise<void> {
    const repo = dataSource.getRepository(User);
    await repo.save(
      repo.create({
        email,
        fullName,
        role,
        clinicId,
        passwordHash: await bcrypt.hash(PASSWORD, 4),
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
    baseUrl = `http://127.0.0.1:${address.port}/api`;

    dataSource = app.get(DataSource);
    const clinicRepo = dataSource.getRepository(Clinic);

    const clinicA = await clinicRepo.save(
      clinicRepo.create({
        name: 'Clinic A',
        slug: `${prefix}-a`,
        status: ClinicStatus.ACTIVE,
        timezone: 'UTC',
        workingDays: [1, 2, 3, 4, 5],
        currency: 'GBP',
      }),
    );
    const clinicB = await clinicRepo.save(
      clinicRepo.create({
        name: 'Clinic B',
        slug: `${prefix}-b`,
        status: ClinicStatus.ACTIVE,
        timezone: 'UTC',
        workingDays: [1, 2, 3, 4, 5],
        currency: 'GBP',
      }),
    );
    clinicAId = clinicA.id;
    clinicBId = clinicB.id;

    await makeUser(emailOf('sa'), UserRole.SUPER_ADMIN, null, 'Test Super Admin');
    await makeUser(emailOf('admin-a'), UserRole.CLINIC_ADMIN, clinicAId, 'Admin A');
    await makeUser(emailOf('admin-b'), UserRole.CLINIC_ADMIN, clinicBId, 'Admin B');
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

      if (clinicIds.length) {
        await dataSource.query(
          `DELETE FROM audit_logs WHERE clinic_id IN (${clinicIds.map(() => '?').join(',')})`,
          clinicIds,
        );
      }
      if (userIds.length) {
        await dataSource.query(
          `DELETE FROM audit_logs WHERE actor_user_id IN (${userIds.map(() => '?').join(',')})`,
          userIds,
        );
        await dataSource.query(
          `DELETE FROM refresh_tokens WHERE user_id IN (${userIds.map(() => '?').join(',')})`,
          userIds,
        );
      }
      await dataSource.query('DELETE FROM users WHERE email LIKE ?', [like]);
      await dataSource.query('DELETE FROM clinics WHERE slug LIKE ?', [like]);
    }
    if (app) {
      await app.close();
    }
  });

  describe('Login and refresh tokens', () => {
    it('signs in a clinic admin and returns tokens with the tenant id', async () => {
      const res = await login(emailOf('admin-a'));
      expect(res.status).toBe(200);
      expect(res.body.accessToken).toEqual(expect.any(String));
      expect(res.body.refreshToken).toEqual(expect.any(String));
      expect(res.body.user).toMatchObject({ role: UserRole.CLINIC_ADMIN, clinicId: clinicAId });

      adminAToken = res.body.accessToken;
      adminARefresh = res.body.refreshToken;
    });

    it('rejects a wrong password with 401', async () => {
      const res = await call('POST', '/auth/login', {
        body: { email: emailOf('admin-a'), password: 'WrongPass123!' },
      });
      expect(res.status).toBe(401);
    });

    it('rejects an unknown email with the same 401 message (no account enumeration)', async () => {
      const unknown = await call('POST', '/auth/login', {
        body: { email: emailOf('nobody'), password: PASSWORD },
      });
      const wrong = await call('POST', '/auth/login', {
        body: { email: emailOf('admin-a'), password: 'WrongPass123!' },
      });
      expect(unknown.status).toBe(401);
      expect(unknown.body.message).toBe(wrong.body.message);
    });

    it('blocks sign-in for a blocked clinic', async () => {
      const blocked = await dataSource.getRepository(Clinic).save(
        dataSource.getRepository(Clinic).create({
          name: 'Blocked Clinic',
          slug: `${prefix}-blocked`,
          status: ClinicStatus.BLOCKED,
          timezone: 'UTC',
          workingDays: [1, 2, 3, 4, 5],
          currency: 'GBP',
        }),
      );
      await makeUser(emailOf('admin-blocked'), UserRole.CLINIC_ADMIN, blocked.id, 'Blocked Admin');

      const res = await login(emailOf('admin-blocked'));
      expect(res.status).toBe(403);
    });

    it('returns the current user for a valid token and 401 without one', async () => {
      const without = await call('GET', '/auth/me');
      expect(without.status).toBe(401);

      const withToken = await call('GET', '/auth/me', { token: adminAToken });
      expect(withToken.status).toBe(200);
      expect(withToken.body).toMatchObject({
        email: emailOf('admin-a'),
        clinic: { id: clinicAId, status: ClinicStatus.ACTIVE },
      });
    });

    it('rotates refresh tokens and revokes the whole family when an old token is reused', async () => {
      const first = await call('POST', '/auth/refresh', { body: { refreshToken: adminARefresh } });
      expect(first.status).toBe(200);
      const rotated = first.body.refreshToken as string;
      expect(rotated).not.toBe(adminARefresh);

      // Presenting the already-rotated token is reuse: the whole family is revoked.
      const reuse = await call('POST', '/auth/refresh', { body: { refreshToken: adminARefresh } });
      expect(reuse.status).toBe(401);

      // The newest token from that family no longer works either.
      const afterReuse = await call('POST', '/auth/refresh', { body: { refreshToken: rotated } });
      expect(afterReuse.status).toBe(401);

      // Sign in again to continue with a fresh session.
      const fresh = await login(emailOf('admin-a'));
      adminAToken = fresh.body.accessToken;
      adminARefresh = fresh.body.refreshToken;
    });

    it('rejects an existing access token as soon as the user is deactivated', async () => {
      const email = emailOf('deactivated');
      await makeUser(email, UserRole.CLINIC_ADMIN, clinicAId, 'Deactivated Admin');
      const signIn = await login(email);
      expect(signIn.status).toBe(200);
      const accessToken: string = signIn.body.accessToken;

      expect((await call('GET', '/auth/me', { token: accessToken })).status).toBe(200);

      await dataSource.getRepository(User).update({ email }, { isActive: false });

      // The access token has not expired yet, but the account is now inactive.
      const after = await call('GET', '/auth/me', { token: accessToken });
      expect(after.status).toBe(401);
      expect(after.body.message).toMatch(/no longer active/);
    });

    it('revokes a refresh token on logout', async () => {
      const session = await login(emailOf('admin-a'));
      const logout = await call('POST', '/auth/logout', {
        body: { refreshToken: session.body.refreshToken },
      });
      expect(logout.status).toBe(200);

      const refresh = await call('POST', '/auth/refresh', {
        body: { refreshToken: session.body.refreshToken },
      });
      expect(refresh.status).toBe(401);
    });
  });

  describe('Roles', () => {
    it('blocks a clinic admin from the Super Admin portal with 403', async () => {
      const res = await call('GET', '/super-admin/clinics', { token: adminAToken });
      expect(res.status).toBe(403);
    });

    it('blocks a super admin from the clinic-scoped routes with 403', async () => {
      const session = await login(emailOf('sa'));
      superAdminToken = session.body.accessToken;

      const res = await call('GET', '/admin/clinic', { token: superAdminToken });
      expect(res.status).toBe(403);
    });

    it('requires a token for protected routes', async () => {
      const res = await call('GET', '/super-admin/clinics');
      expect(res.status).toBe(401);
    });
  });

  describe('Tenant isolation', () => {
    it('returns only the caller\'s own clinic', async () => {
      const a = await login(emailOf('admin-a'));
      const b = await login(emailOf('admin-b'));
      adminAToken = a.body.accessToken;
      adminBToken = b.body.accessToken;

      const settingsA = await call('GET', '/admin/clinic', { token: adminAToken });
      const settingsB = await call('GET', '/admin/clinic', { token: adminBToken });

      expect(settingsA.body.id).toBe(clinicAId);
      expect(settingsB.body.id).toBe(clinicBId);
      expect(settingsA.body.name).toBe('Clinic A');
      expect(settingsB.body.name).toBe('Clinic B');
    });

    it('changes only the caller\'s clinic when updating settings', async () => {
      const update = await call('PATCH', '/admin/clinic', {
        token: adminAToken,
        body: { name: 'Clinic A Renamed' },
      });
      expect(update.status).toBe(200);

      const settingsB = await call('GET', '/admin/clinic', { token: adminBToken });
      expect(settingsB.body.name).toBe('Clinic B');
    });

    it('stops a clinic\'s existing access tokens as soon as the clinic is blocked', async () => {
      const block = await call('PATCH', `/super-admin/clinics/${clinicAId}/status`, {
        token: superAdminToken,
        body: { status: ClinicStatus.BLOCKED },
      });
      expect(block.status).toBe(200);

      // adminAToken was issued before the block and has not expired yet.
      const res = await call('GET', '/admin/clinic', { token: adminAToken });
      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/blocked/i);

      const restore = await call('PATCH', `/super-admin/clinics/${clinicAId}/status`, {
        token: superAdminToken,
        body: { status: ClinicStatus.ACTIVE },
      });
      expect(restore.status).toBe(200);

      const back = await call('GET', '/admin/clinic', { token: adminAToken });
      expect(back.status).toBe(200);
    });
  });

  describe('Super Admin portal', () => {
    it('onboards a clinic and its admin, and writes an audit entry', async () => {
      const slug = `${prefix}-onboarded`;
      const res = await call('POST', '/super-admin/clinics', {
        token: superAdminToken,
        body: {
          name: 'Onboarded Clinic',
          slug,
          timezone: 'Asia/Kathmandu',
          adminName: 'Onboarded Admin',
          adminEmail: emailOf('onboarded-admin'),
          adminPassword: 'Onboard123!',
        },
      });
      expect(res.status).toBe(201);
      expect(res.body.clinic).toMatchObject({ slug, status: ClinicStatus.DEMO });
      expect(res.body.admin).toMatchObject({ role: UserRole.CLINIC_ADMIN });

      const audit = await dataSource.query(
        "SELECT COUNT(*) AS n FROM audit_logs WHERE action = 'clinic.created' AND entity_id = ?",
        [res.body.clinic.id],
      );
      expect(Number(audit[0].n)).toBe(1);

      // The new admin can sign in straight away.
      const adminLogin = await call('POST', '/auth/login', {
        body: { email: emailOf('onboarded-admin'), password: 'Onboard123!' },
      });
      expect(adminLogin.status).toBe(200);
    });

    it('rejects a duplicate slug with 409', async () => {
      const res = await call('POST', '/super-admin/clinics', {
        token: superAdminToken,
        body: {
          name: 'Duplicate',
          slug: `${prefix}-a`,
          adminName: 'Dup Admin',
          adminEmail: emailOf('dup-admin'),
          adminPassword: 'Duplicate123!',
        },
      });
      expect(res.status).toBe(409);
    });

    it('rejects an invalid slug and a weak admin password with 400', async () => {
      const badSlug = await call('POST', '/super-admin/clinics', {
        token: superAdminToken,
        body: {
          name: 'Bad Slug',
          slug: 'Not Valid!',
          adminName: 'Admin',
          adminEmail: emailOf('bad-slug'),
          adminPassword: 'LongEnough1!',
        },
      });
      expect(badSlug.status).toBe(400);

      const weakPassword = await call('POST', '/super-admin/clinics', {
        token: superAdminToken,
        body: {
          name: 'Weak',
          slug: `${prefix}-weak`,
          adminName: 'Admin',
          adminEmail: emailOf('weak'),
          adminPassword: 'short',
        },
      });
      expect(weakPassword.status).toBe(400);
    });

    it('lists clinics with metrics', async () => {
      const res = await call('GET', '/super-admin/clinics', { token: superAdminToken });
      expect(res.status).toBe(200);
      const mine = (res.body as unknown as Json[]).find((c) => c.id === clinicAId);
      expect(mine).toMatchObject({ metrics: { doctorsCount: 0, bookingsCount: 0 } });
    });

    it('rejects an invalid status value with 400 and 404 for an unknown clinic', async () => {
      const bad = await call('PATCH', `/super-admin/clinics/${clinicAId}/status`, {
        token: superAdminToken,
        body: { status: 'paused' },
      });
      expect(bad.status).toBe(400);

      const missing = await call('PATCH', `/super-admin/clinics/${randomUUID()}/status`, {
        token: superAdminToken,
        body: { status: ClinicStatus.ACTIVE },
      });
      expect(missing.status).toBe(404);
    });

    it('soft-deletes a clinic: its admin can no longer sign in or use the API', async () => {
      const doomed = await dataSource.getRepository(Clinic).save(
        dataSource.getRepository(Clinic).create({
          name: 'Doomed Clinic',
          slug: `${prefix}-doomed`,
          status: ClinicStatus.ACTIVE,
          timezone: 'UTC',
          workingDays: [1, 2, 3, 4, 5],
          currency: 'GBP',
        }),
      );
      await makeUser(emailOf('admin-doomed'), UserRole.CLINIC_ADMIN, doomed.id, 'Doomed Admin');
      const before = await login(emailOf('admin-doomed'));
      expect(before.status).toBe(200);

      const del = await call('DELETE', `/super-admin/clinics/${doomed.id}`, {
        token: superAdminToken,
      });
      expect(del.status).toBe(200);
      expect(del.body).toEqual({ deleted: true, id: doomed.id });

      const after = await login(emailOf('admin-doomed'));
      expect(after.status).toBe(403);

      const stale = await call('GET', '/admin/clinic', { token: before.body.accessToken });
      expect(stale.status).toBe(403);

      const info = await call('GET', `/public/${prefix}-doomed/info`);
      expect(info.status).toBe(404);
    });
  });

  describe('Clinic settings validation', () => {
    it('rejects out-of-range values with 400', async () => {
      const radius = await call('PATCH', '/admin/clinic', {
        token: adminAToken,
        body: { attendanceRadiusMeters: 10 },
      });
      expect(radius.status).toBe(400);

      const latitude = await call('PATCH', '/admin/clinic', {
        token: adminAToken,
        body: { latitude: 91 },
      });
      expect(latitude.status).toBe(400);

      const colour = await call('PATCH', '/admin/clinic', {
        token: adminAToken,
        body: { themePrimaryColor: 'red' },
      });
      expect(colour.status).toBe(400);

      const days = await call('PATCH', '/admin/clinic', {
        token: adminAToken,
        body: { workingDays: [7] },
      });
      expect(days.status).toBe(400);
    });

    it('rejects a timezone that is not an IANA zone, so slot maths never crashes later', async () => {
      const bad = await call('PATCH', '/admin/clinic', {
        token: adminAToken,
        body: { timezone: 'Mars/Olympus' },
      });
      expect(bad.status).toBe(400);

      // The clinic keeps its previous, valid timezone.
      const current = await call('GET', '/admin/clinic', { token: adminAToken });
      expect(current.body.timezone).not.toBe('Mars/Olympus');
    });

    it('updates the public booking slug, rejects invalid formats (400) and duplicates (409)', async () => {
      const badFormat = await call('PATCH', '/admin/clinic', {
        token: adminAToken,
        body: { slug: 'Bad Slug!' },
      });
      expect(badFormat.status).toBe(400);

      const duplicate = await call('PATCH', '/admin/clinic', {
        token: adminAToken,
        body: { slug: `${prefix}-b` },
      });
      expect(duplicate.status).toBe(409);

      const renamed = await call('PATCH', '/admin/clinic', {
        token: adminAToken,
        body: { slug: `${prefix}-a-renamed` },
      });
      expect(renamed.status).toBe(200);
      expect(renamed.body.slug).toBe(`${prefix}-a-renamed`);

      // Restore original slug so any later checks see the expected value.
      const restored = await call('PATCH', '/admin/clinic', {
        token: adminAToken,
        body: { slug: `${prefix}-a` },
      });
      expect(restored.status).toBe(200);
    });

    it('saves valid geofence and branding values and writes an audit entry', async () => {
      const res = await call('PATCH', '/admin/clinic', {
        token: adminAToken,
        body: {
          latitude: 27.7172,
          longitude: 85.324,
          attendanceRadiusMeters: 200,
          themePrimaryColor: '#017C38',
          workingDays: [1, 2, 3, 4, 5, 6],
        },
      });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        attendanceRadiusMeters: 200,
        themePrimaryColor: '#017C38',
        workingDays: [1, 2, 3, 4, 5, 6],
      });

      const audit = await dataSource.query(
        "SELECT COUNT(*) AS n FROM audit_logs WHERE action = 'clinic.settings_updated' AND entity_id = ?",
        [clinicAId],
      );
      expect(Number(audit[0].n)).toBeGreaterThan(0);
    });
  });
});
