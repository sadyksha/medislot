/** Plain-English names for audit actions. Unknown actions are shown as their raw name. */
export const AUDIT_ACTION_LABEL: Record<string, string> = {
  'doctor.created': 'Doctor added',
  'doctor.updated': 'Doctor profile updated',
  'doctor.deleted': 'Doctor removed',
  'doctor.login_created': 'Doctor login created',
  'doctor.login_password_reset': 'Doctor password reset',
  'doctor.login_disabled': 'Doctor login disabled',
  'doctor.login_enabled': 'Doctor login enabled',
  'doctor_schedule.updated': 'Weekly hours updated',
  'doctor_schedule_override.created': 'Date exception added',
  'doctor_schedule_override.deleted': 'Date exception removed',
  'department.created': 'Department added',
  'department.updated': 'Department updated',
  'booking.created': 'Booking created',
  'booking.status_changed': 'Visit status changed',
  'booking.cancelled': 'Booking cancelled',
  'booking.rescheduled': 'Booking rescheduled',
  'attendance.check_in': 'Checked in',
  'attendance.check_out': 'Checked out',
  'attendance.geofence_rejected': 'Check-in refused (outside clinic)',
  'attendance.overridden': 'Attendance overridden',
  'clinic.settings_updated': 'Clinic settings updated',
};

/** Choices for the action filter on the audit page. */
export const AUDIT_ACTION_OPTIONS = Object.keys(AUDIT_ACTION_LABEL);

export function auditActionLabel(action: string): string {
  if (AUDIT_ACTION_LABEL[action]) return AUDIT_ACTION_LABEL[action];
  const words = action.replace(/[._]/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const ROLE_LABEL: Record<string, string> = {
  clinic_admin: 'Clinic admin',
  doctor: 'Doctor',
  super_admin: 'Super admin',
  system: 'System',
};

export function actorRoleLabel(role: string): string {
  return ROLE_LABEL[role] ?? role;
}

/** Short "key: value" summary of the metadata. Nested values and long strings are skipped. */
export function summarizeMetadata(metadata: Record<string, unknown> | null): string {
  if (!metadata) return '';
  return Object.entries(metadata)
    .filter(([, v]) => ['string', 'number', 'boolean'].includes(typeof v) && String(v).length <= 60)
    .slice(0, 4)
    .map(([k, v]) => `${k}: ${String(v)}`)
    .join(' · ');
}
