import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import {
  AuditLog,
  Booking,
  Clinic,
  Department,
  Doctor,
  Invoice,
  Patient,
  User,
} from '../src/database/entities';
import {
  BookingSource,
  BookingStatus,
  ClinicStatus,
  PaymentMethod,
  PaymentStatus,
  UserRole,
} from '../src/database/enums';

/**
 * Dedicated tenant-isolation suite.
 *
 * Clinic A is the attacker and clinic B is the victim. Clinic B owns a doctor, department, booking,
 * patient, invoice, and audit entry. Every probe below runs as clinic A (or as a doctor from clinic
 * A) against those records. The expected result is 404 (or 403 for the wrong role), and clinic B's
 * data must not change. List endpoints must not leak any of clinic B's records.
 *
 * Control checks run the same lists as clinic B, to prove the fixtures are real and visible to
 * their owner. Without them, a broken fixture would make the isolation checks pass for the wrong
 * reason.
 *
 * Runs against the local MySQL database and removes every row it creates in afterAll.
 */

const PASSWORD = 'TestPass123!';
type Json = Record<string, any>;

function dateInDays(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function safeJson(text: string): Json {
  try {
    return text ? (JSON.parse(text) as Json) : {};
  } catch {
    return {};
  }
}

type TokenName = 'superAdmin' | 'adminA' | 'adminB' | 'doctorA' | 'doctorB';

interface Probe {
  name: string;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: () => string;
  body?: () => unknown;
  /** Which signed-in user makes the request. null sends no token. */
  as: TokenName | null;
  expected: number;
}

describe('Tenant isolation (e2e)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let dataSource: DataSource;

  const prefix = `iso-${randomUUID().slice(0, 8)}`;
  const emailOf = (name: string) => `${prefix}-${name}@test.local`;
  const slugA = `${prefix}-a`;
  const slugB = `${prefix}-b`;
  const date = dateInDays(3);
  const nextDate = dateInDays(4);

  const docBName = `Dr Secret B ${prefix}`;
  const deptBName = `Dept Secret B ${prefix}`;
  const patientBName = `Patient Secret B ${prefix}`;

  const tokens = {} as Record<TokenName, string>;
  let clinicAId: string;
  let clinicBId: string;
  let deptB: Department;
  let docB: Doctor;
  let docBUser: User;
  let patientB: Patient;
  let bookingB: Booking;
  let invoiceB: Invoice;
  let auditB: AuditLog;

  async function call(
    method: string,
    path: string,
    token: string | null,
    body?: unknown,
  ): Promise<{ status: number; text: string; body: Json }> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, text, body: safeJson(text) };
  }

  async function makeUser(
    email: string,
    role: UserRole,
    clinicId: string | null,
    fullName: string,
  ): Promise<User> {
    const repo = dataSource.getRepository(User);
    return repo.save(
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

  async function signIn(email: string): Promise<string> {
    const res = await call('POST', '/auth/login', null, { email, password: PASSWORD });
    expect(res.status).toBe(200);
    return res.body.accessToken as string;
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
        name: `Clinic A ${prefix}`,
        slug: slugA,
        status: ClinicStatus.ACTIVE,
        timezone: 'UTC',
        workingDays: [1, 2, 3, 4, 5],
        currency: 'GBP',
      }),
    );
    const clinicB = await clinicRepo.save(
      clinicRepo.create({
        name: `Clinic B ${prefix}`,
        slug: slugB,
        status: ClinicStatus.ACTIVE,
        timezone: 'UTC',
        workingDays: [1, 2, 3, 4, 5],
        currency: 'GBP',
      }),
    );
    clinicAId = clinicA.id;
    clinicBId = clinicB.id;

    // Users. Doctor logins are linked to a doctor profile below.
    await makeUser(emailOf('sa'), UserRole.SUPER_ADMIN, null, 'Iso Super Admin');
    await makeUser(emailOf('admin-a'), UserRole.CLINIC_ADMIN, clinicAId, 'Iso Admin A');
    await makeUser(emailOf('admin-b'), UserRole.CLINIC_ADMIN, clinicBId, 'Iso Admin B');
    const doctorUserA = await makeUser(emailOf('doc-a'), UserRole.DOCTOR, clinicAId, 'Iso Doctor A');
    docBUser = await makeUser(emailOf('doc-b'), UserRole.DOCTOR, clinicBId, 'Iso Doctor B');

    // Clinic B's records.
    const departmentRepo = dataSource.getRepository(Department);
    deptB = await departmentRepo.save(
      departmentRepo.create({ clinicId: clinicBId, name: deptBName, isActive: true }),
    );

    const doctorRepo = dataSource.getRepository(Doctor);
    docB = await doctorRepo.save(
      doctorRepo.create({
        clinicId: clinicBId,
        userId: docBUser.id,
        departmentId: deptB.id,
        fullName: docBName,
        slug: `dr-b-${prefix}`,
        specialty: 'Testing',
        consultationFee: '1000.00',
        slotDurationMinutes: 30,
        isActive: true,
      }),
    );

    // Clinic A's own doctor, so the portal probes run with a real doctor profile.
    await doctorRepo.save(
      doctorRepo.create({
        clinicId: clinicAId,
        userId: doctorUserA.id,
        fullName: `Dr A ${prefix}`,
        slug: `dr-a-${prefix}`,
        specialty: 'Testing',
        consultationFee: '800.00',
        slotDurationMinutes: 30,
        isActive: true,
      }),
    );

    const patientRepo = dataSource.getRepository(Patient);
    patientB = await patientRepo.save(
      patientRepo.create({
        clinicId: clinicBId,
        fullName: patientBName,
        phone: '+9779800000099',
        email: emailOf('patient-b'),
        notes: null,
      }),
    );

    const bookingRepo = dataSource.getRepository(Booking);
    bookingB = await bookingRepo.save(
      bookingRepo.create({
        clinicId: clinicBId,
        doctorId: docB.id,
        patientId: patientB.id,
        bookingReference: `MS-ISO-${randomUUID().slice(0, 8).toUpperCase()}`,
        bookingDate: date,
        startTime: '09:00:00',
        endTime: '09:30:00',
        status: BookingStatus.CONFIRMED,
        source: BookingSource.PUBLIC,
        visitNotes: null,
        cancellationReason: null,
        cancelledAt: null,
        rescheduledFromId: null,
        idempotencyKey: null,
        createdByUserId: null,
      }),
    );

    const invoiceRepo = dataSource.getRepository(Invoice);
    invoiceB = await invoiceRepo.save(
      invoiceRepo.create({
        clinicId: clinicBId,
        bookingId: bookingB.id,
        doctorId: docB.id,
        patientId: patientB.id,
        invoiceNumber: `INV-ISO-${randomUUID().slice(0, 8).toUpperCase()}`,
        consultationFee: '1000.00',
        additionalCharges: '0.00',
        additionalChargesNote: null,
        totalAmount: '1000.00',
        currency: 'GBP',
        paymentStatus: PaymentStatus.UNPAID,
        paymentMethod: null,
        paidAt: null,
        issuedByUserId: null,
      }),
    );

    const auditRepo = dataSource.getRepository(AuditLog);
    auditB = await auditRepo.save(
      auditRepo.create({
        clinicId: clinicBId,
        actorUserId: null,
        actorRole: 'system',
        action: 'clinic.settings_updated',
        entityType: 'clinic',
        entityId: clinicBId,
        metadata: { marker: prefix },
        ipAddress: null,
      }),
    );

    tokens.superAdmin = await signIn(emailOf('sa'));
    tokens.adminA = await signIn(emailOf('admin-a'));
    tokens.adminB = await signIn(emailOf('admin-b'));
    tokens.doctorA = await signIn(emailOf('doc-a'));
    tokens.doctorB = await signIn(emailOf('doc-b'));
  });

  afterAll(async () => {
    if (dataSource) {
      const clinicRows: { id: string }[] = await dataSource.query(
        'SELECT id FROM clinics WHERE slug LIKE ?',
        [`${prefix}%`],
      );
      const userRows: { id: string }[] = await dataSource.query(
        'SELECT id FROM users WHERE email LIKE ?',
        [`${prefix}%`],
      );
      const clinicIds = clinicRows.map((r) => r.id);
      const userIds = userRows.map((r) => r.id);
      const inClause = (ids: string[]) => ids.map(() => '?').join(',');

      if (clinicIds.length) {
        const c = inClause(clinicIds);
        await dataSource.query(`DELETE FROM audit_logs WHERE clinic_id IN (${c})`, clinicIds);
        await dataSource.query(`DELETE FROM invoices WHERE clinic_id IN (${c})`, clinicIds);
        await dataSource.query(`DELETE FROM bookings WHERE clinic_id IN (${c})`, clinicIds);
        await dataSource.query(`DELETE FROM patients WHERE clinic_id IN (${c})`, clinicIds);
        await dataSource.query(`DELETE FROM doctor_attendances WHERE clinic_id IN (${c})`, clinicIds);
        await dataSource.query(`DELETE FROM doctor_schedule_overrides WHERE clinic_id IN (${c})`, clinicIds);
        await dataSource.query(`DELETE FROM doctor_schedules WHERE clinic_id IN (${c})`, clinicIds);
        await dataSource.query(`DELETE FROM doctors WHERE clinic_id IN (${c})`, clinicIds);
        await dataSource.query(`DELETE FROM departments WHERE clinic_id IN (${c})`, clinicIds);
      }
      if (userIds.length) {
        await dataSource.query(
          `DELETE FROM audit_logs WHERE actor_user_id IN (${inClause(userIds)})`,
          userIds,
        );
        await dataSource.query(
          `DELETE FROM refresh_tokens WHERE user_id IN (${inClause(userIds)})`,
          userIds,
        );
      }
      await dataSource.query('DELETE FROM users WHERE email LIKE ?', [`${prefix}%`]);
      await dataSource.query('DELETE FROM clinics WHERE slug LIKE ?', [`${prefix}%`]);
    }
    if (app) {
      await app.close();
    }
  });

  // ---------------------------------------------------------------------------------------------
  // 1. Direct access by ID from clinic A to clinic B's records.
  // ---------------------------------------------------------------------------------------------

  const adminProbes = (): Probe[] => [
    { name: 'GET doctor by id', method: 'GET', as: 'adminA', expected: 404,
      path: () => `/admin/doctors/${docB.id}` },
    { name: 'PATCH doctor by id', method: 'PATCH', as: 'adminA', expected: 404,
      path: () => `/admin/doctors/${docB.id}`, body: () => ({ fullName: 'Hijacked' }) },
    { name: 'DELETE doctor by id', method: 'DELETE', as: 'adminA', expected: 404,
      path: () => `/admin/doctors/${docB.id}` },
    { name: 'GET doctor login', method: 'GET', as: 'adminA', expected: 404,
      path: () => `/admin/doctors/${docB.id}/login` },
    { name: 'PATCH doctor login status', method: 'PATCH', as: 'adminA', expected: 404,
      path: () => `/admin/doctors/${docB.id}/login/status`, body: () => ({ isActive: false }) },
    { name: 'GET weekly schedule', method: 'GET', as: 'adminA', expected: 404,
      path: () => `/admin/doctors/${docB.id}/weekly-schedule` },
    { name: 'GET date overrides', method: 'GET', as: 'adminA', expected: 404,
      path: () => `/admin/doctors/${docB.id}/date-overrides` },
    { name: 'PATCH department by id', method: 'PATCH', as: 'adminA', expected: 404,
      path: () => `/admin/departments/${deptB.id}`, body: () => ({ name: 'Hijacked' }) },
    { name: 'GET booking by id', method: 'GET', as: 'adminA', expected: 404,
      path: () => `/admin/bookings/${bookingB.id}` },
    { name: 'PATCH booking status', method: 'PATCH', as: 'adminA', expected: 404,
      path: () => `/admin/bookings/${bookingB.id}/status`, body: () => ({ status: 'arrived' }) },
    { name: 'POST cancel booking', method: 'POST', as: 'adminA', expected: 404,
      path: () => `/admin/bookings/${bookingB.id}/cancel`, body: () => ({ reason: 'probe' }) },
    { name: 'POST reschedule booking', method: 'POST', as: 'adminA', expected: 404,
      path: () => `/admin/bookings/${bookingB.id}/reschedule`,
      body: () => ({ date: nextDate, startTime: '10:00' }) },
    { name: 'GET patient by id', method: 'GET', as: 'adminA', expected: 404,
      path: () => `/admin/patients/${patientB.id}` },
    { name: 'PATCH invoice payment', method: 'PATCH', as: 'adminA', expected: 404,
      path: () => `/admin/invoices/${invoiceB.id}/payment`,
      body: () => ({ paymentMethod: PaymentMethod.CASH }) },
    { name: 'POST invoice for clinic B booking', method: 'POST', as: 'adminA', expected: 404,
      path: () => '/admin/invoices', body: () => ({ bookingId: bookingB.id }) },
  ];

  it.each(adminProbes())('clinic A admin gets 404: $name', async (probe) => {
    const res = await call(
      probe.method,
      probe.path(),
      tokens[probe.as as TokenName],
      probe.body?.(),
    );
    expect(res.status).toBe(probe.expected);
  });

  it('a clinic A doctor cannot read or change clinic B bookings through the Doctor Portal', async () => {
    const read = await call('GET', `/doctor/bookings/${bookingB.id}`, tokens.doctorA);
    expect(read.status).toBe(404);

    const change = await call('PATCH', `/doctor/bookings/${bookingB.id}/status`, tokens.doctorA, {
      status: 'arrived',
    });
    expect(change.status).toBe(404);
  });

  it('a super admin cannot use clinic-scoped admin routes (wrong role, 403)', async () => {
    const res = await call('GET', `/admin/bookings/${bookingB.id}`, tokens.superAdmin);
    expect(res.status).toBe(403);
  });

  it('a request with no token is refused before any tenant check (401)', async () => {
    const res = await call('GET', `/admin/doctors/${docB.id}`, null);
    expect(res.status).toBe(401);
  });

  it('the public doctor list of clinic A does not expose clinic B doctors', async () => {
    // Public routes are scoped by slug, so clinic B's doctor must not appear under slug A.
    const res = await call('GET', `/public/${slugA}/doctors`, null);
    expect(res.status).toBe(200);
    expect(res.text).not.toContain(docB.id);
    expect(res.text).not.toContain(docBName);
  });

  // ---------------------------------------------------------------------------------------------
  // 2. Writes must leave clinic B's data unchanged.
  // ---------------------------------------------------------------------------------------------

  it('leaves every clinic B record unchanged after the write probes', async () => {
    const doctorRow = await dataSource
      .getRepository(Doctor)
      .findOne({ where: { id: docB.id }, withDeleted: true });
    expect(doctorRow?.fullName).toBe(docBName);
    expect(doctorRow?.deletedAt).toBeNull();

    const deptRow = await dataSource.getRepository(Department).findOne({ where: { id: deptB.id } });
    expect(deptRow?.name).toBe(deptBName);

    const loginRow = await dataSource.getRepository(User).findOne({ where: { id: docBUser.id } });
    expect(loginRow?.isActive).toBe(true);

    const bookingRow = await dataSource.getRepository(Booking).findOne({ where: { id: bookingB.id } });
    expect(bookingRow?.status).toBe(BookingStatus.CONFIRMED);
    expect(bookingRow?.bookingDate).toBe(date);
    expect(bookingRow?.startTime).toBe('09:00:00');

    const invoiceRow = await dataSource.getRepository(Invoice).findOne({ where: { id: invoiceB.id } });
    expect(invoiceRow?.paymentStatus).toBe(PaymentStatus.UNPAID);
    expect(invoiceRow?.paymentMethod).toBeNull();
  });

  it('creates no booking for clinic B through the public slug of clinic A', async () => {
    const res = await call('POST', `/public/${slugA}/bookings`, null, {
      doctorId: docB.id,
      date,
      startTime: '10:30',
      patient: { fullName: 'Probe Patient', phone: '+977 9800000777', email: 'probe@test.local' },
      idempotencyKey: `probe-${prefix}`,
    });
    expect(res.status).toBe(404);

    const rows: { n: number }[] = await dataSource.query(
      'SELECT COUNT(*) AS n FROM bookings WHERE doctor_id = ?',
      [docB.id],
    );
    expect(Number(rows[0].n)).toBe(1);
  });

  it('does not show clinic B slots through the public slug of clinic A', async () => {
    const res = await call(
      'GET',
      `/public/${slugA}/slots?doctorId=${docB.id}&date=${date}`,
      null,
    );
    expect(res.status).toBe(404);
  });

  // ---------------------------------------------------------------------------------------------
  // 3. List endpoints must not leak clinic B's records.
  // ---------------------------------------------------------------------------------------------

  const listPaths = (): string[] => [
    '/admin/doctors',
    '/admin/departments',
    `/admin/bookings?from=${date}&to=${date}`,
    '/admin/patients',
    '/admin/invoices',
    '/admin/audit-logs',
    `/admin/calendar/range?from=${date}&to=${date}`,
    '/admin/clinic',
  ];

  const clinicBIdentifiers = (): string[] => [
    clinicBId,
    docB.id,
    docBName,
    deptB.id,
    deptBName,
    bookingB.id,
    bookingB.bookingReference,
    patientB.id,
    patientBName,
    invoiceB.id,
    auditB.id,
  ];

  it.each(listPaths())('clinic A list %s shows none of clinic B', async (path) => {
    const res = await call('GET', path, tokens.adminA);
    expect(res.status).toBe(200);
    for (const identifier of clinicBIdentifiers()) {
      expect(res.text).not.toContain(identifier);
    }
  });

  it('clinic A list of its own clinic does not show clinic B data (no tenant mix-up)', async () => {
    const res = await call('GET', '/admin/clinic', tokens.adminA);
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(clinicAId);
    expect(res.body.id).not.toBe(clinicBId);
  });

  // ---------------------------------------------------------------------------------------------
  // 4. Control: clinic B sees its own records. Without these, the checks above prove nothing.
  // ---------------------------------------------------------------------------------------------

  const ownerControls: Array<{ path: string; expectedId: () => string }> = [
    { path: '/admin/doctors', expectedId: () => docB.id },
    { path: '/admin/departments', expectedId: () => deptB.id },
    { path: `/admin/bookings?from=${date}&to=${date}`, expectedId: () => bookingB.id },
    { path: '/admin/patients', expectedId: () => patientB.id },
    { path: '/admin/invoices', expectedId: () => invoiceB.id },
    { path: '/admin/audit-logs', expectedId: () => auditB.id },
    { path: `/admin/calendar/range?from=${date}&to=${date}`, expectedId: () => bookingB.id },
  ];

  it.each(ownerControls)('clinic B control: $path includes its own record', async ({ path, expectedId }) => {
    const res = await call('GET', path, tokens.adminB);
    expect(res.status).toBe(200);
    expect(res.text).toContain(expectedId());
  });

  it('clinic B can read its own booking by id (control for the 404 probes)', async () => {
    const res = await call('GET', `/admin/bookings/${bookingB.id}`, tokens.adminB);
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(bookingB.id);
  });

  it('the clinic B doctor can read its own booking through the Doctor Portal (control)', async () => {
    const res = await call('GET', `/doctor/bookings/${bookingB.id}`, tokens.doctorB);
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(bookingB.id);
  });

  it('the public slug of clinic B lists its doctor (control for the public probes)', async () => {
    const res = await call('GET', `/public/${slugB}/doctors`, null);
    expect(res.status).toBe(200);
    expect(res.text).toContain(docB.id);
  });
});
