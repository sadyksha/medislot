import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { AuthUser } from './auth-user.interface';

/**
 * Ensures the authenticated user is scoped to a clinic tenant.
 * Attach to clinic-scoped routes (Clinic Admin / Doctor portals).
 */
@Injectable()
export class TenantGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{ user?: AuthUser }>();
    const user = request.user;

    if (!user?.clinicId) {
      throw new ForbiddenException('Clinic tenant context is required');
    }

    return true;
  }
}
