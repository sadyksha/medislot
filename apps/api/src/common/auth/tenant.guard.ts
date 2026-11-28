import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Clinic } from '../../database/entities/clinic.entity';
import { ClinicStatus } from '../../database/enums';
import { AuthUser } from './auth-user.interface';

/**
 * Ensures the authenticated user is scoped to a clinic tenant, and that the clinic is still
 * allowed to operate. The clinic status is read on every request, so blocking or deleting a
 * clinic takes effect immediately, even while its users hold unexpired access tokens.
 *
 * Attach to clinic-scoped routes (Clinic Admin / Doctor portals).
 */
@Injectable()
export class TenantGuard implements CanActivate {
  constructor(private readonly dataSource: DataSource) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<{ user?: AuthUser }>();
    const clinicId = request.user?.clinicId;

    if (!clinicId) {
      throw new ForbiddenException('Clinic tenant context is required');
    }

    // Soft-deleted clinics are excluded by default, so a deleted clinic is treated as missing.
    const clinic = await this.dataSource.getRepository(Clinic).findOne({
      where: { id: clinicId },
      select: { id: true, status: true },
    });

    if (!clinic) {
      throw new ForbiddenException('Clinic not found or removed');
    }
    if (clinic.status === ClinicStatus.BLOCKED) {
      throw new ForbiddenException('This clinic account is currently blocked');
    }

    return true;
  }
}
