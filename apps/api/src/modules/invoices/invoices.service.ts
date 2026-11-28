import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, DataSource, Like, Not, Repository } from 'typeorm';
import { AuthUser } from '../../common/auth';
import { recordAudit } from '../../common/audit/record-audit';
import { Booking, Clinic, Invoice } from '../../database/entities';
import { BookingStatus, PaymentStatus } from '../../database/enums';
import { clinicClock, isIsoDate } from '../slots/clock';
import {
  EarningsRow,
  formatInvoiceNumber,
  invoiceNumberPrefix,
  nextInvoiceSequence,
  summarizeEarnings,
  totalAmount,
  utcBound,
  validateRange,
} from './invoice-rules';
import {
  BillableBookingsQueryDto,
  CreateInvoiceDto,
  EarningsQueryDto,
  ListInvoicesQueryDto,
  MarkInvoicePaidDto,
} from './dto/invoice.dto';

/** Upper bound on list results, so one request cannot return an unbounded payload. */
const LIST_LIMIT = 500;

@Injectable()
export class InvoicesService {
  constructor(
    @InjectRepository(Invoice)
    private readonly invoiceRepo: Repository<Invoice>,
    @InjectRepository(Booking)
    private readonly bookingRepo: Repository<Booking>,
    @InjectRepository(Clinic)
    private readonly clinicRepo: Repository<Clinic>,
    private readonly dataSource: DataSource,
  ) {}

  /** Bookings for one clinic-local day, with whether each already has an invoice. Cancelled bookings are hidden. */
  async billableBookings(clinicId: string, query: BillableBookingsQueryDto) {
    const clinic = await this.findClinic(clinicId);
    const date = query.date ?? clinicClock(clinic.timezone, new Date()).date;
    if (!isIsoDate(date)) throw new BadRequestException('Invalid date');

    const bookings = await this.bookingRepo.find({
      where: { clinicId, bookingDate: date, status: Not(BookingStatus.CANCELLED) },
      relations: { doctor: true, patient: true, invoice: true },
      withDeleted: true,
      order: { startTime: 'ASC' },
    });

    return {
      date,
      timezone: clinic.timezone,
      currency: clinic.currency,
      bookings: bookings.map((b) => ({
        bookingId: b.id,
        reference: b.bookingReference,
        startTime: b.startTime.slice(0, 5),
        endTime: b.endTime.slice(0, 5),
        status: b.status,
        billable: b.status !== BookingStatus.NO_SHOW,
        doctor: { id: b.doctorId, fullName: b.doctor?.fullName ?? 'Unknown doctor' },
        patient: { fullName: b.patient?.fullName ?? 'Unknown patient' },
        consultationFee: b.doctor?.consultationFee ?? '0.00',
        invoice: b.invoice
          ? { id: b.invoice.id, invoiceNumber: b.invoice.invoiceNumber, paymentStatus: b.invoice.paymentStatus }
          : null,
      })),
    };
  }

