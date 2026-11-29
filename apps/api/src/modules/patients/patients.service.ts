import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Booking, Patient } from '../../database/entities';
import { BookingStatus } from '../../database/enums';
import { ListPatientsQueryDto } from './dto/patients.dto';

/** Patient directory for a clinic (owner: Urja). Every query is limited to the caller's clinic. */
const DETAIL_BOOKING_LIMIT = 50;

/** MySQL can return a DATE aggregate as a Date or as text, so both are accepted. */
function asIsoDate(value: unknown): string | null {
  if (!value) return null;
  if (typeof value === 'string') return value.slice(0, 10);
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return null;
}

@Injectable()
export class PatientsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async list(clinicId: string, query: ListPatientsQueryDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;
    const search = query.search?.trim();

    const qb = this.dataSource
      .getRepository(Patient)
      .createQueryBuilder('p')
      .where('p.clinicId = :clinicId', { clinicId });
    if (search) {
      // Escape LIKE wildcards so a search for "%" matches only a literal percent sign.
      const escaped = search.replace(/[\\%_]/g, (c) => `\\${c}`);
      qb.andWhere('(p.fullName LIKE :q OR p.phone LIKE :q)', { q: `%${escaped}%` });
    }

    const [rows, total] = await qb
      .orderBy('p.fullName', 'ASC')
      .addOrderBy('p.id', 'ASC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();

    // Visits = bookings that were not cancelled. One grouped query covers the whole page.
    const stats = new Map<string, { visits: number; lastVisitDate: string | null }>();
    if (rows.length > 0) {
      const raw = await this.dataSource
        .getRepository(Booking)
        .createQueryBuilder('b')
        .select('b.patientId', 'patientId')
        .addSelect('COUNT(b.id)', 'visits')
        .addSelect('MAX(b.bookingDate)', 'lastVisitDate')
        .where('b.clinicId = :clinicId', { clinicId })
        .andWhere('b.patientId IN (:...ids)', { ids: rows.map((r) => r.id) })
        .andWhere('b.status != :cancelled', { cancelled: BookingStatus.CANCELLED })
        .groupBy('b.patientId')
        .getRawMany<{ patientId: string; visits: string | number; lastVisitDate: unknown }>();
      for (const r of raw) {
        stats.set(r.patientId, { visits: Number(r.visits), lastVisitDate: asIsoDate(r.lastVisitDate) });
      }
    }

    return {
      page,
      pageSize,
      total,
      items: rows.map((p) => {
        const s = stats.get(p.id);
        return {
          id: p.id,
          fullName: p.fullName,
          phone: p.phone,
          email: p.email,
          createdAt: p.createdAt,
          visits: s?.visits ?? 0,
          lastVisitDate: s?.lastVisitDate ?? null,
        };
      }),
    };
  }

  async get(clinicId: string, id: string) {
    const patient = await this.dataSource.getRepository(Patient).findOne({ where: { id, clinicId } });
    if (!patient) throw new NotFoundException('Patient not found');

    const [bookings, bookingTotal] = await this.dataSource.getRepository(Booking).findAndCount({
      where: { clinicId, patientId: id },
      relations: { doctor: true },
      order: { bookingDate: 'DESC', startTime: 'DESC' },
      take: DETAIL_BOOKING_LIMIT,
    });

    return {
      patient: {
        id: patient.id,
        fullName: patient.fullName,
        phone: patient.phone,
        email: patient.email,
        notes: patient.notes,
        createdAt: patient.createdAt,
      },
      bookingTotal,
      bookings: bookings.map((b) => ({
        id: b.id,
        reference: b.bookingReference,
        date: b.bookingDate,
        startTime: b.startTime,
        endTime: b.endTime,
        status: b.status,
        source: b.source,
        doctor: b.doctor ? { id: b.doctor.id, fullName: b.doctor.fullName, specialty: b.doctor.specialty } : null,
      })),
    };
  }
}
