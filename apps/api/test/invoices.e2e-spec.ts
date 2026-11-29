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
 * Ramu's slice: invoices and daily earnings. Runs against the local MySQL database. Every row it
 * creates uses one unique prefix and is removed in afterAll.
 */

const PASSWORD = 'TestPass123!';
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
type Json = Record<string, any>;

function dateInDays(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

describe('Invoices and earnings (e2e)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let dataSource: DataSource;

  const prefix = `ramu-${randomUUID().slice(0, 8)}`;
  const emailOf = (name: string) => `${prefix}-${name}@test.local`;
  const clinicSlug = `${prefix}-a`;

  let clinicId: string;
  let adminToken: string;
  let otherAdminToken: string;
  let doctorToken: string;
  let doctorId: string;
  let doctorName: string;

  // Booking date is in the future so the doctor's schedule applies. Earnings windows bracket "now".
  const bookingDate = dateInDays(20);
  const earningsFrom = dateInDays(-1);
  const earningsTo = dateInDays(1);

  let firstBookingId: string;
  let secondBookingId: string;
  let thirdBookingId: string;
  let firstInvoiceId: string;
  let secondInvoiceId: string;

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

  /** Books through the public API, the same path patients use. */
  async function book(startTime: string, name: string) {
    const res = await fetch(`${baseUrl}/api/public/${clinicSlug}/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        doctorId,
        date: bookingDate,
        startTime,
        patient: {
          fullName: name,
          phone: `+9779${Math.floor(10_000_000 + Math.random() * 89_999_999)}`,
          email: `${randomUUID().slice(0, 8)}@test.local`,
        },
        idempotencyKey: randomUUID(),
      }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as Json;
    const row: { id: string }[] = await dataSource.query(
      'SELECT id FROM bookings WHERE booking_reference = ?',
      [body.reference],
    );
    return row[0].id;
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
        name: 'Ramu Clinic A',
        slug: clinicSlug,
        status: ClinicStatus.ACTIVE,
        timezone: 'UTC',
        workingDays: ALL_DAYS,
        currency: 'GBP',
      }),
    );
    const otherClinic = await clinicRepo.save(
      clinicRepo.create({
        name: 'Ramu Clinic B',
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

    doctorName = 'Dr Ramu Invoice';
    const doctor = await call('POST', '/api/admin/doctors', {
      token: adminToken,
      body: { fullName: doctorName, specialty: 'General', consultationFee: 1500, slotDurationMinutes: 30 },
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

    firstBookingId = await book('09:00', 'First Patient');
    secondBookingId = await book('09:30', 'Second Patient');
    thirdBookingId = await book('10:00', 'Third Patient');
  });

  afterAll(async () => {
    if (dataSource) {
      const like = `${prefix}%`;
      const clinicRows: { id: string }[] = await dataSource.query(
        'SELECT id FROM clinics WHERE slug LIKE ?',
        [like],
      );
      const userRows: { id: string }[] = await dataSource.query('SELECT id FROM users WHERE email LIKE ?', [like]);
      const userIds = userRows.map((r) => r.id);

      for (const { id } of clinicRows) {
        const p = [id];
        await dataSource.query('DELETE FROM audit_logs WHERE clinic_id = ?', p);
        // Invoices reference bookings and patients (RESTRICT), so they go first.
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

  describe('billable bookings', () => {
    it('lists the day\'s bookings with fee and no invoice yet', async () => {
      const res = await call('GET', `/api/admin/invoices/billable-bookings?date=${bookingDate}`, {
        token: adminToken,
      });
      expect(res.status).toBe(200);
      expect(res.body.bookings).toHaveLength(3);
      expect(res.body.bookings[0]).toMatchObject({
        bookingId: firstBookingId,
        startTime: '09:00',
        billable: true,
        consultationFee: '1500.00',
        invoice: null,
        doctor: { fullName: doctorName },
      });
    });

    it('hides cancelled bookings', async () => {
      await dataSource.query("UPDATE bookings SET status = 'cancelled' WHERE id = ?", [thirdBookingId]);
      const res = await call('GET', `/api/admin/invoices/billable-bookings?date=${bookingDate}`, {
        token: adminToken,
      });
      expect(res.body.bookings.map((b: Json) => b.bookingId)).not.toContain(thirdBookingId);
      await dataSource.query("UPDATE bookings SET status = 'confirmed' WHERE id = ?", [thirdBookingId]);
    });
  });

  describe('creating invoices', () => {
    it('issues the first invoice with a zero-padded number and the fee as total', async () => {
      const res = await call('POST', '/api/admin/invoices', {
        token: adminToken,
        body: { bookingId: firstBookingId },
      });
      expect(res.status).toBe(201);
      expect(res.body.invoiceNumber).toMatch(/^INV-\d{4}-0001$/);
      expect(res.body).toMatchObject({
        consultationFee: '1500.00',
        additionalCharges: '0.00',
        totalAmount: '1500.00',
        paymentStatus: 'unpaid',
        paymentMethod: null,
        paidAt: null,
        currency: 'GBP',
      });
      firstInvoiceId = res.body.id;
    });

    it('adds additional charges to the total and gives the next number', async () => {
      const res = await call('POST', '/api/admin/invoices', {
        token: adminToken,
        body: { bookingId: secondBookingId, additionalCharges: 250.5, additionalChargesNote: 'Dressing change' },
      });
      expect(res.status).toBe(201);
      expect(res.body.invoiceNumber).toMatch(/^INV-\d{4}-0002$/);
      expect(res.body).toMatchObject({
        additionalCharges: '250.50',
        additionalChargesNote: 'Dressing change',
        totalAmount: '1750.50',
      });
      secondInvoiceId = res.body.id;
    });

    it('refuses a second invoice for the same booking, and reports the existing number', async () => {
      const res = await call('POST', '/api/admin/invoices', {
        token: adminToken,
        body: { bookingId: firstBookingId },
      });
      expect(res.status).toBe(409);
      expect(res.body.invoiceNumber).toMatch(/^INV-\d{4}-0001$/);
    });

    it('refuses to invoice a cancelled booking', async () => {
      await dataSource.query("UPDATE bookings SET status = 'cancelled' WHERE id = ?", [thirdBookingId]);
      const res = await call('POST', '/api/admin/invoices', {
        token: adminToken,
        body: { bookingId: thirdBookingId },
      });
      expect(res.status).toBe(400);
      await dataSource.query("UPDATE bookings SET status = 'confirmed' WHERE id = ?", [thirdBookingId]);
    });

    it('rejects a booking from another clinic as not found', async () => {
      const res = await call('POST', '/api/admin/invoices', {
        token: otherAdminToken,
        body: { bookingId: firstBookingId },
      });
      expect(res.status).toBe(404);
    });

    it('rejects negative or malformed additional charges', async () => {
      const negative = await call('POST', '/api/admin/invoices', {
        token: adminToken,
        body: { bookingId: thirdBookingId, additionalCharges: -5 },
      });
      expect(negative.status).toBe(400);

      const tooPrecise = await call('POST', '/api/admin/invoices', {
        token: adminToken,
        body: { bookingId: thirdBookingId, additionalCharges: 1.005 },
      });
      expect(tooPrecise.status).toBe(400);
    });
  });

  describe('recording payment', () => {
    it('marks an invoice paid with a method and timestamp', async () => {
      const res = await call('PATCH', `/api/admin/invoices/${firstInvoiceId}/payment`, {
        token: adminToken,
        body: { paymentMethod: 'cash' },
      });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ paymentStatus: 'paid', paymentMethod: 'cash' });
      expect(res.body.paidAt).toEqual(expect.any(String));
    });

    it('refuses to mark the same invoice paid twice', async () => {
      const res = await call('PATCH', `/api/admin/invoices/${firstInvoiceId}/payment`, {
        token: adminToken,
        body: { paymentMethod: 'card' },
      });
      expect(res.status).toBe(409);
    });

    it('rejects an unknown payment method', async () => {
      const res = await call('PATCH', `/api/admin/invoices/${secondInvoiceId}/payment`, {
        token: adminToken,
        body: { paymentMethod: 'crypto' },
      });
      expect(res.status).toBe(400);
    });

    it('does not let another clinic mark the invoice paid', async () => {
      const res = await call('PATCH', `/api/admin/invoices/${secondInvoiceId}/payment`, {
        token: otherAdminToken,
        body: { paymentMethod: 'cash' },
      });
      expect(res.status).toBe(404);
    });
  });

  describe('listing', () => {
    it('filters by payment status', async () => {
      const paid = await call('GET', '/api/admin/invoices?paymentStatus=paid', { token: adminToken });
      expect(paid.status).toBe(200);
      expect(paid.body.map((i: Json) => i.id)).toEqual([firstInvoiceId]);

      const unpaid = await call('GET', '/api/admin/invoices?paymentStatus=unpaid', { token: adminToken });
      expect(unpaid.body.map((i: Json) => i.id)).toEqual([secondInvoiceId]);
    });

    it('filters by a clinic-local date range', async () => {
      const res = await call('GET', `/api/admin/invoices?from=${earningsFrom}&to=${earningsTo}`, {
        token: adminToken,
      });
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(2);
    });

    it('requires both ends of a date range', async () => {
      const res = await call('GET', `/api/admin/invoices?from=${earningsFrom}`, { token: adminToken });
      expect(res.status).toBe(400);
    });
  });

  describe('earnings', () => {
    it('totals collected and outstanding amounts, by day and by doctor', async () => {
      const res = await call('GET', `/api/admin/invoices/earnings?from=${earningsFrom}&to=${earningsTo}`, {
        token: adminToken,
      });
      expect(res.status).toBe(200);
      expect(res.body.collected).toEqual({ count: 1, amount: '1500.00' });
      expect(res.body.outstanding).toEqual({ count: 1, amount: '1750.50' });
      expect(res.body.days).toHaveLength(3);
      expect(res.body.doctors[0]).toMatchObject({ fullName: doctorName, count: 1, amount: '1500.00' });
      expect(res.body.currency).toBe('GBP');
    });

    it('keeps tenants apart', async () => {
      const res = await call('GET', `/api/admin/invoices/earnings?from=${earningsFrom}&to=${earningsTo}`, {
        token: otherAdminToken,
      });
      expect(res.body.collected).toEqual({ count: 0, amount: '0.00' });
      expect(res.body.outstanding).toEqual({ count: 0, amount: '0.00' });
    });

    it('rejects a range over 366 days and an inverted range', async () => {
      const long = await call('GET', '/api/admin/invoices/earnings?from=2026-01-01&to=2027-06-01', {
        token: adminToken,
      });
      expect(long.status).toBe(400);

      const inverted = await call('GET', `/api/admin/invoices/earnings?from=${earningsTo}&to=${earningsFrom}`, {
        token: adminToken,
      });
      expect(inverted.status).toBe(400);
    });
  });

  describe('access and audit', () => {
    it('refuses doctors access to billing', async () => {
      const res = await call('GET', `/api/admin/invoices/billable-bookings?date=${bookingDate}`, {
        token: doctorToken,
      });
      expect(res.status).toBe(403);
    });

    it('writes audit rows for issuing and paying', async () => {
      const rows: { action: string }[] = await dataSource.query(
        'SELECT action FROM audit_logs WHERE clinic_id = ? AND entity_type = ?',
        [clinicId, 'invoice'],
      );
      const actions = rows.map((r) => r.action);
      expect(actions.filter((a) => a === 'invoice.created')).toHaveLength(2);
      expect(actions.filter((a) => a === 'invoice.paid')).toHaveLength(1);
    });
  });
});
