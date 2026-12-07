import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { recordAudit } from '../../common/audit/record-audit';
import type { AuthUser } from '../../common/auth';
import { Clinic, Doctor } from '../../database/entities';
import { findLinkedDoctor } from '../doctors/linked-doctor';
import { UpdateDoctorProfileDto } from './dto/doctor-profile.dto';

@Injectable()
export class DoctorPortalService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Clinic)
    private readonly clinicRepo: Repository<Clinic>,
  ) {}

  async getProfile(user: AuthUser) {
    const linked = await findLinkedDoctor(this.dataSource.manager, user);
    const doctor = await this.dataSource.getRepository(Doctor).findOne({
      where: { id: linked.id, clinicId: user.clinicId! },
      relations: { department: true },
    });
    if (!doctor) throw new NotFoundException('Doctor profile not found');

    const clinic = await this.clinicRepo.findOne({ where: { id: user.clinicId! } });
    if (!clinic) throw new NotFoundException('Clinic not found');

    return this.toView(doctor, clinic);
  }

  async updateProfile(user: AuthUser, dto: UpdateDoctorProfileDto, ipAddress: string | null) {
    const linked = await findLinkedDoctor(this.dataSource.manager, user);

    await this.dataSource.transaction(async (manager) => {
      const doctor = await manager.findOne(Doctor, {
        where: { id: linked.id, clinicId: user.clinicId! },
      });
      if (!doctor) throw new NotFoundException('Doctor profile not found');

      if (dto.education !== undefined) {
        doctor.education = dto.education?.trim() || null;
      }
      if (dto.experienceYears !== undefined) {
        doctor.experienceYears = dto.experienceYears;
      }
      if (dto.bio !== undefined) {
        doctor.bio = dto.bio?.trim() || null;
      }

      await manager.save(doctor);

      await recordAudit(manager, {
        clinicId: user.clinicId!,
        actor: user,
        action: 'doctor.profile_updated',
        entityType: 'doctor',
        entityId: doctor.id,
        metadata: { updatedFields: Object.keys(dto) },
        ipAddress,
      });
    });

    return this.getProfile(user);
  }

  private toView(doctor: Doctor, clinic: Clinic) {
    return {
      id: doctor.id,
      fullName: doctor.fullName,
      slug: doctor.slug,
      specialty: doctor.specialty,
      department: doctor.department ? { id: doctor.department.id, name: doctor.department.name } : null,
      consultationFee: doctor.consultationFee,
      slotDurationMinutes: doctor.slotDurationMinutes,
      education: doctor.education,
      experienceYears: doctor.experienceYears,
      bio: doctor.bio,
      clinic: {
        name: clinic.name,
        slug: clinic.slug,
        currency: clinic.currency,
        timezone: clinic.timezone,
      },
    };
  }
}