  /**
   * Creates the receipt for a booking. The fee is copied from the doctor at this moment, so later
   * fee changes do not alter issued invoices.
   */
  async create(clinicId: string, dto: CreateInvoiceDto, actor: AuthUser, ipAddress?: string) {
    const invoiceId = await this.dataSource.transaction(async (manager) => {
      // Locking the clinic row serializes invoice creation per clinic. Numbers stay gap-free and
      // unique, and two concurrent requests for the same booking cannot both insert.
      const clinic = await manager.findOne(Clinic, {
        where: { id: clinicId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!clinic) throw new NotFoundException('Clinic not found');

      const booking = await manager.findOne(Booking, {
        where: { id: dto.bookingId, clinicId },
        relations: { doctor: true, patient: true },
      });
      if (!booking) throw new NotFoundException('Booking not found');
      if (booking.status === BookingStatus.CANCELLED || booking.status === BookingStatus.NO_SHOW) {
        throw new BadRequestException('Cancelled or no-show bookings cannot be invoiced');
      }

      const existing = await manager.findOne(Invoice, { where: { bookingId: booking.id } });
      if (existing) {
        throw new ConflictException({
          message: 'This booking already has an invoice',
          invoiceNumber: existing.invoiceNumber,
        });
      }

      const year = Number(clinicClock(clinic.timezone, new Date()).date.slice(0, 4));
      const issued = await manager.find(Invoice, {
        select: { invoiceNumber: true },
        where: { clinicId, invoiceNumber: Like(`${invoiceNumberPrefix(year)}%`) },
      });
      const invoiceNumber = formatInvoiceNumber(
        year,
        nextInvoiceSequence(issued.map((i) => i.invoiceNumber), year),
      );

      const fee = booking.doctor.consultationFee;
      const additional = (dto.additionalCharges ?? 0).toFixed(2);
      const invoice = await manager.save(
        manager.create(Invoice, {
          clinicId,
          bookingId: booking.id,
          doctorId: booking.doctorId,
          patientId: booking.patientId,
          invoiceNumber,
          consultationFee: fee,
          additionalCharges: additional,
          additionalChargesNote: dto.additionalChargesNote?.trim() || null,
          totalAmount: totalAmount(fee, additional),
          currency: clinic.currency,
          paymentStatus: PaymentStatus.UNPAID,
          paymentMethod: null,
          paidAt: null,
          issuedByUserId: actor.id,
        }),
      );

      await recordAudit(manager, {
        clinicId,
        actor,
        action: 'invoice.created',
        entityType: 'invoice',
        entityId: invoice.id,
        metadata: { invoiceNumber, bookingId: booking.id, totalAmount: invoice.totalAmount },
        ipAddress,
      });

      return invoice.id;
    });

    return this.get(clinicId, invoiceId);
  }

  async list(clinicId: string, query: ListInvoicesQueryDto) {
    const clinic = await this.findClinic(clinicId);
    if (!!query.from !== !!query.to) throw new BadRequestException('Provide both "from" and "to", or neither');
    const range = query.from && query.to ? { from: query.from, to: query.to } : null;
    if (range) {
      const problem = validateRange(range);
      if (problem) throw new BadRequestException(problem);
    }

    const qb = this.invoiceRepo
      .createQueryBuilder('i')
      .leftJoinAndSelect('i.doctor', 'd')
      .leftJoinAndSelect('i.patient', 'p')
      .where('i.clinicId = :clinicId', { clinicId })
      .orderBy('i.createdAt', 'DESC')
      .take(LIST_LIMIT);

    if (query.paymentStatus) qb.andWhere('i.paymentStatus = :status', { status: query.paymentStatus });
    if (query.doctorId) qb.andWhere('i.doctorId = :doctorId', { doctorId: query.doctorId });
    if (range) {
      // Pre-filter in UTC with a one-day margin each side, then apply the exact clinic-local day below.
      qb.andWhere('i.createdAt >= :start AND i.createdAt < :end', {
        start: utcBound(range.from, -1),
        end: utcBound(range.to, 2),
      });
    }

    let rows = await qb.getMany();
    if (range) {
      rows = rows.filter((i) => {
        const day = clinicClock(clinic.timezone, i.createdAt).date;
        return day >= range.from && day <= range.to;
      });
    }
    return rows.map(toInvoiceView);
  }

  /** Records payment. Refunded invoices and already-paid invoices are refused, so payments are never double-counted. */
  async markPaid(clinicId: string, id: string, dto: MarkInvoicePaidDto, actor: AuthUser, ipAddress?: string) {
    await this.dataSource.transaction(async (manager) => {
      const invoice = await manager.findOne(Invoice, {
        where: { id, clinicId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!invoice) throw new NotFoundException('Invoice not found');
      if (invoice.paymentStatus === PaymentStatus.PAID) throw new ConflictException('This invoice is already paid');
      if (invoice.paymentStatus === PaymentStatus.REFUNDED) {
        throw new ConflictException('A refunded invoice cannot be marked as paid');
      }

      invoice.paymentStatus = PaymentStatus.PAID;
      invoice.paymentMethod = dto.paymentMethod;
      invoice.paidAt = new Date();
      await manager.save(invoice);

      await recordAudit(manager, {
        clinicId,
        actor,
        action: 'invoice.paid',
        entityType: 'invoice',
        entityId: invoice.id,
        metadata: {
          invoiceNumber: invoice.invoiceNumber,
          totalAmount: invoice.totalAmount,
          paymentMethod: dto.paymentMethod,
        },
        ipAddress,
      });
    });

    return this.get(clinicId, id);
  }

  /** Collected (paid in range) and outstanding (unpaid, created in range) totals, with a daily and per-doctor split. */
  async earnings(clinicId: string, query: EarningsQueryDto) {
    const clinic = await this.findClinic(clinicId);
    const range = { from: query.from, to: query.to };
    const problem = validateRange(range);
    if (problem) throw new BadRequestException(problem);

    const window = { start: utcBound(range.from, -1), end: utcBound(range.to, 2) };
    const [paid, unpaid] = await Promise.all([
      this.invoiceRepo.find({
        where: { clinicId, paymentStatus: PaymentStatus.PAID, paidAt: Between(window.start, window.end) },
        relations: { doctor: true },
        withDeleted: true,
      }),
      this.invoiceRepo.find({
        where: { clinicId, paymentStatus: PaymentStatus.UNPAID, createdAt: Between(window.start, window.end) },
        relations: { doctor: true },
        withDeleted: true,
      }),
    ]);

    const toRow = (i: Invoice, at: Date): EarningsRow => ({
      at,
      amount: i.totalAmount,
      doctorId: i.doctorId,
      doctorName: i.doctor?.fullName ?? 'Unknown doctor',
    });

    const summary = summarizeEarnings(
      paid.filter((i) => i.paidAt).map((i) => toRow(i, i.paidAt!)),
      unpaid.map((i) => toRow(i, i.createdAt)),
      { ...range, timeZone: clinic.timezone },
    );

    return { ...range, timezone: clinic.timezone, currency: clinic.currency, ...summary };
  }

  private async get(clinicId: string, id: string) {
    const invoice = await this.invoiceRepo.findOne({
      where: { id, clinicId },
      relations: { doctor: true, patient: true },
      withDeleted: true,
    });
    if (!invoice) throw new NotFoundException('Invoice not found');
    return toInvoiceView(invoice);
  }

  private async findClinic(clinicId: string): Promise<Clinic> {
    const clinic = await this.clinicRepo.findOne({ where: { id: clinicId } });
    if (!clinic) throw new NotFoundException('Clinic not found');
    return clinic;
  }
}

function toInvoiceView(i: Invoice) {
  return {
    id: i.id,
    bookingId: i.bookingId,
    invoiceNumber: i.invoiceNumber,
    doctor: { id: i.doctorId, fullName: i.doctor?.fullName ?? 'Unknown doctor' },
    patient: { id: i.patientId, fullName: i.patient?.fullName ?? 'Unknown patient' },
    consultationFee: i.consultationFee,
    additionalCharges: i.additionalCharges,
    additionalChargesNote: i.additionalChargesNote,
    totalAmount: i.totalAmount,
    currency: i.currency,
    paymentStatus: i.paymentStatus,
    paymentMethod: i.paymentMethod,
    paidAt: i.paidAt ? i.paidAt.toISOString() : null,
    createdAt: i.createdAt.toISOString(),
  };
}
