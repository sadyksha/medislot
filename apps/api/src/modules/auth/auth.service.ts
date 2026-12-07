import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { IsNull, Repository } from 'typeorm';
import { AuthUser } from '../../common/auth';
import { AuditLog, Clinic, RefreshToken, User } from '../../database/entities';
import { ClinicStatus } from '../../database/enums';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(Clinic)
    private readonly clinicRepo: Repository<Clinic>,
    @InjectRepository(RefreshToken)
    private readonly refreshTokenRepo: Repository<RefreshToken>,
    @InjectRepository(AuditLog)
    private readonly auditRepo: Repository<AuditLog>,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  private hashToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }

  private async issueTokens(user: User, familyId: string = randomUUID()) {
    const payload = {
      sub: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      clinicId: user.clinicId,
    };

    const accessToken = await this.jwtService.signAsync(payload);

    const rawRefreshToken = randomBytes(48).toString('hex');
    const tokenHash = this.hashToken(rawRefreshToken);
    const refreshDays = Number(this.configService.get<string>('JWT_REFRESH_EXPIRES_IN_DAYS', '7'));
    const expiresAt = new Date(Date.now() + refreshDays * 24 * 60 * 60 * 1000);

    await this.refreshTokenRepo.save(
      this.refreshTokenRepo.create({
        userId: user.id,
        familyId,
        tokenHash,
        expiresAt,
      }),
    );

    return {
      accessToken,
      refreshToken: rawRefreshToken,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        clinicId: user.clinicId,
      },
    };
  }

  async login(dto: LoginDto) {
    const email = dto.email.trim().toLowerCase();
    const user = await this.userRepo.findOne({ where: { email } });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const passwordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!passwordValid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    if (user.clinicId) {
      const clinic = await this.clinicRepo.findOne({ where: { id: user.clinicId } });
      if (!clinic) {
        throw new ForbiddenException('Associated clinic not found');
      }
      if (clinic.status === ClinicStatus.BLOCKED) {
        throw new ForbiddenException('This clinic account is currently blocked');
      }
    }

    user.lastLoginAt = new Date();
    await this.userRepo.save(user);

    return this.issueTokens(user);
  }

  async refresh(rawRefreshToken: string) {
    const tokenHash = this.hashToken(rawRefreshToken);
    const stored = await this.refreshTokenRepo.findOne({
      where: { tokenHash },
      relations: { user: true },
    });

    if (!stored) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    // Reuse detection: a token that was already rotated or revoked is being presented again.
    // Either the client replayed an old token or it was stolen. Revoke the whole family so
    // the attacker's copy and the victim's current session both have to sign in again.
    if (stored.revokedAt) {
      await this.refreshTokenRepo.update(
        { familyId: stored.familyId, revokedAt: IsNull() },
        { revokedAt: new Date() },
      );
      throw new UnauthorizedException(
        'Refresh token reuse detected. All sessions from this login have been revoked; please sign in again',
      );
    }

    if (stored.expiresAt <= new Date()) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const user = stored.user;
    if (!user || !user.isActive) {
      throw new UnauthorizedException('User account is inactive');
    }

    if (user.clinicId) {
      const clinic = await this.clinicRepo.findOne({ where: { id: user.clinicId } });
      if (!clinic || clinic.status === ClinicStatus.BLOCKED) {
        throw new ForbiddenException('This clinic account is currently blocked');
      }
    }

    // Rotate: revoke the presented token and issue a new pair in the same family
    stored.revokedAt = new Date();
    await this.refreshTokenRepo.save(stored);

    return this.issueTokens(user, stored.familyId);
  }

  async logout(rawRefreshToken: string) {
    const tokenHash = this.hashToken(rawRefreshToken);
    const stored = await this.refreshTokenRepo.findOne({ where: { tokenHash } });

    if (stored && !stored.revokedAt) {
      stored.revokedAt = new Date();
      await this.refreshTokenRepo.save(stored);
    }

    return { loggedOut: true };
  }

  async getMe(authUser: AuthUser) {
    const user = await this.userRepo.findOne({
      where: { id: authUser.id },
      relations: { clinic: true },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('User not found or inactive');
    }

    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      clinicId: user.clinicId,
      lastLoginAt: user.lastLoginAt,
      clinic: user.clinic
        ? {
            id: user.clinic.id,
            name: user.clinic.name,
            slug: user.clinic.slug,
            status: user.clinic.status,
            timezone: user.clinic.timezone,
            currency: user.clinic.currency,
          }
        : null,
    };
  }

  async changePassword(authUser: AuthUser, dto: ChangePasswordDto, ipAddress: string | null) {
    const user = await this.userRepo.findOne({ where: { id: authUser.id } });
    if (!user || !user.isActive) {
      throw new UnauthorizedException('User not found or inactive');
    }

    const matches = await bcrypt.compare(dto.currentPassword, user.passwordHash);
    if (!matches) {
      throw new UnauthorizedException('Current password is incorrect');
    }

    user.passwordHash = await bcrypt.hash(dto.newPassword, 10);
    await this.userRepo.save(user);

    // Revoke existing refresh tokens so other sessions must sign in with the new password.
    await this.refreshTokenRepo.update(
      { userId: user.id, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );

    await this.auditRepo.save(
      this.auditRepo.create({
        clinicId: user.clinicId,
        actorUserId: user.id,
        actorRole: user.role,
        action: 'auth.password_changed',
        entityType: 'user',
        entityId: user.id,
        metadata: null,
        ipAddress,
      }),
    );

    return { updated: true };
  }
}
