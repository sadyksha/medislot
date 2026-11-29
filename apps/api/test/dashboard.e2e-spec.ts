import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { Booking, Clinic, Doctor, Invoice, Patient, User } from '../src/database/entities';
import {
  BookingSource,
  BookingStatus,
  ClinicStatus,
  PaymentMethod,
  PaymentStatus,
  UserRole,
} from '../src/database/enums';

const PASSWORD = 'TestPass123!';
type Json = Record<string, any>;

describe('Dashboard & Reporting (e2e)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let dataSource: DataSource;

  const prefix = `dash-${randomUUID().slice(0, 8)}`;
  const today = new Date().toISOString().slice(0, 10);
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  let clinicAId: string;
  let clinicBId: string;
  let adminAToken: string;

  async function call(method: string, path: string, token: string) {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}` },
    });
    const text = await res.text();
    let body: Json = {};
    try {
      body = text ? (JSON.parse(text) as Json) : {};
    } catch {
      body = {};
    }
    return { status: res.status, text, body, contentType: res.headers.get('content-type') ?? '' };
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
        name: `Dash A ${prefix}`,
        slug: `${prefix}-a`,
        status: ClinicStatus.ACTIVE,
        timezone: 'UTC',
        workingDays: [0, 1, 2, 3, 4, 5, 6],
        currency: 'GBP',
      }),
    );
    const clinicB = await clinicRepo.save(
      clinicRepo.create({
        name: `Dash B ${prefix}`,
        slug: `${prefix}-b`,
        status: ClinicStatus.ACTIVE,
        timezone: 'UTC',
        workingDays: [0, 1, 2, 3, 4, 5, 6],
        currency: 'GBP',
      }),
    );
    clinicAId = clinicA.id;
    clinicBId = clinicB.id;

    const userRepo = dataSource.getRepository(User);
    const hash = await bcrypt.hash(PASSWORD, 4);
    await userRepo.save(
      userRepo.create({
        clinicId: clinicAId,
        fullName: 'Dash Admin A',
        email: `${prefix}-a@test.local`,
        passwordHash: hash,
        role: UserRole.CLINIC_ADMIN,
        isActive: true,
      }),
    );

    const doctorRepo = dataSource.getRepository(Doctor);
    const docA = await doctorRepo.save(
      doctorRepo.create({
        clinicId: clinicAId,
        fullName: 'Dr Dash A',
        slug: `dr-a-${prefix}`,
        specialty: 'General',
        consultationFee: '50.00',
        slotDurationMinutes: 30,
        isActive: true,
      }),
    );
    const docB = await doctorRepo.save(
      doctorRepo.create({
        clinicId: clinicBId,
        fullName: 'Dr Secret B',
        slug: `dr-b-${prefix}`,
        specialty: 'General',
        consultationFee: '999.00',
        slotDurationMinutes: 30,
        isActive: true,
      }),
    );

    const patientRepo = dataSource.getRepository(Patient);
    const patA = await patientRepo.save(
      patientRepo.create({
        clinicId: clinicAId,
        fullName: 'Patient A',
        phone: '+447700900001',
        email: `${prefix}-p1@test.local`,
      }),
    );
    const patB = await patientRepo.save(
      patientRepo.create({
        clinicId: clinicBId,
        fullName: 'Patient Secret B',
        phone: '+447700900002',
        email: `${prefix}-p2@test.local`,
      }),
    );

    const bookingRepo = dataSource.getRepository(Booking);
    const bTodayCompleted = await bookingRepo.save(
      bookingRepo.create({
        clinicId: clinicAId,
        doctorId: docA.id,
        patientId: patA.id,
        bookingReference: `MS-DA1-${randomUUID().slice(0, 6).toUpperCase()}`,
        bookingDate: today,
        startTime: '09:00:00',
        endTime: '09:30:00',
        status: BookingStatus.COMPLETED,
        source: BookingSource.PUBLIC,
      }),
    );
    await bookingRepo.save(
      bookingRepo.create({
        clinicId: clinicAId,
        doctorId: docA.id,
        patientId: patA.id,
        bookingReference: `MS-DA2-${randomUUID().slice(0, 6).toUpperCase()}`,
        bookingDate: tomorrow,
        startTime: '10:00:00',
        endTime: '10:30:00',
        status: BookingStatus.CONFIRMED,
        source: BookingSource.ADMIN,
      }),
    );
    const bOtherClinic = await bookingRepo.save(
      bookingRepo.create({
        clinicId: clinicBId,
        doctorId: docB.id,
        patientId: patB.id,
        bookingReference: `MS-DB1-${randomUUID().slice(0, 6).toUpperCase()}`,
        bookingDate: today,
        startTime: '09:00:00',
        endTime: '09:30:00',
        status: BookingStatus.COMPLETED,
        source: BookingSource.PUBLIC,
      }),
    );

    const invoiceRepo = dataSource.getRepository(Invoice);
    await invoiceRepo.save(
      invoiceRepo.create({
        clinicId: clinicAId,
        bookingId: bTodayCompleted.id,
        doctorId: docA.id,
        patientId: patA.id,
        invoiceNumber: `INV-DA-${randomUUID().slice(0, 6).toUpperCase()}`,
        consultationFee: '50.00',
        additionalCharges: '10.00',
        totalAmount: '60.00',
        currency: 'GBP',
        paymentStatus: PaymentStatus.PAID,
        paymentMethod: PaymentMethod.CARD,
        paidAt: new Date(),
      }),
    );
    await invoiceRepo.save(
      invoiceRepo.create({
        clinicId: clinicBId,
        bookingId: bOtherClinic.id,
        doctorId: docB.id,
        patientId: patB.id,
        invoiceNumber: `INV-DB-${randomUUID().slice(0, 6).toUpperCase()}`,
        consultationFee: '999.00',
        additionalCharges: '0.00',
        totalAmount: '999.00',
        currency: 'GBP',
        paymentStatus: PaymentStatus.PAID,
        paymentMethod: PaymentMethod.CASH,
        paidAt: new Date(),
      }),
    );

    const loginRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `${prefix}-a@test.local`, password: PASSWORD }),
    });
    const loginBody = (await loginRes.json()) as Json;
    adminAToken = loginBody.accessToken;
  });

  afterAll(async () => {
    if (dataSource) {
      const ids = [clinicAId, clinicBId].filter(Boolean);
      if (ids.length) {
        const c = ids.map(() => '?').join(',');
        await dataSource.query(`DELETE FROM audit_logs WHERE clinic_id IN (${c})`, ids);
        await dataSource.query(`DELETE FROM invoices WHERE clinic_id IN (${c})`, ids);
        await dataSource.query(`DELETE FROM bookings WHERE clinic_id IN (${c})`, ids);
        await dataSource.query(`DELETE FROM patients WHERE clinic_id IN (${c})`, ids);
        await dataSource.query(`DELETE FROM doctors WHERE clinic_id IN (${c})`, ids);
      }
      await dataSource.query('DELETE FROM refresh_tokens WHERE user_id IN (SELECT id FROM users WHERE email LIKE ?)', [`${prefix}%`]);
      await dataSource.query('DELETE FROM users WHERE email LIKE ?', [`${prefix}%`]);
      await dataSource.query('DELETE FROM clinics WHERE slug LIKE ?', [`${prefix}%`]);
    }
    if (app) await app.close();
  });

  it('returns today counts, earnings, 7-day trend, doctor workload, and upcoming appointments isolated to clinic A', async () => {
    const res = await call('GET', `/admin/dashboard?date=${today}`, adminAToken);
    expect(res.status).toBe(200);
    expect(res.body.date).toBe(today);
    expect(res.body.currency).toBe('GBP');
    expect(res.body.today.totalBookings).toBe(1);
    expect(res.body.today.completed).toBe(1);
    expect(res.body.today.earningsPaid).toBe(60);
    expect(res.body.weeklyTrend).toHaveLength(7);
    expect(res.body.doctorWorkload).toHaveLength(1);
    expect(res.body.doctorWorkload[0].fullName).toBe('Dr Dash A');
    expect(res.body.doctorWorkload[0].weeklyRevenue).toBe(60);
    expect(res.body.upcomingAppointments.length).toBeGreaterThanOrEqual(2);
    expect(res.text).not.toContain('Dr Secret B');
    expect(res.text).not.toContain('Patient Secret B');
  });

  it('exports a CSV summary for the requested range and rejects invalid ranges', async () => {
    const csvRes = await call('GET', `/admin/dashboard/export?from=${today}&to=${today}`, adminAToken);
    expect(csvRes.status).toBe(200);
    expect(csvRes.contentType).toContain('text/csv');
    expect(csvRes.text).toContain('Date,Total Bookings,Completed,Cancelled,No-Show,Revenue (GBP)');
    expect(csvRes.text).toContain(`${today},1,1,0,0,60.00`);

    const bad = await call('GET', `/admin/dashboard/export?from=${tomorrow}&to=${today}`, adminAToken);
    expect(bad.status).toBe(400);
  });
});
