import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { DataSource, Repository } from 'typeorm';
import { AuthUser } from '../../common/auth';
import { AuditLog, Booking, Clinic, Doctor, User } from '../../database/entities';
import { ClinicStatus, UserRole } from '../../database/enums';
import { CreateClinicDto } from './dto/create-clinic.dto';
import { UpdateClinicStatusDto } from './dto/update-clinic-status.dto';

@Injectable()
export class SuperAdminService {
  constructor(
    @InjectRepository(Clinic)
    private readonly clinicRepo: Repository<Clinic>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(Doctor)
    private readonly doctorRepo: Repository<Doctor>,
    @InjectRepository(Booking)
    private readonly bookingRepo: Repository<Booking>,
    @InjectRepository(AuditLog)
    private readonly auditRepo: Repository<AuditLog>,
    private readonly dataSource: DataSource,
  ) {}

  async listClinics() {
    const clinics = await this.clinicRepo.find({
      order: { createdAt: 'DESC' },
    });

    const [doctorCounts, bookingCounts] = await Promise.all([
      this.doctorRepo
        .createQueryBuilder('d')
        .select('d.clinic_id', 'clinicId')
        .addSelect('COUNT(d.id)', 'count')
        .groupBy('d.clinic_id')
        .getRawMany<{ clinicId: string; count: string }>(),
      this.bookingRepo
        .createQueryBuilder('b')
        .select('b.clinic_id', 'clinicId')
        .addSelect('COUNT(b.id)', 'count')
        .groupBy('b.clinic_id')
        .getRawMany<{ clinicId: string; count: string }>(),
    ]);

    const doctorMap = new Map(doctorCounts.map((r) => [r.clinicId, Number(r.count)]));
    const bookingMap = new Map(bookingCounts.map((r) => [r.clinicId, Number(r.count)]));

    return clinics.map((c) => ({
      ...c,
      metrics: {
        doctorsCount: doctorMap.get(c.id) ?? 0,
        bookingsCount: bookingMap.get(c.id) ?? 0,
      },
    }));
  }

  async createClinic(dto: CreateClinicDto, actor: AuthUser) {
    const slug = dto.slug.trim().toLowerCase();
    const adminEmail = dto.adminEmail.trim().toLowerCase();

    const [existingSlug, existingUser] = await Promise.all([
      this.clinicRepo.findOne({ where: { slug }, withDeleted: true }),
      this.userRepo.findOne({ where: { email: adminEmail } }),
    ]);

    if (existingSlug) {
      throw new ConflictException(`Clinic slug "${slug}" is already in use`);
    }
    if (existingUser) {
      throw new ConflictException(`Email "${adminEmail}" is already registered`);
    }

    const passwordHash = await bcrypt.hash(dto.adminPassword, 10);

    return this.dataSource.transaction(async (manager) => {
      const clinic = manager.create(Clinic, {
        name: dto.name.trim(),
        slug,
        status: dto.status ?? ClinicStatus.DEMO,
        address: dto.address?.trim() ?? null,
        phone: dto.phone?.trim() ?? null,
        timezone: dto.timezone?.trim() || 'UTC',
        workingDays: dto.workingDays ?? [1, 2, 3, 4, 5],
        currency: dto.currency?.trim().toUpperCase() || 'GBP',
      });
      await manager.save(clinic);

      const adminUser = manager.create(User, {
        clinicId: clinic.id,
        fullName: dto.adminName.trim(),
        email: adminEmail,
        passwordHash,
        role: UserRole.CLINIC_ADMIN,
        isActive: true,
      });
      await manager.save(adminUser);

      const audit = manager.create(AuditLog, {
        clinicId: clinic.id,
        actorUserId: actor.id,
        actorRole: actor.role,
        action: 'clinic.created',
        entityType: 'clinic',
        entityId: clinic.id,
        metadata: { slug: clinic.slug, adminEmail },
      });
      await manager.save(audit);

      return {
        clinic,
        admin: {
          id: adminUser.id,
          fullName: adminUser.fullName,
          email: adminUser.email,
          role: adminUser.role,
        },
      };
    });
  }

  async updateClinicStatus(id: string, dto: UpdateClinicStatusDto, actor: AuthUser) {
    const clinic = await this.clinicRepo.findOne({ where: { id } });
    if (!clinic) {
      throw new NotFoundException('Clinic not found');
    }

    const previousStatus = clinic.status;
    clinic.status = dto.status;
    await this.clinicRepo.save(clinic);

    await this.auditRepo.save(
      this.auditRepo.create({
        clinicId: clinic.id,
        actorUserId: actor.id,
        actorRole: actor.role,
        action: 'clinic.status_updated',
        entityType: 'clinic',
        entityId: clinic.id,
        metadata: { previousStatus, status: dto.status },
      }),
    );

    return clinic;
  }

  async deleteClinic(id: string, actor: AuthUser) {
    const clinic = await this.clinicRepo.findOne({ where: { id } });
    if (!clinic) {
      throw new NotFoundException('Clinic not found');
    }

    await this.clinicRepo.softDelete(id);

    await this.auditRepo.save(
      this.auditRepo.create({
        clinicId: clinic.id,
        actorUserId: actor.id,
        actorRole: actor.role,
        action: 'clinic.deleted',
        entityType: 'clinic',
        entityId: clinic.id,
        metadata: { slug: clinic.slug },
      }),
    );

    return { deleted: true, id };
  }
}
