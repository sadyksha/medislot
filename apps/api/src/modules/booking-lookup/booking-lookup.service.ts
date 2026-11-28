import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Booking, Clinic, Patient } from '../../database/entities';
import { ClinicStatus, OtpPurpose } from '../../database/enums';
import { MailService } from '../mail/mail.service';
import { OtpService, normalizeContact } from '../otp/otp.service';
import { clinicClock } from '../slots/clock';

export interface LookupBooking {
  reference: string;
  status: string;
  bookingDate: string;
  startTime: string;
  endTime: string;
  isPast: boolean;
  doctor: { fullName: string; specialty: string };
}

/**
 * Lets a patient see their bookings after proving they own the email address, using a one-time code.
 * Reschedule and cancel are not here yet. They depend on the Appointments module.
 */
@Injectable()
export class BookingLookupService {
  private readonly logger = new Logger(BookingLookupService.name);

  constructor(
    @InjectRepository(Clinic)
    private readonly clinicRepo: Repository<Clinic>,
    @InjectRepository(Patient)
    private readonly patientRepo: Repository<Patient>,
    @InjectRepository(Booking)
    private readonly bookingRepo: Repository<Booking>,
    private readonly otp: OtpService,
    private readonly mail: MailService,
  ) {}

  /**
   * Sends a code only when the email belongs to a patient at this clinic. The caller gets the same
   * response either way, and the email is sent in the background, so timing does not reveal it either.
   */
  async requestCode(slug: string, email: string): Promise<void> {
    const clinic = await this.getPublicClinic(slug);
    const contact = normalizeContact(email);

    const hasPatient = await this.patientRepo.exists({ where: { clinicId: clinic.id, email: contact } });
    if (!hasPatient) return;

    const code = await this.otp.issue(clinic.id, contact, OtpPurpose.BOOKING_LOOKUP);
    if (!code) return; // Over the request limit. Silent, so the limit does not reveal anything either.

    void this.mail
      .send({
        to: contact,
        subject: `Your ${clinic.name} booking code`,
        text:
          `Your code is ${code}. It expires in 10 minutes.\n\n` +
          `If you did not ask to see your bookings, you can ignore this email.`,
      })
      .catch((err: unknown) =>
        this.logger.error(`Could not send a lookup code to ${contact}`, err instanceof Error ? err.stack : String(err)),
      );
  }

  async verifyCode(slug: string, email: string, code: string) {
    const clinic = await this.getPublicClinic(slug);
    const contact = normalizeContact(email);

    const valid = await this.otp.verify(clinic.id, contact, OtpPurpose.BOOKING_LOOKUP, code);
    if (!valid) {
      throw new BadRequestException('That code is incorrect or has expired. Request a new code and try again.');
    }

    const patients = await this.patientRepo.find({
      where: { clinicId: clinic.id, email: contact },
      select: { id: true },
    });
    const bookings =
      patients.length === 0
        ? []
        : await this.bookingRepo.find({
            where: { clinicId: clinic.id, patientId: In(patients.map((p) => p.id)) },
            relations: { doctor: true },
          });

    const today = clinicClock(clinic.timezone, new Date()).date;
    const views: LookupBooking[] = bookings.map((b) => ({
      reference: b.bookingReference,
      status: b.status,
      bookingDate: b.bookingDate,
      startTime: b.startTime.slice(0, 5),
      endTime: b.endTime.slice(0, 5),
      isPast: b.bookingDate < today,
      doctor: { fullName: b.doctor?.fullName ?? 'Doctor', specialty: b.doctor?.specialty ?? '' },
    }));

    // Upcoming first, soonest first. Then past visits, most recent first.
    const upcoming = views
      .filter((v) => !v.isPast)
      .sort((a, b) => `${a.bookingDate}${a.startTime}`.localeCompare(`${b.bookingDate}${b.startTime}`));
    const past = views
      .filter((v) => v.isPast)
      .sort((a, b) => `${b.bookingDate}${b.startTime}`.localeCompare(`${a.bookingDate}${a.startTime}`));

    return {
      email: contact,
      clinic: { name: clinic.name, phone: clinic.phone },
      bookings: [...upcoming, ...past],
    };
  }

  private async getPublicClinic(slug: string): Promise<Clinic> {
    const clinic = await this.clinicRepo.findOne({ where: { slug: slug.trim().toLowerCase() } });
    if (!clinic) throw new NotFoundException('Clinic not found');
    if (clinic.status === ClinicStatus.BLOCKED) {
      throw new ForbiddenException('This clinic is not accepting online bookings');
    }
    return clinic;
  }
}
