// Enums live in @medislot/shared so the API and web app share one definition.
// Re-exported here so entities and DTOs can keep importing from '../enums'.
export {
  AttendanceStatus,
  BookingSource,
  BookingStatus,
  ClinicStatus,
  NotificationChannel,
  NotificationStatus,
  NotificationType,
  OtpPurpose,
  PaymentMethod,
  PaymentStatus,
  ScheduleOverrideType,
  UserRole,
} from '@medislot/shared';
