import 'dotenv/config';
import * as bcrypt from 'bcryptjs';
import AppDataSource from '../data-source';
import {
  Booking,
  Clinic,
  Department,
  Doctor,
  DoctorAttendance,
  DoctorSchedule,
  DoctorScheduleOverride,
  Invoice,
  Patient,
  User,
} from '../entities';
import {
  AttendanceStatus,
  BookingSource,
  BookingStatus,
  ClinicStatus,
  PaymentMethod,
  PaymentStatus,
  ScheduleOverrideType,
  UserRole,
} from '../enums';
import { clinicClock, weekdayOf } from '../../modules/slots/clock';
import { shiftDate } from '../../modules/audit/audit-range';
/**
 * Full demo dataset for MediSlot demos and staging Docker.
 * Idempotent: safe to re-run; upserts by stable keys (slug, email, phone, fixed refs).
 *
 *   pnpm --filter @medislot/api seed:demo
 */

const DEMO_PASSWORD = process.env.DEMO_PASSWORD?.trim() || 'DemoPass123!';
const CLINIC_SLUG = (process.env.DEMO_CLINIC_SLUG ?? 'city-clinic').trim().toLowerCase();
const TIMEZONE = 'Europe/London';

/** Harley Street, London — use these for doctor check-in demos. */
const CLINIC_LAT = '51.5205000';
const CLINIC_LNG = '-0.1470000';

interface DemoSchedule {
  days: number[];
  start: string;
  end: string;
}

interface DemoDoctorSpec {
  fullName: string;
  slug: string;
  specialty: string;
  consultationFee: string;
  education: string;
  experienceYears: number;
  bio: string;
  slotDurationMinutes: number;
  department: string;
  email: string;
  schedules: DemoSchedule[];
}

const DEPARTMENTS = [
  {
    name: 'General Practice',
    description: 'NHS-style primary care and routine consultations',
  },
  {
    name: 'Cardiology',
    description: 'Heart health, ECG review, and blood-pressure clinics',
  },
] as const;

const DOCTORS: DemoDoctorSpec[] = [
  {
    fullName: 'Dr. Emily Watson',
    slug: 'dr-emily-watson',
    specialty: 'General Practitioner',
    consultationFee: '65.00',
    education: 'MBBS, MRCGP (London)',
    experienceYears: 14,
    bio: 'GP for adults and families, with a focus on preventive care and long-term conditions.',
    slotDurationMinutes: 30,
    department: 'General Practice',
    email: 'emily@city-clinic.demo',
    schedules: [
      { days: [1, 2, 3, 4, 5], start: '09:00:00', end: '13:00:00' },
      { days: [1, 2, 3, 4, 5], start: '14:00:00', end: '17:00:00' },
    ],
  },
  {
    fullName: 'Dr. James Patel',
    slug: 'dr-james-patel',
    specialty: 'Consultant Cardiologist',
    consultationFee: '180.00',
    education: 'MBBS, FRCP (Cardiology)',
    experienceYears: 11,
    bio: 'Private cardiology consultations, ECG interpretation, and hypertension clinics.',
    slotDurationMinutes: 20,
    department: 'Cardiology',
    email: 'james@city-clinic.demo',
    schedules: [{ days: [1, 3, 5], start: '10:00:00', end: '14:00:00' }],
  },
];

const PATIENTS = [
  {
    fullName: 'Sarah Thompson',
    phone: '+447700900001',
    email: 'sarah.thompson@example.com',
    notes: 'Prefers morning slots',
  },
  {
    fullName: 'James O\'Brien',
    phone: '+447700900002',
    email: 'james.obrien@example.com',
    notes: null,
  },
  {
    fullName: 'Priya Shah',
    phone: '+447700900003',
    email: 'priya.shah@example.com',
    notes: 'Walk-in friendly',
  },
  {
    fullName: 'Oliver Bennett',
    phone: '+447700900004',
    email: null,
    notes: 'No email on file',
  },
] as const;

