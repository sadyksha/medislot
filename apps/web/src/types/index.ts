export type UserRole = 'super_admin' | 'clinic_admin' | 'doctor';
export type ClinicStatus = 'demo' | 'active' | 'blocked';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  clinicId: string | null;
  lastLoginAt?: string | null;
  clinic?: {
    id: string;
    name: string;
    slug: string;
    status: ClinicStatus;
    timezone: string;
    currency: string;
  } | null;
}

export interface Clinic {
  id: string;
  name: string;
  slug: string;
  status: ClinicStatus;
  address: string | null;
  phone: string | null;
  timezone: string;
  workingDays: number[];
  currency: string;
  latitude: string | null;
  longitude: string | null;
  attendanceRadiusMeters: number;
  themePrimaryColor: string | null;
  themeAccentColor: string | null;
  createdAt: string;
  updatedAt: string;
  metrics?: {
    doctorsCount: number;
    bookingsCount: number;
  };
}

export interface Department {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
  doctorsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface DoctorProfile {
  id: string;
  fullName: string;
  slug: string;
  specialty: string;
  departmentId: string | null;
  department: { id: string; name: string } | null;
  consultationFee: number;
  education: string | null;
  experienceYears: number | null;
  bio: string | null;
  slotDurationMinutes: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

/** A working interval as returned by the API. Times are "HH:mm". */
export interface WeeklyInterval {
  id?: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  slotDurationMinutes: number | null;
}

export type OverrideType = 'day_off' | 'custom_hours' | 'blocked_slot';

export interface DateOverride {
  id: string;
  doctorId: string;
  overrideDate: string;
  type: OverrideType;
  startTime: string | null;
  endTime: string | null;
  reason: string | null;
  createdAt: string;
}

/** An existing booking that a schedule or override change would affect. */
export interface ConflictingBooking {
  id: string;
  bookingReference: string;
  bookingDate: string;
  startTime: string;
  endTime: string;
  status: string;
  patientName: string | null;
  patientPhone: string | null;
}

export interface WeeklyScheduleResponse {
  doctorId: string;
  clinicWorkingDays: number[];
  intervals: WeeklyInterval[];
  conflictingBookings: ConflictingBooking[];
}
