import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { AuditLog, Clinic } from '../../database/entities';
import { clinicClock, isIsoDate } from '../slots/clock';
import { auditRangeProblem, clinicDayStartUtc, shiftDate } from './audit-range';
import { ListAuditQueryDto } from './dto/audit.dto';

/** Read side of the audit trail (owner: Urja). Writes are made by recordAudit in the same transaction as each change. */
@Injectable()
export class AuditService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async list(clinicId: string, query: ListAuditQueryDto, now = new Date()) {
    const clinic = await this.dataSource.getRepository(Clinic).findOne({ where: { id: clinicId } });
    if (!clinic) throw new NotFoundException('Clinic not found');

    const today = clinicClock(clinic.timezone, now).date;
    const to = query.to ?? today;
    const from = query.from ?? shiftDate(to, -6);
    if (!isIsoDate(from) || !isIsoDate(to)) {
      throw new BadRequestException('from and to must be real calendar dates (YYYY-MM-DD)');
    }
    const problem = auditRangeProblem(from, to);
    if (problem) throw new BadRequestException(problem);

    // Days are clinic-local. The stored timestamps are UTC, so the bounds are converted first.
    const start = clinicDayStartUtc(from, clinic.timezone);
    const end = clinicDayStartUtc(shiftDate(to, 1), clinic.timezone);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;

    const qb = this.dataSource
      .getRepository(AuditLog)
      .createQueryBuilder('a')
      .leftJoinAndSelect('a.actorUser', 'u')
      .where('a.clinicId = :clinicId', { clinicId })
      .andWhere('a.createdAt >= :start AND a.createdAt < :end', { start, end });
    if (query.action) qb.andWhere('a.action = :action', { action: query.action });

    const [rows, total] = await qb
      .orderBy('a.createdAt', 'DESC')
      .addOrderBy('a.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();

    return {
      from,
      to,
      timezone: clinic.timezone,
      page,
      pageSize,
      total,
      items: rows.map((row) => ({
        id: row.id,
        createdAt: row.createdAt,
        action: row.action,
        actorRole: row.actorRole,
        actor: row.actorUser
          ? { id: row.actorUser.id, fullName: row.actorUser.fullName, email: row.actorUser.email }
          : null,
        entityType: row.entityType,
        entityId: row.entityId,
        metadata: row.metadata,
        ipAddress: row.ipAddress,
      })),
    };
  }
}
