import { Notification } from '../../database/entities';
import { NotificationChannel, NotificationStatus, NotificationType } from '../../database/enums';
import { MailService } from '../mail/mail.service';
import { BookingNotificationPayload, NotificationsService } from './notifications.service';

function basePayload(overrides: Partial<BookingNotificationPayload> = {}): BookingNotificationPayload {
  return {
    clinicId: 'clinic-1',
    clinicName: 'City Clinic',
    bookingId: 'booking-1',
    bookingReference: 'MS-2026-ABCDE',
    bookingDate: '2026-12-05',
    startTime: '10:00',
    endTime: '10:30',
    timezone: 'UTC',
    doctorName: 'Dr. Asha',
    patientName: 'Ramesh',
    patientEmail: 'ramesh@example.com',
    ...overrides,
  };
}

describe('NotificationsService', () => {
  const createService = (sendImpl: jest.Mock = jest.fn().mockResolvedValue(undefined)) => {
    const saved: Notification[] = [];
    const repo = {
      create: jest.fn((data: Partial<Notification>) => ({ ...data }) as Notification),
      save: jest.fn(async (entity: Notification) => {
        saved.push(entity);
        return entity;
      }),
    };
    const mail = { send: sendImpl } as unknown as MailService;
    const service = new NotificationsService(repo as never, mail);
    return { service, sendImpl, saved };
  };

  it('sends a confirmation email and records status SENT', async () => {
    const { service, sendImpl, saved } = createService();
    const res = await service.sendBookingConfirmation(basePayload());

    expect(sendImpl).toHaveBeenCalledTimes(1);
    expect(sendImpl.mock.calls[0][0].to).toBe('ramesh@example.com');
    expect(sendImpl.mock.calls[0][0].subject).toContain('MS-2026-ABCDE');
    expect(res?.status).toBe(NotificationStatus.SENT);
    expect(res?.type).toBe(NotificationType.CONFIRMATION);
    expect(res?.channel).toBe(NotificationChannel.EMAIL);
    expect(saved).toHaveLength(1);
  });

  it('sends a cancellation email with reason when provided', async () => {
    const { service, sendImpl } = createService();
    const res = await service.sendBookingCancellation(
      basePayload({ reason: 'Patient called to cancel' }),
    );

    expect(sendImpl).toHaveBeenCalledTimes(1);
    expect(sendImpl.mock.calls[0][0].text).toContain('Patient called to cancel');
    expect(res?.type).toBe(NotificationType.CANCELLATION);
    expect(res?.status).toBe(NotificationStatus.SENT);
  });

  it('skips sending when patientEmail is null', async () => {
    const { service, sendImpl, saved } = createService();
    const res = await service.sendBookingConfirmation(basePayload({ patientEmail: null }));

    expect(res).toBeNull();
    expect(sendImpl).not.toHaveBeenCalled();
    expect(saved).toHaveLength(0);
  });

  it('records FAILED without throwing when MailService rejects', async () => {
    const { service } = createService(jest.fn().mockRejectedValue(new Error('SMTP timeout')));
    const res = await service.sendBookingConfirmation(basePayload());

    expect(res?.status).toBe(NotificationStatus.FAILED);
    expect(res?.errorMessage).toBe('SMTP timeout');
  });
});
