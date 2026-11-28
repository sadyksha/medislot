// Single source for enum values shared by the API and the web app.
// Values must match the database enums in apps/api/src/database/enums.ts (which re-exports these).

export enum ClinicStatus {
  DEMO = 'demo',
  ACTIVE = 'active',
  BLOCKED = 'blocked',
}

export enum UserRole {
  SUPER_ADMIN = 'super_admin',
  CLINIC_ADMIN = 'clinic_admin',
  DOCTOR = 'doctor',
}

export enum ScheduleOverrideType {
  DAY_OFF = 'day_off',
  CUSTOM_HOURS = 'custom_hours',
  BLOCKED_SLOT = 'blocked_slot',
}

export enum BookingStatus {
  CONFIRMED = 'confirmed',
  ARRIVED = 'arrived',
  IN_SESSION = 'in_session',
  COMPLETED = 'completed',
  NO_SHOW = 'no_show',
  CANCELLED = 'cancelled',
}

export enum BookingSource {
  PUBLIC = 'public',
  WALK_IN = 'walk_in',
  ADMIN = 'admin',
  AI_ASSISTANT = 'ai_assistant',
}

export enum PaymentStatus {
  UNPAID = 'unpaid',
  PAID = 'paid',
  REFUNDED = 'refunded',
}

export enum PaymentMethod {
  CASH = 'cash',
  CARD = 'card',
  BANK_TRANSFER = 'bank_transfer',
}

export enum AttendanceStatus {
  PRESENT = 'present',
  LATE = 'late',
  ABSENT = 'absent',
}

export enum OtpPurpose {
  BOOKING_LOOKUP = 'booking_lookup',
}

export enum NotificationChannel {
  EMAIL = 'email',
  SMS = 'sms',
}

export enum NotificationType {
  CONFIRMATION = 'confirmation',
  CANCELLATION = 'cancellation',
  RESCHEDULE = 'reschedule',
  REMINDER = 'reminder',
}

export enum NotificationStatus {
  PENDING = 'pending',
  SENT = 'sent',
  FAILED = 'failed',
}
