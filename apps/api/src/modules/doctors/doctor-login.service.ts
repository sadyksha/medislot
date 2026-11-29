import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { DataSource, EntityManager, IsNull } from 'typeorm';
import { AuthUser } from '../../common/auth';
import { recordAudit } from '../../common/audit/record-audit';
import { Doctor, RefreshToken, User } from '../../database/entities';
import { UserRole } from '../../database/enums';
import { CreateDoctorLoginDto, ResetDoctorPasswordDto } from './dto/doctor-login.dto';

const BCRYPT_ROUNDS = 12;

export interface DoctorLoginView {
  hasLogin: boolean;
  email: string | null;
  isActive: boolean;
  lastLoginAt: string | null;
}

/**
 * Admin-managed logins for doctors. A doctor's login is a normal DOCTOR user linked to their
 * profile through doctors.user_id. The admin sets the first password; the doctor signs in with
 * it. Every change is audited in the same transaction.
 */
@Injectable()
export class DoctorLoginService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async get(clinicId: string, doctorId: string): Promise<DoctorLoginView> {
    const manager = this.dataSource.manager;
    const doctor = await this.findDoctor(manager, clinicId, doctorId);
    return this.view(manager, doctor);
  }

  async create(
    clinicId: string,
    doctorId: string,
    dto: CreateDoctorLoginDto,
    actor: AuthUser,
    ipAddress: string | null,
  ): Promise<DoctorLoginView> {
    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);

    return this.dataSource.transaction(async (manager) => {
      // Lock the doctor row so two admins creating a login at once cannot both succeed.
      const doctor = await this.findDoctor(manager, clinicId, doctorId, true);
      if (doctor.userId) throw new ConflictException('This doctor already has a login');

      const taken = await manager.findOne(User, { where: { email: dto.email } });
      if (taken) throw new ConflictException('That email is already in use');

      const user = manager.create(User, {
        clinicId,
        fullName: doctor.fullName,
        email: dto.email,
        passwordHash,
        role: UserRole.DOCTOR,
        isActive: true,
      });
      try {
        await manager.save(user);
      } catch (err) {
        if (isDuplicateEntry(err)) throw new ConflictException('That email is already in use');
        throw err;
      }

      await manager.update(Doctor, { id: doctor.id }, { userId: user.id });
      await recordAudit(manager, {
        clinicId,
        actor,
        action: 'doctor.login_created',
        entityType: 'doctor',
        entityId: doctor.id,
        metadata: { userId: user.id, email: user.email },
        ipAddress,
      });

      return this.view(manager, { ...doctor, userId: user.id });
    });
  }

  async resetPassword(
    clinicId: string,
    doctorId: string,
    dto: ResetDoctorPasswordDto,
    actor: AuthUser,
    ipAddress: string | null,
  ): Promise<DoctorLoginView> {
    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);

    return this.dataSource.transaction(async (manager) => {
      const doctor = await this.findDoctor(manager, clinicId, doctorId, true);
      const user = await this.findLoginUser(manager, doctor);

      await manager.update(User, { id: user.id }, { passwordHash });
      // A new password should end any session still running on the old one.
      await this.revokeSessions(manager, user.id);
      await recordAudit(manager, {
        clinicId,
        actor,
        action: 'doctor.login_password_reset',
        entityType: 'doctor',
        entityId: doctor.id,
        metadata: { userId: user.id },
        ipAddress,
      });

      return this.view(manager, doctor);
    });
  }

  async setActive(
    clinicId: string,
    doctorId: string,
    isActive: boolean,
    actor: AuthUser,
    ipAddress: string | null,
  ): Promise<DoctorLoginView> {
    return this.dataSource.transaction(async (manager) => {
      const doctor = await this.findDoctor(manager, clinicId, doctorId, true);
      const user = await this.findLoginUser(manager, doctor);

      if (user.isActive === isActive) return this.view(manager, doctor);

      await manager.update(User, { id: user.id }, { isActive });
      if (!isActive) await this.revokeSessions(manager, user.id);
      await recordAudit(manager, {
        clinicId,
        actor,
        action: isActive ? 'doctor.login_enabled' : 'doctor.login_disabled',
        entityType: 'doctor',
        entityId: doctor.id,
        metadata: { userId: user.id },
        ipAddress,
      });

      return this.view(manager, doctor);
    });
  }

  private async findDoctor(
    manager: EntityManager,
    clinicId: string,
    doctorId: string,
    lock = false,
  ): Promise<Doctor> {
    const doctor = await manager.findOne(Doctor, {
      where: { id: doctorId, clinicId },
      ...(lock ? { lock: { mode: 'pessimistic_write' as const } } : {}),
    });
    if (!doctor) throw new NotFoundException('Doctor not found');
    return doctor;
  }

  private async findLoginUser(manager: EntityManager, doctor: Doctor): Promise<User> {
    const user = doctor.userId ? await manager.findOne(User, { where: { id: doctor.userId } }) : null;
    if (!user) throw new NotFoundException('This doctor has no login yet');
    return user;
  }

  /** Revokes every live refresh token, so the doctor has to sign in again. */
  private async revokeSessions(manager: EntityManager, userId: string): Promise<void> {
    await manager.update(
      RefreshToken,
      { userId, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
  }

  private async view(manager: EntityManager, doctor: Doctor): Promise<DoctorLoginView> {
    const user = doctor.userId ? await manager.findOne(User, { where: { id: doctor.userId } }) : null;
    if (!user) return { hasLogin: false, email: null, isActive: false, lastLoginAt: null };
    return {
      hasLogin: true,
      email: user.email,
      isActive: user.isActive,
      lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
    };
  }
}

function isDuplicateEntry(err: unknown): boolean {
  const code = (err as { code?: string })?.code;
  const driverCode = (err as { driverError?: { code?: string } })?.driverError?.code;
  return code === 'ER_DUP_ENTRY' || driverCode === 'ER_DUP_ENTRY';
}
