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
