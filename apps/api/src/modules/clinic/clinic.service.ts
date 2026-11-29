import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuthUser } from '../../common/auth';
import { AuditLog, Clinic } from '../../database/entities';
import { UpdateClinicSettingsDto } from './dto/update-clinic-settings.dto';

@Injectable()
export class ClinicService {
  constructor(
    @InjectRepository(Clinic)
    private readonly clinicRepo: Repository<Clinic>,
    @InjectRepository(AuditLog)
    private readonly auditRepo: Repository<AuditLog>,
  ) {}

  async getSettings(clinicId: string) {
    const clinic = await this.clinicRepo.findOne({ where: { id: clinicId } });
    if (!clinic) {
      throw new NotFoundException('Clinic not found');
    }
    return clinic;
  }

  async updateSettings(clinicId: string, dto: UpdateClinicSettingsDto, actor: AuthUser) {
    const clinic = await this.clinicRepo.findOne({ where: { id: clinicId } });
    if (!clinic) {
      throw new NotFoundException('Clinic not found');
    }

    if (dto.name !== undefined) clinic.name = dto.name.trim();
    if (dto.slug !== undefined) {
      const nextSlug = dto.slug.trim().toLowerCase();
      if (nextSlug !== clinic.slug) {
        const existing = await this.clinicRepo.findOne({
          where: { slug: nextSlug },
          withDeleted: true,
        });
        if (existing && existing.id !== clinic.id) {
          throw new ConflictException(`Clinic slug "${nextSlug}" is already in use`);
        }
        clinic.slug = nextSlug;
      }
    }
    if (dto.address !== undefined) clinic.address = dto.address?.trim() ?? null;
    if (dto.phone !== undefined) clinic.phone = dto.phone?.trim() ?? null;
    if (dto.timezone !== undefined) clinic.timezone = dto.timezone.trim();
    if (dto.workingDays !== undefined) clinic.workingDays = dto.workingDays;
    if (dto.currency !== undefined) clinic.currency = dto.currency.trim().toUpperCase();
    if (dto.latitude !== undefined) {
      clinic.latitude = dto.latitude === null ? null : dto.latitude.toFixed(7);
    }
    if (dto.longitude !== undefined) {
      clinic.longitude = dto.longitude === null ? null : dto.longitude.toFixed(7);
    }
    if (dto.attendanceRadiusMeters !== undefined) {
      clinic.attendanceRadiusMeters = dto.attendanceRadiusMeters;
    }
    if (dto.themePrimaryColor !== undefined) {
      clinic.themePrimaryColor = dto.themePrimaryColor;
    }
    if (dto.themeAccentColor !== undefined) {
      clinic.themeAccentColor = dto.themeAccentColor;
    }

    const updated = await this.clinicRepo.save(clinic);

    await this.auditRepo.save(
      this.auditRepo.create({
        clinicId: clinic.id,
        actorUserId: actor.id,
        actorRole: actor.role,
        action: 'clinic.settings_updated',
        entityType: 'clinic',
        entityId: clinic.id,
        metadata: { updatedFields: Object.keys(dto) },
      }),
    );

    return updated;
  }
}
