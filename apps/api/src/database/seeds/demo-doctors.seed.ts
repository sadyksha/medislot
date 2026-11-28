import 'dotenv/config';
import AppDataSource from '../data-source';
import { Clinic, Doctor, DoctorSchedule } from '../entities';

/**
 * Interim demo data for the public booking API until the Doctors & Schedules module lands.
 * Creates two doctors with weekly schedules for an existing clinic. Idempotent: a doctor whose
 * slug already exists for the clinic is left untouched.
 *
 * Usage: DEMO_CLINIC_SLUG=city-clinic pnpm --filter @medislot/api seed:demo
 */

interface DemoSchedule {
  days: number[]; // 0 = Sunday .. 6 = Saturday
  start: string;
  end: string;
}

interface DemoDoctor {
  fullName: string;
  slug: string;
  specialty: string;
  consultationFee: string;
  education: string;
  experienceYears: number;
  bio: string;
  slotDurationMinutes: number;
  schedules: DemoSchedule[];
}

const DEMO_DOCTORS: DemoDoctor[] = [
  {
    fullName: 'Dr. Anita Sharma',
    slug: 'dr-anita-sharma',
    specialty: 'General Physician',
    consultationFee: '1500.00',
    education: 'MBBS, MD (Internal Medicine)',
    experienceYears: 12,
    bio: 'Primary care for adults and families, with a focus on preventive health.',
    slotDurationMinutes: 30,
    schedules: [
      { days: [1, 2, 3, 4, 5], start: '09:00:00', end: '13:00:00' },
      { days: [1, 2, 3, 4, 5], start: '14:00:00', end: '17:00:00' },
    ],
  },
  {
    fullName: 'Dr. Ram Thapa',
    slug: 'dr-ram-thapa',
    specialty: 'Cardiologist',
    consultationFee: '2500.00',
    education: 'MBBS, DM (Cardiology)',
    experienceYears: 9,
    bio: 'Heart health consultations, ECG review, and blood pressure management.',
    slotDurationMinutes: 20,
    schedules: [{ days: [1, 3, 5], start: '10:00:00', end: '14:00:00' }],
  },
];

async function seedDemoDoctors() {
  const clinicSlug = (process.env.DEMO_CLINIC_SLUG ?? 'city-clinic').trim().toLowerCase();

  await AppDataSource.initialize();

  try {
    const clinic = await AppDataSource.getRepository(Clinic).findOne({
      where: { slug: clinicSlug },
    });
    if (!clinic) {
      throw new Error(
        `No clinic with slug "${clinicSlug}". Create one through the Super Admin portal first, or set DEMO_CLINIC_SLUG.`,
      );
    }

    const doctorRepo = AppDataSource.getRepository(Doctor);
    const scheduleRepo = AppDataSource.getRepository(DoctorSchedule);

    for (const demo of DEMO_DOCTORS) {
      const existing = await doctorRepo.findOne({
        where: { clinicId: clinic.id, slug: demo.slug },
      });
      if (existing) {
        console.log(`Skipped existing doctor: ${demo.fullName}`);
        continue;
      }

      const doctor = await doctorRepo.save(
        doctorRepo.create({
          clinicId: clinic.id,
          userId: null,
          departmentId: null,
          fullName: demo.fullName,
          slug: demo.slug,
          specialty: demo.specialty,
          consultationFee: demo.consultationFee,
          education: demo.education,
          experienceYears: demo.experienceYears,
          bio: demo.bio,
          slotDurationMinutes: demo.slotDurationMinutes,
          isActive: true,
        }),
      );

      const rows = demo.schedules.flatMap((s) =>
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

      console.log(`Created doctor: ${demo.fullName} (${rows.length} schedule rules)`);
    }
  } finally {
    await AppDataSource.destroy();
  }
}

seedDemoDoctors().catch((err) => {
  console.error('Demo seed failed:', err);
  process.exit(1);
});
