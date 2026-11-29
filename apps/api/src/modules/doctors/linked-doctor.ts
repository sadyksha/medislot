import { ForbiddenException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import type { AuthUser } from '../../common/auth';
import { Doctor } from '../../database/entities';

/**
 * The doctor profile linked to a doctor login. Doctor Portal routes use this to scope everything to
 * the signed-in doctor. A login with no profile, or one that was unlinked, is refused.
 */
export async function findLinkedDoctor(manager: EntityManager, user: AuthUser): Promise<Doctor> {
  const doctor = await manager.findOne(Doctor, {
    where: { userId: user.id, clinicId: user.clinicId ?? '' },
  });
  if (!doctor) throw new ForbiddenException('No doctor profile is linked to this login');
  return doctor;
}
