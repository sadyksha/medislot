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
 * Audit trail viewer. Runs against the local MySQL database. The events are made through the real
 * API, so the test also proves the writes happen. Every row uses one unique prefix and is removed in
 * afterAll.
 */

const PASSWORD = 'TestPass123!';
const LOGIN_PASSWORD = 'Audit-Secret-2026';
type Json = Record<string, any>;

function dateInDays(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

describe('Audit trail viewer (e2e)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let dataSource: DataSource;

  const prefix = `urja-aud-${randomUUID().slice(0, 8)}`;
  const emailOf = (name: string) => `${prefix}-${name}@test.local`;

  let adminToken: string;
  let otherAdminToken: string;
  let doctorToken: string;
  let doctorId: string;
  let otherDoctorId: string;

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

  async function loginAs(email: string, password = PASSWORD): Promise<string> {
    const res = await call('POST', '/api/auth/login', { body: { email, password } });
    if (res.status !== 200) throw new Error(`login failed for ${email}: ${JSON.stringify(res.body)}`);
    return res.body.accessToken as string;
  }

  /** Audit items for today, optionally filtered by action. */
  async function today(token: string, extra = '') {
    const day = dateInDays(0);
    return call('GET', `/api/admin/audit-logs?from=${day}&to=${day}${extra}`, { token });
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
        name: 'Audit Clinic A',
        slug: `${prefix}-a`,
        status: ClinicStatus.ACTIVE,
        timezone: 'UTC',
        workingDays: [0, 1, 2, 3, 4, 5, 6],
        currency: 'GBP',
      }),
    );
    const otherClinic = await clinicRepo.save(
      clinicRepo.create({
        name: 'Audit Clinic B',
        slug: `${prefix}-b`,
        status: ClinicStatus.ACTIVE,
        timezone: 'UTC',
        workingDays: [0, 1, 2, 3, 4, 5, 6],
        currency: 'GBP',
      }),
    );

    await makeUser(emailOf('admin-a'), UserRole.CLINIC_ADMIN, clinic.id, 'Admin Audit A');
    await makeUser(emailOf('admin-b'), UserRole.CLINIC_ADMIN, otherClinic.id, 'Admin Audit B');
    adminToken = await loginAs(emailOf('admin-a'));
    otherAdminToken = await loginAs(emailOf('admin-b'));

    // Clinic A: five events, in order.
    const created = await call('POST', '/api/admin/doctors', {
      token: adminToken,
      body: { fullName: 'Dr Audit One', specialty: 'General', consultationFee: 900, slotDurationMinutes: 30 },
    });
    expect(created.status).toBe(201);
    doctorId = created.body.id;

    const updated = await call('PATCH', `/api/admin/doctors/${doctorId}`, {
      token: adminToken,
      body: { specialty: 'Cardiology' },
    });
    expect(updated.status).toBe(200);

    const login = await call('POST', `/api/admin/doctors/${doctorId}/login`, {
      token: adminToken,
      body: { email: emailOf('dr-one'), password: LOGIN_PASSWORD },
    });
    expect(login.status).toBe(201);

    const reset = await call('PATCH', `/api/admin/doctors/${doctorId}/login/password`, {
      token: adminToken,
      body: { password: `${LOGIN_PASSWORD}-2` },
    });
    expect(reset.status).toBe(200);

    const off = await call('PATCH', `/api/admin/doctors/${doctorId}/login/status`, {
      token: adminToken,
      body: { isActive: false },
    });
    expect(off.status).toBe(200);

    // Clinic B: one event, which clinic A must never see.
    const other = await call('POST', '/api/admin/doctors', {
      token: otherAdminToken,
      body: { fullName: 'Dr Audit Other', specialty: 'General', consultationFee: 900, slotDurationMinutes: 30 },
    });
    expect(other.status).toBe(201);
    otherDoctorId = other.body.id;

    await makeUser(emailOf('doctor-login'), UserRole.DOCTOR, clinic.id, 'Doctor Login');
    doctorToken = await loginAs(emailOf('doctor-login'));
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

  it('defaults to the last seven clinic days when no range is sent', async () => {
    const res = await call('GET', '/api/admin/audit-logs', { token: adminToken });
    expect(res.status).toBe(200);
    expect(res.body.to).toBe(dateInDays(0));
    expect(res.body.from).toBe(dateInDays(-6));
    expect(res.body.timezone).toBe('UTC');
  });

  it('lists the clinic’s events newest first, with who did each one', async () => {
    const res = await today(adminToken);
    expect(res.status).toBe(200);
    const items = res.body.items as Json[];
    const actions = items.map((i) => i.action);
    expect(actions).toEqual(expect.arrayContaining([
      'doctor.created',
      'doctor.updated',
      'doctor.login_created',
      'doctor.login_password_reset',
      'doctor.login_disabled',
    ]));

    const times = items.map((i) => new Date(i.createdAt).getTime());
    expect([...times].sort((a, b) => b - a)).toEqual(times);

    const created = items.find((i) => i.action === 'doctor.created' && i.entityId === doctorId);
    expect(created).toMatchObject({
      actorRole: 'clinic_admin',
      actor: { fullName: 'Admin Audit A', email: emailOf('admin-a') },
      entityType: 'doctor',
    });
  });

  it('filters to one action', async () => {
    const res = await today(adminToken, '&action=doctor.login_created');
    expect(res.status).toBe(200);
    expect(res.body.items.length).toBe(1);
    expect(res.body.items[0]).toMatchObject({ action: 'doctor.login_created', entityId: doctorId });
  });

  it('never shows another clinic’s events', async () => {
    const mine = await today(adminToken);
    const ids = (mine.body.items as Json[]).map((i) => i.entityId);
    expect(ids).not.toContain(otherDoctorId);

    const theirs = await today(otherAdminToken);
    const theirIds = (theirs.body.items as Json[]).map((i) => i.entityId);
    expect(theirIds).toContain(otherDoctorId);
    expect(theirIds).not.toContain(doctorId);
  });

  it('never returns a login password, in any form', async () => {
    const res = await today(adminToken);
    const text = JSON.stringify(res.body);
    expect(text).not.toContain(LOGIN_PASSWORD);
    expect(text).not.toContain(`${LOGIN_PASSWORD}-2`);
  });

  it('pages the results, with a total that counts every match', async () => {
    const first = await today(adminToken, '&pageSize=2&page=1');
    const second = await today(adminToken, '&pageSize=2&page=2');
    expect(first.body.items.length).toBe(2);
    expect(second.body.items.length).toBeGreaterThanOrEqual(1);
    // Clinic A makes exactly five events today: create, update, login create, reset, disable.
    expect(first.body.total).toBe(5);
    const firstIds = first.body.items.map((i: Json) => i.id);
    const secondIds = second.body.items.map((i: Json) => i.id);
    expect(firstIds.some((id: string) => secondIds.includes(id))).toBe(false);
  });

  it('refuses a reversed range, a range over 31 days, and a bad action name (400)', async () => {
    const reversed = await call('GET', `/api/admin/audit-logs?from=${dateInDays(0)}&to=${dateInDays(-3)}`, {
      token: adminToken,
    });
    expect(reversed.status).toBe(400);

    const long = await call('GET', `/api/admin/audit-logs?from=${dateInDays(-40)}&to=${dateInDays(0)}`, {
      token: adminToken,
    });
    expect(long.status).toBe(400);

    const badAction = await call('GET', '/api/admin/audit-logs?action=Booking%20Cancelled', { token: adminToken });
    expect(badAction.status).toBe(400);
  });

  it('refuses a date that is not a real calendar day (400)', async () => {
    const res = await call('GET', '/api/admin/audit-logs?from=2026-02-30&to=2026-02-30', { token: adminToken });
    expect(res.status).toBe(400);
  });

  it('is refused to a doctor user (403)', async () => {
    const res = await today(doctorToken);
    expect(res.status).toBe(403);
  });
});
