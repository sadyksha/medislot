// Request and response shapes for the HTTP API (all JSON, camelCase).
// Keep these in sync with the Nest DTOs and the Swagger docs at /api/docs.

import type { ClinicStatus, UserRole } from './enums';

export interface HealthResponse {
  status: 'ok' | 'degraded';
  service: string;
  database: 'connected' | 'disconnected';
  timestamp: string;
}

// ---- Auth -----------------------------------------------------------------

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RefreshRequest {
  refreshToken: string;
}

export interface AuthUserSummary {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  clinicId: string | null;
}

export interface AuthTokensResponse {
  accessToken: string;
  refreshToken: string;
  user: AuthUserSummary;
}

export interface MeResponse extends AuthUserSummary {
  lastLoginAt: string | null;
  clinic: {
    id: string;
    name: string;
    slug: string;
    status: ClinicStatus;
    timezone: string;
    currency: string;
  } | null;
}

// ---- Clinic (Clinic Admin) -------------------------------------------------

export interface ClinicSettings {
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
}

export interface UpdateClinicSettingsRequest {
  name?: string;
  address?: string | null;
  phone?: string | null;
  timezone?: string;
  workingDays?: number[];
  currency?: string;
  latitude?: number | null;
  longitude?: number | null;
  attendanceRadiusMeters?: number;
  themePrimaryColor?: string | null;
  themeAccentColor?: string | null;
}

// ---- Super Admin -----------------------------------------------------------

export interface ClinicSummary extends ClinicSettings {
  metrics: {
    doctorsCount: number;
    bookingsCount: number;
  };
}

export interface CreateClinicRequest {
  name: string;
  slug: string;
  status?: ClinicStatus;
  address?: string;
  phone?: string;
  timezone?: string;
  workingDays?: number[];
  currency?: string;
  adminName: string;
  adminEmail: string;
  adminPassword: string;
}

export interface UpdateClinicStatusRequest {
  status: ClinicStatus;
}

// ---- Public booking (patients, no login) ------------------------------------

export interface PublicClinicInfo {
  name: string;
  slug: string;
  address: string | null;
  phone: string | null;
  timezone: string;
  currency: string;
  workingDays: number[];
  theme: {
    primaryColor: string | null;
    accentColor: string | null;
  };
}

export interface PublicDoctor {
  id: string;
  fullName: string;
  slug: string;
  specialty: string;
  consultationFee: number;
  education: string | null;
  experienceYears: number | null;
  bio: string | null;
  slotDurationMinutes: number;
  department: { id: string; name: string } | null;
}

export interface PublicSlot {
  startTime: string; // HH:mm, clinic-local
  endTime: string; // HH:mm, clinic-local
}

export interface PublicSlotsResponse {
  date: string; // YYYY-MM-DD, clinic-local
  timezone: string;
  slotDurationMinutes: number;
  slots: PublicSlot[];
}

export interface CreatePublicBookingRequest {
  doctorId: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  patient: {
    fullName: string;
    phone: string;
    email: string; // Required. Used to find bookings later with an emailed code.
  };
  visitNotes?: string;
  idempotencyKey: string;
}

export interface PublicBookingConfirmation {
  reference: string;
  status: string;
  date: string;
  startTime: string;
  endTime: string;
  timezone: string;
  visitNotes: string | null;
  clinic: { name: string; slug: string };
  doctor: { id: string; fullName: string; specialty: string };
  patient: { fullName: string; phone: string } | null;
  createdAt: string;
  /** true when the same idempotency key was submitted before and this is the original booking. */
  replayed: boolean;
}
