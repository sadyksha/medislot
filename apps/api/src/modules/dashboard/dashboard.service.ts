import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, MoreThanOrEqual, Not, Repository } from 'typeorm';
import { Booking, Clinic, Doctor, Invoice } from '../../database/entities';
import { BookingStatus, PaymentStatus } from '../../database/enums';
import { clinicClock, isIsoDate } from '../slots/clock';
import { DashboardExportQueryDto, DashboardQueryDto } from './dto/dashboard.dto';

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function listDateRange(from: string, to: string): string[] {
  const days: string[] = [];
  let cursor = from;
  while (cursor <= to) {
    days.push(cursor);
    cursor = shiftIsoDate(cursor, 1);
  }
  return days;
}

function utcBound(isoDate: string, deltaDays: number): Date {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + deltaDays, 0, 0, 0, 0));
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function csvCell(value: string | number): string {
  const text = String(value);
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

@Injectable()
export class DashboardService {
  constructor(
    @InjectRepository(Clinic)
    private readonly clinicRepo: Repository<Clinic>,
    @InjectRepository(Booking)
    private readonly bookingRepo: Repository<Booking>,
    @InjectRepository(Doctor)
    private readonly doctorRepo: Repository<Doctor>,
    @InjectRepository(Invoice)
    private readonly invoiceRepo: Repository<Invoice>,
  ) {}

  private async findClinic(clinicId: string): Promise<Clinic> {
    const clinic = await this.clinicRepo.findOne({ where: { id: clinicId } });
    if (!clinic) throw new NotFoundException('Clinic not found');
    return clinic;
  }

  async getOverview(clinicId: string, query: DashboardQueryDto) {
    const clinic = await this.findClinic(clinicId);
    const today = query.date ?? clinicClock(clinic.timezone, new Date()).date;
    if (!isIsoDate(today)) {
      throw new BadRequestException('date is not a valid calendar date');
    }

    const weekStart = shiftIsoDate(today, -6);
    const days = listDateRange(weekStart, today);
    const utcWindow = { start: utcBound(weekStart, -1), end: utcBound(today, 2) };

    const [weekBookings, paidInvoices, unpaidInvoices, doctors, upcoming] = await Promise.all([
      this.bookingRepo.find({
        where: {
          clinicId,
          bookingDate: Between(weekStart, today),
        },
        select: {
          id: true,
          doctorId: true,
          bookingDate: true,
          status: true,
        },
      }),
      this.invoiceRepo.find({
        where: {
          clinicId,
          paymentStatus: PaymentStatus.PAID,
          paidAt: Between(utcWindow.start, utcWindow.end),
        },
        select: {
          id: true,
          doctorId: true,
          totalAmount: true,
          paidAt: true,
        },
      }),
      this.invoiceRepo.find({
        where: {
          clinicId,
          paymentStatus: PaymentStatus.UNPAID,
        },
        select: {
          id: true,
          totalAmount: true,
        },
      }),
      this.doctorRepo.find({
        where: { clinicId, isActive: true },
        select: { id: true, fullName: true, specialty: true },
        order: { fullName: 'ASC' },
      }),
      this.bookingRepo.find({
        where: {
          clinicId,
          bookingDate: MoreThanOrEqual(today),
          status: Not(BookingStatus.CANCELLED),
        },
        relations: { doctor: true, patient: true },
        order: { bookingDate: 'ASC', startTime: 'ASC' },
        take: 10,
      }),
    ]);

    // Today's booking counts by status
    const todayCounts = {
      totalBookings: 0,
      confirmed: 0,
      arrived: 0,
      inSession: 0,
      completed: 0,
      noShow: 0,
      cancelled: 0,
    };

    const dailyMap = new Map<string, { bookingsCount: number; completedCount: number; revenue: number }>();
    for (const d of days) {
      dailyMap.set(d, { bookingsCount: 0, completedCount: 0, revenue: 0 });
    }

    const doctorStats = new Map<
      string,
      { todayBookings: number; completedToday: number; weeklyBookings: number; weeklyRevenue: number }
    >();
    for (const doc of doctors) {
      doctorStats.set(doc.id, {
        todayBookings: 0,
        completedToday: 0,
        weeklyBookings: 0,
        weeklyRevenue: 0,
      });
    }

    for (const b of weekBookings) {
      const bucket = dailyMap.get(b.bookingDate);
      if (bucket && b.status !== BookingStatus.CANCELLED) {
        bucket.bookingsCount += 1;
        if (b.status === BookingStatus.COMPLETED) bucket.completedCount += 1;
      }

      const ds = doctorStats.get(b.doctorId);
      if (ds && b.status !== BookingStatus.CANCELLED) {
        ds.weeklyBookings += 1;
        if (b.bookingDate === today) {
          ds.todayBookings += 1;
          if (b.status === BookingStatus.COMPLETED) ds.completedToday += 1;
        }
      }

      if (b.bookingDate === today) {
        if (b.status === BookingStatus.CANCELLED) {
          todayCounts.cancelled += 1;
        } else {
          todayCounts.totalBookings += 1;
          if (b.status === BookingStatus.CONFIRMED) todayCounts.confirmed += 1;
          else if (b.status === BookingStatus.ARRIVED) todayCounts.arrived += 1;
          else if (b.status === BookingStatus.IN_SESSION) todayCounts.inSession += 1;
          else if (b.status === BookingStatus.COMPLETED) todayCounts.completed += 1;
          else if (b.status === BookingStatus.NO_SHOW) todayCounts.noShow += 1;
        }
      }
    }

    let todayEarnings = 0;
    let weeklyEarnings = 0;
    for (const inv of paidInvoices) {
      if (!inv.paidAt) continue;
      const paidDay = clinicClock(clinic.timezone, inv.paidAt).date;
      if (paidDay < weekStart || paidDay > today) continue;

      const amount = Number(inv.totalAmount);
      weeklyEarnings += amount;
      if (paidDay === today) todayEarnings += amount;

      const bucket = dailyMap.get(paidDay);
      if (bucket) bucket.revenue = roundMoney(bucket.revenue + amount);

      const ds = doctorStats.get(inv.doctorId);
      if (ds) ds.weeklyRevenue = roundMoney(ds.weeklyRevenue + amount);
    }

    const unpaidAmount = roundMoney(
      unpaidInvoices.reduce((sum, inv) => sum + Number(inv.totalAmount), 0),
    );

    return {
      date: today,
      timezone: clinic.timezone,
      currency: clinic.currency,
      today: {
        ...todayCounts,
        earningsPaid: roundMoney(todayEarnings),
        weeklyEarnings: roundMoney(weeklyEarnings),
        unpaidInvoicesCount: unpaidInvoices.length,
        unpaidInvoicesAmount: unpaidAmount,
      },
      weeklyTrend: days.map((d) => ({
        date: d,
        bookingsCount: dailyMap.get(d)?.bookingsCount ?? 0,
        completedCount: dailyMap.get(d)?.completedCount ?? 0,
        revenue: dailyMap.get(d)?.revenue ?? 0,
      })),
      doctorWorkload: doctors
        .map((doc) => {
          const s = doctorStats.get(doc.id)!;
          return {
            doctorId: doc.id,
            fullName: doc.fullName,
            specialty: doc.specialty,
            ...s,
          };
        })
        .sort((a, b) => b.weeklyBookings - a.weeklyBookings || a.fullName.localeCompare(b.fullName)),
      upcomingAppointments: upcoming.map((b) => ({
        id: b.id,
        bookingReference: b.bookingReference,
        bookingDate: b.bookingDate,
        startTime: b.startTime.slice(0, 5),
        endTime: b.endTime.slice(0, 5),
        status: b.status,
        doctorName: b.doctor?.fullName ?? 'Unknown doctor',
        patientName: b.patient?.fullName ?? 'Unknown patient',
        patientPhone: b.patient?.phone ?? '',
      })),
    };
  }

  async exportSummaryCsv(clinicId: string, query: DashboardExportQueryDto) {
    const clinic = await this.findClinic(clinicId);
    const to = query.to ?? clinicClock(clinic.timezone, new Date()).date;
    const from = query.from ?? shiftIsoDate(to, -6);

    if (!isIsoDate(from) || !isIsoDate(to)) {
      throw new BadRequestException('from and to must be valid calendar dates');
    }
    if (from > to) {
      throw new BadRequestException('from cannot be after to');
    }

    const days = listDateRange(from, to);
    if (days.length > 93) {
      throw new BadRequestException('Export range cannot exceed 93 days');
    }

    const utcWindow = { start: utcBound(from, -1), end: utcBound(to, 2) };
    const [bookings, paidInvoices] = await Promise.all([
      this.bookingRepo.find({
        where: { clinicId, bookingDate: Between(from, to) },
        select: { bookingDate: true, status: true },
      }),
      this.invoiceRepo.find({
        where: {
          clinicId,
          paymentStatus: PaymentStatus.PAID,
          paidAt: Between(utcWindow.start, utcWindow.end),
        },
        select: { totalAmount: true, paidAt: true },
      }),
    ]);

    const rows = new Map<
      string,
      { total: number; completed: number; cancelled: number; noShow: number; revenue: number }
    >();
    for (const d of days) {
      rows.set(d, { total: 0, completed: 0, cancelled: 0, noShow: 0, revenue: 0 });
    }

    for (const b of bookings) {
      const r = rows.get(b.bookingDate);
      if (!r) continue;
      if (b.status === BookingStatus.CANCELLED) {
        r.cancelled += 1;
      } else {
        r.total += 1;
        if (b.status === BookingStatus.COMPLETED) r.completed += 1;
        else if (b.status === BookingStatus.NO_SHOW) r.noShow += 1;
      }
    }

    for (const inv of paidInvoices) {
      if (!inv.paidAt) continue;
      const paidDay = clinicClock(clinic.timezone, inv.paidAt).date;
      const r = rows.get(paidDay);
      if (!r) continue;
      r.revenue = roundMoney(r.revenue + Number(inv.totalAmount));
    }

    const header = [
      'Date',
      'Total Bookings',
      'Completed',
      'Cancelled',
      'No-Show',
      `Revenue (${clinic.currency})`,
    ];
    const lines = [header.map(csvCell).join(',')];
    for (const d of days) {
      const r = rows.get(d)!;
      lines.push([d, r.total, r.completed, r.cancelled, r.noShow, r.revenue.toFixed(2)].map(csvCell).join(','));
    }

    return {
      filename: `${clinic.slug}-summary-${from}-to-${to}.csv`,
      csv: lines.join('\n') + '\n',
    };
  }
}
