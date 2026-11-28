import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { AuthUser } from '../../common/auth';
import { recordAudit } from '../../common/audit/record-audit';
import { Booking, Clinic, Department, Doctor } from '../../database/entities';
import { BookingStatus } from '../../database/enums';
import { clinicClock } from '../slots/clock';
import { SLOT_STEP_MINUTES } from '../schedules/schedule-rules';
import { CreateDoctorDto, ListDoctorsQueryDto, UpdateDoctorDto } from './dto/doctor.dto';

/** Statuses that still occupy the doctor's time. */
const UPCOMING_STATUSES = [BookingStatus.CONFIRMED, BookingStatus.ARRIVED, BookingStatus.IN_SESSION];

@Injectable()
export class DoctorsService {
  constructor(
    @InjectRepository(Doctor)
    private readonly doctorRepo: Repository<Doctor>,
    @InjectRepository(Department)
    private readonly departmentRepo: Repository<Department>,
    @InjectRepository(Booking)
    private readonly bookingRepo: Repository<Booking>,
    @InjectRepository(Clinic)
    private readonly clinicRepo: Repository<Clinic>,
    private readonly dataSource: DataSource,
  ) {}

  async list(clinicId: string, query: ListDoctorsQueryDto) {
    const qb = this.doctorRepo
      .createQueryBuilder('d')
      .leftJoinAndSelect('d.department', 'department')
      .where('d.clinicId = :clinicId', { clinicId })
      .orderBy('d.fullName', 'ASC');

    const q = query.q?.trim();
    if (q) {
      qb.andWhere('(d.fullName LIKE :q OR d.specialty LIKE :q)', { q: `%${escapeLike(q)}%` });
    }
    if (query.departmentId) {
      qb.andWhere('d.departmentId = :departmentId', { departmentId: query.departmentId });
    }
    if (query.status === 'active') qb.andWhere('d.isActive = :active', { active: true });
    if (query.status === 'inactive') qb.andWhere('d.isActive = :active', { active: false });

    const doctors = await qb.getMany();
    return doctors.map(toDoctorView);
  }

  async get(clinicId: string, id: string) {
    return toDoctorView(await this.findOwned(clinicId, id));
  }

  async create(clinicId: string, dto: CreateDoctorDto, actor: AuthUser, ipAddress?: string) {
    assertSlotDuration(dto.slotDurationMinutes);
    const departmentId = await this.resolveDepartment(clinicId, dto.departmentId);
    const slug = await this.uniqueSlug(clinicId, dto.fullName);

    const id = await this.dataSource.transaction(async (manager) => {
      const doctor = await manager.save(
        manager.create(Doctor, {
          clinicId,
          userId: null,
          departmentId,
          fullName: dto.fullName.trim(),
          slug,
          specialty: dto.specialty.trim(),
          consultationFee: (dto.consultationFee ?? 0).toFixed(2),
          education: dto.education?.trim() || null,
          experienceYears: dto.experienceYears ?? null,
          bio: dto.bio?.trim() || null,
          slotDurationMinutes: dto.slotDurationMinutes ?? 30,
          isActive: true,
        }),
      );

      await recordAudit(manager, {
        clinicId,
        actor,
        action: 'doctor.created',
        entityType: 'doctor',
        entityId: doctor.id,
        metadata: { fullName: doctor.fullName, slug: doctor.slug },
        ipAddress,
      });

      return doctor.id;
    });

    return this.get(clinicId, id);
  }

  async update(clinicId: string, id: string, dto: UpdateDoctorDto, actor: AuthUser, ipAddress?: string) {
    const doctor = await this.findOwned(clinicId, id, false);
    assertSlotDuration(dto.slotDurationMinutes);

    const before = {
      fullName: doctor.fullName,
      specialty: doctor.specialty,
      departmentId: doctor.departmentId,
      consultationFee: doctor.consultationFee,
      slotDurationMinutes: doctor.slotDurationMinutes,
      isActive: doctor.isActive,
    };

    if (dto.fullName !== undefined) doctor.fullName = dto.fullName.trim();
    if (dto.specialty !== undefined) doctor.specialty = dto.specialty.trim();
    if (dto.departmentId !== undefined) {
      doctor.departmentId = await this.resolveDepartment(clinicId, dto.departmentId);
    }
    if (dto.consultationFee !== undefined) doctor.consultationFee = dto.consultationFee.toFixed(2);
    if (dto.education !== undefined) doctor.education = dto.education?.trim() || null;
    if (dto.experienceYears !== undefined) doctor.experienceYears = dto.experienceYears;
    if (dto.bio !== undefined) doctor.bio = dto.bio?.trim() || null;
    if (dto.slotDurationMinutes !== undefined) doctor.slotDurationMinutes = dto.slotDurationMinutes;
    if (dto.isActive !== undefined) doctor.isActive = dto.isActive;

    await this.dataSource.transaction(async (manager) => {
      await manager.save(doctor);
      await recordAudit(manager, {
        clinicId,
        actor,
        action: 'doctor.updated',
        entityType: 'doctor',
        entityId: id,
        metadata: {
          before,
          after: {
            fullName: doctor.fullName,
            specialty: doctor.specialty,
            departmentId: doctor.departmentId,
            consultationFee: doctor.consultationFee,
            slotDurationMinutes: doctor.slotDurationMinutes,
            isActive: doctor.isActive,
          },
        },
        ipAddress,
      });
    });

    return this.get(clinicId, id);
  }