function walkDate(isoDate: string, direction: 1 | -1, allowedDays: number[]): string {
  let cursor = isoDate;
  for (let i = 0; i < 14; i++) {
    if (allowedDays.includes(weekdayOf(cursor))) return cursor;
    cursor = shiftDate(cursor, direction);
  }
  return isoDate;
}

async function upsertUser(input: {
  email: string;
  fullName: string;
  role: UserRole;
  clinicId: string | null;
  password: string;
}): Promise<User> {
  const repo = AppDataSource.getRepository(User);
  const email = input.email.trim().toLowerCase();
  const passwordHash = await bcrypt.hash(input.password, 10);
  let user = await repo.findOne({ where: { email } });
  if (user) {
    user.fullName = input.fullName;
    user.passwordHash = passwordHash;
    user.role = input.role;
    user.clinicId = input.clinicId;
    user.isActive = true;
    return repo.save(user);
  }
  return repo.save(
    repo.create({
      email,
      fullName: input.fullName,
      passwordHash,
      role: input.role,
      clinicId: input.clinicId,
      isActive: true,
    }),
  );
}

async function seedDemo() {
  await AppDataSource.initialize();

  try {
    if (process.env.DB_SYNCHRONIZE === 'true') {
      await AppDataSource.synchronize();
    }

    const clinicRepo = AppDataSource.getRepository(Clinic);
    const deptRepo = AppDataSource.getRepository(Department);
    const doctorRepo = AppDataSource.getRepository(Doctor);
    const scheduleRepo = AppDataSource.getRepository(DoctorSchedule);
    const overrideRepo = AppDataSource.getRepository(DoctorScheduleOverride);
    const patientRepo = AppDataSource.getRepository(Patient);
    const bookingRepo = AppDataSource.getRepository(Booking);
    const invoiceRepo = AppDataSource.getRepository(Invoice);
    const attendanceRepo = AppDataSource.getRepository(DoctorAttendance);

    // --- Primary demo clinic (active, geofenced) ---
    let clinic = await clinicRepo.findOne({ where: { slug: CLINIC_SLUG } });
    if (!clinic) {
      clinic = clinicRepo.create({
        name: 'City Health Clinic',
        slug: CLINIC_SLUG,
        status: ClinicStatus.ACTIVE,
        address: '42 Harley Street, London W1G 9PR',
        phone: '+442079460123',
        timezone: TIMEZONE,
        workingDays: [1, 2, 3, 4, 5],
        currency: 'GBP',
        latitude: CLINIC_LAT,
        longitude: CLINIC_LNG,
        attendanceRadiusMeters: 200,
        themePrimaryColor: '#005EB8',
        themeAccentColor: '#E8F1F8',
      });
    } else {
      clinic.name = 'City Health Clinic';
      clinic.status = ClinicStatus.ACTIVE;
      clinic.address = '42 Harley Street, London W1G 9PR';
      clinic.phone = '+442079460123';
      clinic.timezone = TIMEZONE;
      clinic.workingDays = [1, 2, 3, 4, 5];
      clinic.currency = 'GBP';
      clinic.latitude = CLINIC_LAT;
      clinic.longitude = CLINIC_LNG;
      clinic.attendanceRadiusMeters = 200;
      clinic.themePrimaryColor = '#005EB8';
      clinic.themeAccentColor = '#E8F1F8';
      clinic.deletedAt = null;
    }
    clinic = await clinicRepo.save(clinic);
    console.log(`Clinic ready: ${clinic.name} (/${clinic.slug})`);

    // Drop previous non-UK demo fixtures if this DB was seeded earlier
    for (const obsoleteSlug of ['valley-care', 'blocked-sample']) {
      const obsolete = await clinicRepo.findOne({ where: { slug: obsoleteSlug } });
      if (obsolete && !obsolete.deletedAt) {
        await clinicRepo.softRemove(obsolete);
      }
    }
    for (const obsoleteDoctorSlug of ['dr-anita-sharma', 'dr-ram-thapa']) {
      const obsoleteDoctor = await doctorRepo.findOne({
        where: { clinicId: clinic.id, slug: obsoleteDoctorSlug },
      });
      if (obsoleteDoctor && !obsoleteDoctor.deletedAt) {
        obsoleteDoctor.isActive = false;
        await doctorRepo.softRemove(obsoleteDoctor);
      }
    }

    // Extra clinics for Super Admin directory demo
    for (const extra of [
      {
        name: 'Edinburgh Wellness Centre',
        slug: 'edinburgh-wellness',
        status: ClinicStatus.DEMO,
        address: '18 Queen Street, Edinburgh EH2 1JX',
      },
      {
        name: 'Manchester Road Clinic',
        slug: 'manchester-road',
        status: ClinicStatus.BLOCKED,
        address: '7 Deansgate, Manchester M3 2BQ',
      },
    ] as const) {
      let row = await clinicRepo.findOne({ where: { slug: extra.slug } });
      if (!row) {
        row = clinicRepo.create({
          name: extra.name,
          slug: extra.slug,
          status: extra.status,
          address: extra.address,
          phone: null,
          timezone: TIMEZONE,
          workingDays: [1, 2, 3, 4, 5],
          currency: 'GBP',
          latitude: CLINIC_LAT,
          longitude: CLINIC_LNG,
          attendanceRadiusMeters: 150,
          themePrimaryColor: null,
          themeAccentColor: null,
        });
      } else {
        row.name = extra.name;
        row.status = extra.status;
        row.address = extra.address;
        row.deletedAt = null;
      }
      await clinicRepo.save(row);
      console.log(`Extra clinic ready: ${extra.name} [${extra.status}]`);
    }

    const admin = await upsertUser({
      email: 'admin@city-clinic.demo',
      fullName: 'Claire Hughes',
      role: UserRole.CLINIC_ADMIN,
      clinicId: clinic.id,
      password: DEMO_PASSWORD,
    });
    console.log(`Clinic admin ready: ${admin.email}`);

    // Departments
    const departmentByName = new Map<string, Department>();
    for (const dept of DEPARTMENTS) {
      let row = await deptRepo.findOne({
        where: { clinicId: clinic.id, name: dept.name },
      });
      if (!row) {
        row = await deptRepo.save(
          deptRepo.create({
            clinicId: clinic.id,
            name: dept.name,
            description: dept.description,
            isActive: true,
          }),
        );
      } else {
        row.description = dept.description;
        row.isActive = true;
        row = await deptRepo.save(row);
      }
      departmentByName.set(dept.name, row);
    }

    // Doctors + logins + weekly schedules
    const doctorBySlug = new Map<string, Doctor>();
    for (const spec of DOCTORS) {
      const doctorUser = await upsertUser({
        email: spec.email,
        fullName: spec.fullName,
        role: UserRole.DOCTOR,
        clinicId: clinic.id,
        password: DEMO_PASSWORD,
      });

      let doctor = await doctorRepo.findOne({
        where: { clinicId: clinic.id, slug: spec.slug },
      });
      if (!doctor) {
        doctor = doctorRepo.create({
          clinicId: clinic.id,
          userId: doctorUser.id,
          departmentId: departmentByName.get(spec.department)?.id ?? null,
          fullName: spec.fullName,
          slug: spec.slug,
          specialty: spec.specialty,
          consultationFee: spec.consultationFee,
          education: spec.education,
          experienceYears: spec.experienceYears,
          bio: spec.bio,
          slotDurationMinutes: spec.slotDurationMinutes,
          isActive: true,
        });
      } else {
        doctor.userId = doctorUser.id;
        doctor.departmentId = departmentByName.get(spec.department)?.id ?? null;
        doctor.fullName = spec.fullName;
        doctor.specialty = spec.specialty;
        doctor.consultationFee = spec.consultationFee;
        doctor.education = spec.education;
        doctor.experienceYears = spec.experienceYears;
        doctor.bio = spec.bio;
        doctor.slotDurationMinutes = spec.slotDurationMinutes;
        doctor.isActive = true;
        doctor.deletedAt = null;
      }
      doctor = await doctorRepo.save(doctor);
      doctorBySlug.set(spec.slug, doctor);

      const existingSchedules = await scheduleRepo.count({
        where: { clinicId: clinic.id, doctorId: doctor.id },
      });
      if (existingSchedules === 0) {
        const rows = spec.schedules.flatMap((s) =>
          s.days.map((day) =>
            scheduleRepo.create({
              clinicId: clinic.id,
              doctorId: doctor.id,
              dayOfWeek: day,
              startTime: s.start,
              endTime: s.end,
              slotDurationMinutes: null,
              isActive: true,
            }),
          ),
        );
        await scheduleRepo.save(rows);
        console.log(`Created schedules for ${spec.fullName} (${rows.length} rules)`);
      } else {
        console.log(`Schedules already present for ${spec.fullName}`);
      }
    }

    const emily = doctorBySlug.get('dr-emily-watson')!;
    const james = doctorBySlug.get('dr-james-patel')!;

    // One day-off override next week (calendar / scheduling demo)
    const { date: todayLocal } = clinicClock(TIMEZONE, new Date());
    const overrideDate = walkDate(shiftDate(todayLocal, 7), 1, [1, 2, 3, 4, 5]);
    const existingOverride = await overrideRepo.findOne({
      where: {
        clinicId: clinic.id,
        doctorId: emily.id,
        overrideDate,
        type: ScheduleOverrideType.DAY_OFF,
      },
    });
    if (!existingOverride) {
      await overrideRepo.save(
        overrideRepo.create({
          clinicId: clinic.id,
          doctorId: emily.id,
          overrideDate,
          type: ScheduleOverrideType.DAY_OFF,
          startTime: null,
          endTime: null,
          reason: 'Annual leave (demo)',
          createdByUserId: admin.id,
        }),
      );
      console.log(`Day-off override for Dr. Emily on ${overrideDate}`);
    }

    // Patients
    const patientByPhone = new Map<string, Patient>();
    for (const p of PATIENTS) {
      let patient = await patientRepo.findOne({
        where: { clinicId: clinic.id, phone: p.phone },
      });
      if (!patient) {
        patient = await patientRepo.save(
          patientRepo.create({
            clinicId: clinic.id,
            fullName: p.fullName,
            phone: p.phone,
            email: p.email,
            notes: p.notes,
          }),
        );
      } else {
        patient.fullName = p.fullName;
        patient.email = p.email;
        patient.notes = p.notes;
        patient.deletedAt = null;
        patient = await patientRepo.save(patient);
      }
      patientByPhone.set(p.phone, patient);
    }

    const emilyDays = [1, 2, 3, 4, 5];
    const jamesDays = [1, 3, 5];
    const pastEmily = walkDate(shiftDate(todayLocal, -2), -1, emilyDays);
    const pastJames = walkDate(shiftDate(todayLocal, -1), -1, jamesDays);
    const todayEmily = walkDate(todayLocal, 1, emilyDays);
    const todayJames = walkDate(todayLocal, 1, jamesDays);
    const futureEmily = walkDate(shiftDate(todayLocal, 2), 1, emilyDays);
    const futureJames = walkDate(shiftDate(todayLocal, 3), 1, jamesDays);

    type DemoBooking = {
      reference: string;
      doctor: Doctor;
      patientPhone: string;
      date: string;
      start: string;
      end: string;
      status: BookingStatus;
      source: BookingSource;
      invoice?: { sequence: number; paid: boolean; method?: PaymentMethod };
    };

    const demoBookings: DemoBooking[] = [
      {
        reference: `MS-DEMO-0001`,
        doctor: emily,
        patientPhone: '+447700900001',
        date: pastEmily,
        start: '09:00:00',
        end: '09:30:00',
        status: BookingStatus.COMPLETED,
        source: BookingSource.PUBLIC,
        invoice: { sequence: 1, paid: true, method: PaymentMethod.CARD },
      },
      {
        reference: `MS-DEMO-0002`,
        doctor: james,
        patientPhone: '+447700900002',
        date: pastJames,
        start: '10:00:00',
        end: '10:20:00',
        status: BookingStatus.COMPLETED,
        source: BookingSource.ADMIN,
        invoice: { sequence: 2, paid: false },
      },
      {
        reference: `MS-DEMO-0003`,
        doctor: emily,
        patientPhone: '+447700900003',
        date: todayEmily,
        start: '10:00:00',
        end: '10:30:00',
        status: BookingStatus.CONFIRMED,
        source: BookingSource.PUBLIC,
      },
      {
        reference: `MS-DEMO-0004`,
        doctor: emily,
        patientPhone: '+447700900004',
        date: todayEmily,
        start: '10:30:00',
        end: '11:00:00',
        status: BookingStatus.ARRIVED,
        source: BookingSource.WALK_IN,
      },
      {
        reference: `MS-DEMO-0005`,
        doctor: james,
        patientPhone: '+447700900001',
        date: todayJames,
        start: '11:00:00',
        end: '11:20:00',
        status: BookingStatus.IN_SESSION,
        source: BookingSource.PUBLIC,
      },
      {
        reference: `MS-DEMO-0006`,
        doctor: emily,
        patientPhone: '+447700900002',
        date: futureEmily,
        start: '14:00:00',
        end: '14:30:00',
        status: BookingStatus.CONFIRMED,
        source: BookingSource.PUBLIC,
      },
      {
        reference: `MS-DEMO-0007`,
        doctor: james,
        patientPhone: '+447700900003',
        date: futureJames,
        start: '11:20:00',
        end: '11:40:00',
        status: BookingStatus.CONFIRMED,
        source: BookingSource.AI_ASSISTANT,
      },
      {
        reference: `MS-DEMO-0008`,
        doctor: emily,
        patientPhone: '+447700900004',
        date: pastEmily,
        start: '15:00:00',
        end: '15:30:00',
        status: BookingStatus.CANCELLED,
        source: BookingSource.PUBLIC,
      },
    ];

    for (const item of demoBookings) {
      const patient = patientByPhone.get(item.patientPhone)!;
      let booking = await bookingRepo.findOne({
        where: { bookingReference: item.reference },
      });
      if (!booking) {
        booking = bookingRepo.create({
          clinicId: clinic.id,
          doctorId: item.doctor.id,
          patientId: patient.id,
          bookingReference: item.reference,
          bookingDate: item.date,
          startTime: item.start,
          endTime: item.end,
          status: item.status,
          source: item.source,
          visitNotes: item.status === BookingStatus.COMPLETED ? 'Demo completed visit' : null,
          cancellationReason:
            item.status === BookingStatus.CANCELLED ? 'Patient cancelled (demo)' : null,
          cancelledAt: item.status === BookingStatus.CANCELLED ? new Date() : null,
          createdByUserId:
            item.source === BookingSource.ADMIN || item.source === BookingSource.WALK_IN
              ? admin.id
              : null,
          idempotencyKey: `demo:${item.reference}`,
        });
      } else {
        booking.clinicId = clinic.id;
        booking.doctorId = item.doctor.id;
        booking.patientId = patient.id;
        booking.bookingDate = item.date;
        booking.startTime = item.start;
        booking.endTime = item.end;
        booking.status = item.status;
        booking.source = item.source;
        booking.visitNotes =
          item.status === BookingStatus.COMPLETED ? 'Demo completed visit' : booking.visitNotes;
        booking.cancellationReason =
          item.status === BookingStatus.CANCELLED
            ? 'Patient cancelled (demo)'
            : booking.cancellationReason;
        booking.cancelledAt =
          item.status === BookingStatus.CANCELLED ? booking.cancelledAt ?? new Date() : null;
      }
      booking = await bookingRepo.save(booking);

      if (item.invoice) {
        // Stable demo invoice numbers so docs can reference them: INV-DEMO-0001
        const stableNumber = `INV-DEMO-${String(item.invoice.sequence).padStart(4, '0')}`;
        let invoice = await invoiceRepo.findOne({
          where: { bookingId: booking.id },
        });
        const fee = item.doctor.consultationFee;
        if (!invoice) {
          invoice = invoiceRepo.create({
            clinicId: clinic.id,
            bookingId: booking.id,
            doctorId: item.doctor.id,
            patientId: patient.id,
            invoiceNumber: stableNumber,
            consultationFee: fee,
            additionalCharges: '0.00',
            additionalChargesNote: null,
            totalAmount: fee,
            currency: clinic.currency,
            paymentStatus: item.invoice.paid ? PaymentStatus.PAID : PaymentStatus.UNPAID,
            paymentMethod: item.invoice.paid ? (item.invoice.method ?? PaymentMethod.CASH) : null,
            paidAt: item.invoice.paid ? new Date() : null,
            issuedByUserId: admin.id,
          });
        } else {
          invoice.invoiceNumber = stableNumber;
          invoice.consultationFee = fee;
          invoice.totalAmount = fee;
          invoice.currency = clinic.currency;
          invoice.paymentStatus = item.invoice.paid
            ? PaymentStatus.PAID
            : PaymentStatus.UNPAID;
          invoice.paymentMethod = item.invoice.paid
            ? (item.invoice.method ?? PaymentMethod.CASH)
            : null;
          invoice.paidAt = item.invoice.paid ? invoice.paidAt ?? new Date() : null;
        }
        await invoiceRepo.save(invoice);
      }
    }
    console.log(`Demo bookings ready (${demoBookings.length})`);

    // Today's attendance for both doctors (geofence-verified at clinic coords)
    for (const doctor of [emily, james]) {
      const attendanceDate = walkDate(
        todayLocal,
        1,
        doctor === emily ? emilyDays : jamesDays,
      );
      let row = await attendanceRepo.findOne({
        where: { doctorId: doctor.id, attendanceDate },
      });
      const checkInAt = new Date(`${attendanceDate}T09:15:00.000Z`); // ~09:15 London (GMT)
      if (!row) {
        row = attendanceRepo.create({
          clinicId: clinic.id,
          doctorId: doctor.id,
          attendanceDate,
          checkInAt,
          checkOutAt: null,
          checkInLat: CLINIC_LAT,
          checkInLng: CLINIC_LNG,
          checkInDistanceMeters: 12,
          checkOutLat: null,
          checkOutLng: null,
          checkOutDistanceMeters: null,
          geofenceVerified: true,
          status: AttendanceStatus.PRESENT,
          isManualOverride: false,
          overrideReason: null,
          overriddenByUserId: null,
        });
      } else {
        row.checkInAt = row.checkInAt ?? checkInAt;
        row.checkInLat = CLINIC_LAT;
        row.checkInLng = CLINIC_LNG;
        row.checkInDistanceMeters = 12;
        row.geofenceVerified = true;
        row.status = AttendanceStatus.PRESENT;
      }
      await attendanceRepo.save(row);
    }
    console.log('Demo attendance ready');

    console.log('\n========== MediSlot demo ready ==========');
    console.log(`Public booking:  /${CLINIC_SLUG}/book`);
    console.log(`Manage booking:  /${CLINIC_SLUG}/manage  (try MS-DEMO-0003)`);
    console.log(`Super Admin:     ${process.env.SUPER_ADMIN_EMAIL ?? 'superadmin@medislot.com'}`);
    console.log(`Clinic Admin:    admin@city-clinic.demo / ${DEMO_PASSWORD}`);
    console.log(`Doctor (Emily):  emily@city-clinic.demo / ${DEMO_PASSWORD}`);
    console.log(`Doctor (James):  james@city-clinic.demo / ${DEMO_PASSWORD}`);
    console.log(`Geofence coords: ${CLINIC_LAT}, ${CLINIC_LNG} (Harley Street, London)`);
    console.log('=========================================');
  } finally {
    await AppDataSource.destroy();
  }
}

seedDemo().catch((err) => {
  console.error('Demo seed failed:', err);
  process.exit(1);
});
