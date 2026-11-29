import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { DataSource } from 'typeorm';
import { User } from '../../database/entities/user.entity';
import { AuthUser } from './auth-user.interface';

/**
 * Verifies the bearer token and checks that the user is still active.
 *
 * The active check runs on every request, so disabling a user (for example a doctor login) cuts
 * off their existing access tokens at once, not when the token expires.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly dataSource: DataSource,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const authHeader = request.headers.authorization;

    if (!authHeader?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing or invalid authorization token');
    }

    const token = authHeader.slice(7).trim();
    let payload: AuthUser & { sub: string };
    try {
      payload = await this.jwtService.verifyAsync<AuthUser & { sub: string }>(token);
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }

    const userId = payload.sub ?? payload.id;
    const stillActive = await this.dataSource
      .getRepository(User)
      .exists({ where: { id: userId, isActive: true } });
    if (!stillActive) {
      throw new UnauthorizedException('This account is no longer active');
    }

    request.user = {
      id: userId,
      email: payload.email,
      fullName: payload.fullName,
      role: payload.role,
      clinicId: payload.clinicId ?? null,
    };
    return true;
  }
}