  /** Soft-deletes a doctor. Refused while the doctor has upcoming bookings (nothing is cancelled silently). */
  async remove(clinicId: string, id: string, actor: AuthUser, ipAddress?: string) {
    await this.findOwned(clinicId, id);
    const clinic = await this.clinicRepo.findOneOrFail({ where: { id: clinicId } });
    const today = clinicClock(clinic.timezone, new Date()).date;

    const upcoming = await this.countUpcoming(clinicId, id, today);
    if (upcoming > 0) {
      throw new ConflictException({
        message: `This doctor has ${upcoming} upcoming booking(s). Reschedule or cancel them before removing the doctor.`,
        upcomingBookingsCount: upcoming,
      });
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.softDelete(Doctor, { id, clinicId });
      await recordAudit(manager, {
        clinicId,
        actor,
        action: 'doctor.deleted',
        entityType: 'doctor',
        entityId: id,
        metadata: { upcomingBookingsCount: upcoming },
        ipAddress,
      });
    });

    return { deleted: true, id };
  }

  /**
   * Loads one doctor in the clinic. Pass withDepartment=false before saving changes: a loaded
   * `department` relation would override `departmentId` on save and silently undo the change.
   */
  async findOwned(clinicId: string, id: string, withDepartment = true): Promise<Doctor> {
    const doctor = await this.doctorRepo.findOne({
      where: { id, clinicId },
      relations: { department: withDepartment },
    });
    if (!doctor) {
      throw new NotFoundException('Doctor not found');
    }
    return doctor;
  }

  private async countUpcoming(clinicId: string, doctorId: string, today: string): Promise<number> {
    return this.bookingRepo
      .createQueryBuilder('b')
      .where('b.clinicId = :clinicId', { clinicId })
      .andWhere('b.doctorId = :doctorId', { doctorId })
      .andWhere('b.status IN (:...statuses)', { statuses: UPCOMING_STATUSES })
      .andWhere('b.bookingDate >= :today', { today })
      .getCount();
  }

  private async resolveDepartment(clinicId: string, departmentId: string | null | undefined) {
    if (!departmentId) return null;
    const department = await this.departmentRepo.findOne({ where: { id: departmentId, clinicId } });
    if (!department) {
      throw new BadRequestException('Department not found');
    }
    if (!department.isActive) {
      throw new BadRequestException('This department is inactive');
    }
    return department.id;
  }

  /** Slugs are unique per clinic, including soft-deleted doctors, so check with withDeleted. */
  private async uniqueSlug(clinicId: string, fullName: string): Promise<string> {
    const base = slugify(fullName) || 'doctor';
    let candidate = base;
    let suffix = 2;
    while (
      await this.doctorRepo.findOne({ where: { clinicId, slug: candidate }, withDeleted: true })
    ) {
      candidate = `${base}-${suffix++}`;
    }
    return candidate;
  }
}

function assertSlotDuration(minutes: number | undefined) {
  if (minutes !== undefined && minutes % SLOT_STEP_MINUTES !== 0) {
    throw new BadRequestException(`slotDurationMinutes must be a multiple of ${SLOT_STEP_MINUTES}`);
  }
}

export function toDoctorView(d: Doctor) {
  return {
    id: d.id,
    fullName: d.fullName,
    slug: d.slug,
    specialty: d.specialty,
    departmentId: d.departmentId,
    department: d.department ? { id: d.department.id, name: d.department.name } : null,
    consultationFee: Number(d.consultationFee),
    education: d.education,
    experienceYears: d.experienceYears,
    bio: d.bio,
    slotDurationMinutes: d.slotDurationMinutes,
    isActive: d.isActive,
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
  };
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 90);
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}
