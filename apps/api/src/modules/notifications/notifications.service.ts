import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Notification } from '../../database/entities';
import { NotificationChannel, NotificationStatus, NotificationType } from '../../database/enums';
import { MailService } from '../mail/mail.service';

export interface BookingNotificationPayload {
  clinicId: string;
  clinicName: string;
  bookingId: string;
  bookingReference: string;
  bookingDate: string;
  startTime: string;
  endTime: string;
  timezone: string;
  doctorName: string;
  patientName: string;
  patientEmail: string | null;
  reason?: string | null;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @InjectRepository(Notification)
    private readonly notificationRepo: Repository<Notification>,
    private readonly mailService: MailService,
  ) {}

  async sendBookingConfirmation(payload: BookingNotificationPayload): Promise<Notification | null> {
    if (!payload.patientEmail) return null;

    const subject = `Booking confirmed (${payload.bookingReference}) — ${payload.clinicName}`;
    const text = [
      `Hello ${payload.patientName},`,
      '',
      `Your appointment at ${payload.clinicName} is confirmed.`,
      '',
      `Reference: ${payload.bookingReference}`,
      `Doctor:    ${payload.doctorName}`,
      `Date:      ${payload.bookingDate}`,
      `Time:      ${payload.startTime} - ${payload.endTime} (${payload.timezone})`,
      '',
      'Please arrive 10 minutes before your scheduled time.',
    ].join('\n');

    return this.dispatchEmail(payload, NotificationType.CONFIRMATION, subject, text);
  }

  async sendBookingCancellation(payload: BookingNotificationPayload): Promise<Notification | null> {
    if (!payload.patientEmail) return null;

    const subject = `Booking cancelled (${payload.bookingReference}) — ${payload.clinicName}`;
    const lines = [
      `Hello ${payload.patientName},`,
      '',
      `Your appointment at ${payload.clinicName} has been cancelled.`,
      '',
      `Reference: ${payload.bookingReference}`,
      `Doctor:    ${payload.doctorName}`,
      `Date:      ${payload.bookingDate}`,
      `Time:      ${payload.startTime} - ${payload.endTime} (${payload.timezone})`,
    ];
    if (payload.reason) {
      lines.push(`Reason:    ${payload.reason}`);
    }

    return this.dispatchEmail(payload, NotificationType.CANCELLATION, subject, lines.join('\n'));
  }

  async sendBookingReschedule(payload: BookingNotificationPayload): Promise<Notification | null> {
    if (!payload.patientEmail) return null;

    const subject = `Booking rescheduled (${payload.bookingReference}) — ${payload.clinicName}`;
    const text = [
      `Hello ${payload.patientName},`,
      '',
      `Your appointment at ${payload.clinicName} has been rescheduled.`,
      '',
      `Reference: ${payload.bookingReference}`,
      `Doctor:    ${payload.doctorName}`,
      `New date:  ${payload.bookingDate}`,
      `New time:  ${payload.startTime} - ${payload.endTime} (${payload.timezone})`,
    ].join('\n');

    return this.dispatchEmail(payload, NotificationType.RESCHEDULE, subject, text);
  }

  private async dispatchEmail(
    payload: BookingNotificationPayload,
    type: NotificationType,
    subject: string,
    text: string,
  ): Promise<Notification> {
    const recipient = payload.patientEmail!;
    const record = this.notificationRepo.create({
      clinicId: payload.clinicId,
      bookingId: payload.bookingId,
      recipient,
      channel: NotificationChannel.EMAIL,
      type,
      status: NotificationStatus.PENDING,
      sentAt: null,
      errorMessage: null,
    });

    try {
      await this.mailService.send({ to: recipient, subject, text });
      record.status = NotificationStatus.SENT;
      record.sentAt = new Date();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unknown mail error';
      this.logger.warn(`Failed to send ${type} notification to ${recipient}: ${msg}`);
      record.status = NotificationStatus.FAILED;
      record.errorMessage = msg.slice(0, 255);
    }

    return this.notificationRepo.save(record);
  }
}
