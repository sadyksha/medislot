import type {
  AttendanceDay,
  AttendanceListResponse,
  AttendanceStatus,
  AuditListResponse,
  AuthUser,
  PatientDetailResponse,
  PatientListResponse,
  BookingListResponse,
  BookingRow,
  BookingStatus,
  CalendarRangeResponse,
  CalendarResponse,
  Clinic,
  ClinicStatus,
  ConflictingBooking,
  Department,
  DateOverride,
  BillableBookingsResponse,
  DoctorLoginStatus,
  DoctorProfile,
  EarningsResponse,
  Invoice,
  OverrideType,
  PaymentMethod,
  WeeklyScheduleResponse,
} from 'types';
import { apiClient } from './client';

export interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
}

export interface CreateClinicPayload {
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

export interface UpdateClinicSettingsPayload {
  name?: string;
  slug?: string;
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

export const authApi = {
  login: (email: string, password: string) =>
    apiClient.post<LoginResponse>('/auth/login', { email, password }).then((r) => r.data),
  me: () => apiClient.get<AuthUser>('/auth/me').then((r) => r.data),
  logout: (refreshToken: string) =>
    apiClient.post('/auth/logout', { refreshToken }).then((r) => r.data),
  changePassword: (currentPassword: string, newPassword: string) =>
    apiClient
      .patch<{ updated: boolean }>('/auth/password', { currentPassword, newPassword })
      .then((r) => r.data),
};

export const superAdminApi = {
  listClinics: () => apiClient.get<Clinic[]>('/super-admin/clinics').then((r) => r.data),
  createClinic: (payload: CreateClinicPayload) =>
    apiClient
      .post<{ clinic: Clinic; admin: { id: string; fullName: string; email: string } }>(
        '/super-admin/clinics',
        payload,
      )
      .then((r) => r.data),
  updateClinicStatus: (id: string, status: ClinicStatus) =>
    apiClient.patch<Clinic>(`/super-admin/clinics/${id}/status`, { status }).then((r) => r.data),
  deleteClinic: (id: string) =>
    apiClient.delete<{ deleted: boolean; id: string }>(`/super-admin/clinics/${id}`).then((r) => r.data),
};

export const clinicApi = {
  getSettings: () => apiClient.get<Clinic>('/admin/clinic').then((r) => r.data),
  updateSettings: (payload: UpdateClinicSettingsPayload) =>
    apiClient.patch<Clinic>('/admin/clinic', payload).then((r) => r.data),
};

// ---------- Departments, doctors, and schedules (clinic admin) ----------

export interface DepartmentPayload {
  name?: string;
  description?: string | null;
  isActive?: boolean;
}

export interface DoctorPayload {
  fullName?: string;
  specialty?: string;
  departmentId?: string | null;
  consultationFee?: number;
  education?: string | null;
  experienceYears?: number | null;
  bio?: string | null;
  slotDurationMinutes?: number;
  isActive?: boolean;
}

export interface DoctorListFilters {
  q?: string;
  departmentId?: string;
  status?: 'active' | 'inactive' | 'all';
}

export interface WeeklyIntervalPayload {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  slotDurationMinutes?: number | null;
}

export interface OverridePayload {
  overrideDate: string;
  type: OverrideType;
  startTime?: string | null;
  endTime?: string | null;
  reason?: string | null;
  confirmConflicts?: boolean;
}

export interface OverrideMutationResponse {
  override: DateOverride;
  conflictingBookings: ConflictingBooking[];
}

export const departmentsApi = {
  list: () => apiClient.get<Department[]>('/admin/departments').then((r) => r.data),
  create: (payload: DepartmentPayload & { name: string }) =>
    apiClient.post<Department>('/admin/departments', payload).then((r) => r.data),
  update: (id: string, payload: DepartmentPayload) =>
    apiClient.patch<Department>(`/admin/departments/${id}`, payload).then((r) => r.data),
};

export const doctorsApi = {
  list: (filters: DoctorListFilters = {}) =>
    apiClient
      .get<DoctorProfile[]>('/admin/doctors', {
        params: {
          ...(filters.q ? { q: filters.q } : {}),
          ...(filters.departmentId ? { departmentId: filters.departmentId } : {}),
          ...(filters.status ? { status: filters.status } : {}),
        },
      })
      .then((r) => r.data),
  get: (id: string) => apiClient.get<DoctorProfile>(`/admin/doctors/${id}`).then((r) => r.data),
  create: (payload: DoctorPayload & { fullName: string; specialty: string }) =>
    apiClient.post<DoctorProfile>('/admin/doctors', payload).then((r) => r.data),
  update: (id: string, payload: DoctorPayload) =>
    apiClient.patch<DoctorProfile>(`/admin/doctors/${id}`, payload).then((r) => r.data),
  remove: (id: string) =>
    apiClient.delete<{ deleted: boolean; id: string }>(`/admin/doctors/${id}`).then((r) => r.data),
};

export const schedulesApi = {
  getWeekly: (doctorId: string) =>
    apiClient
      .get<WeeklyScheduleResponse>(`/admin/doctors/${doctorId}/weekly-schedule`)
      .then((r) => r.data),
  replaceWeekly: (doctorId: string, intervals: WeeklyIntervalPayload[], confirmConflicts = false) =>
    apiClient
      .put<WeeklyScheduleResponse>(`/admin/doctors/${doctorId}/weekly-schedule`, {
        intervals,
        confirmConflicts,
      })
      .then((r) => r.data),
  listOverrides: (doctorId: string, from?: string, to?: string) =>
    apiClient
      .get<DateOverride[]>(`/admin/doctors/${doctorId}/date-overrides`, {
        params: { ...(from ? { from } : {}), ...(to ? { to } : {}) },
      })
      .then((r) => r.data),
  createOverride: (doctorId: string, payload: OverridePayload) =>
    apiClient
      .post<OverrideMutationResponse>(`/admin/doctors/${doctorId}/date-overrides`, payload)
      .then((r) => r.data),
  deleteOverride: (doctorId: string, overrideId: string) =>
    apiClient
      .delete<{ deleted: boolean; id: string; availabilityRecalculated: boolean }>(
        `/admin/doctors/${doctorId}/date-overrides/${overrideId}`,
      )
      .then((r) => r.data),
};

// ---------- Doctor portal logins (clinic admin) ----------

export const doctorLoginApi = {
  get: (doctorId: string) =>
    apiClient.get<DoctorLoginStatus>(`/admin/doctors/${doctorId}/login`).then((r) => r.data),
  create: (doctorId: string, payload: { email: string; password: string }) =>
    apiClient.post<DoctorLoginStatus>(`/admin/doctors/${doctorId}/login`, payload).then((r) => r.data),
  resetPassword: (doctorId: string, password: string) =>
    apiClient
      .patch<DoctorLoginStatus>(`/admin/doctors/${doctorId}/login/password`, { password })
      .then((r) => r.data),
  setActive: (doctorId: string, isActive: boolean) =>
    apiClient
      .patch<DoctorLoginStatus>(`/admin/doctors/${doctorId}/login/status`, { isActive })
      .then((r) => r.data),
};

// ---------- Appointments (clinic admin) ----------

export interface BookingListFilters {
  date?: string;
  doctorId?: string;
  status?: BookingStatus;
  q?: string;
  page?: number;
  pageSize?: number;
}

export interface CreateAdminBookingInput {
  doctorId: string;
  date: string;
  startTime: string;
  patientName: string;
  patientPhone: string;
  patientEmail?: string;
  source?: 'admin' | 'walk_in';
  visitNotes?: string;
}

export const bookingsApi = {
  list: (filters: BookingListFilters) =>
    apiClient
      .get<BookingListResponse>('/admin/bookings', { params: filters })
      .then((r) => r.data),
  create: (input: CreateAdminBookingInput) =>
    apiClient.post<BookingRow>('/admin/bookings', input).then((r) => r.data),
  updateStatus: (id: string, status: BookingStatus) =>
    apiClient.patch<BookingRow>(`/admin/bookings/${id}/status`, { status }).then((r) => r.data),
  cancel: (id: string, reason: string) =>
    apiClient.post<BookingRow>(`/admin/bookings/${id}/cancel`, { reason }).then((r) => r.data),
  reschedule: (id: string, date: string, startTime: string) =>
    apiClient
      .post<BookingRow>(`/admin/bookings/${id}/reschedule`, { date, startTime })
      .then((r) => r.data),
};

// ---------- Master calendar (clinic admin) ----------

export const calendarApi = {
  day: (date?: string) =>
    apiClient
      .get<CalendarResponse>('/admin/calendar', { params: date ? { date } : {} })
      .then((r) => r.data),
  range: (params: { from: string; to: string; doctorId?: string }) =>
    apiClient
      .get<CalendarRangeResponse>('/admin/calendar/range', { params })
      .then((r) => r.data),
};

// ---------- Audit trail (clinic admin) ----------

export interface AuditListFilters {
  from?: string;
  to?: string;
  action?: string;
  page?: number;
  pageSize?: number;
}

export const auditApi = {
  list: (filters: AuditListFilters) =>
    apiClient.get<AuditListResponse>('/admin/audit-logs', { params: filters }).then((r) => r.data),
};

// ---------- Patient directory (clinic admin) ----------

export const patientsApi = {
  list: (params: { search?: string; page?: number; pageSize?: number }) =>
    apiClient.get<PatientListResponse>('/admin/patients', { params }).then((r) => r.data),
  get: (id: string) =>
    apiClient.get<PatientDetailResponse>(`/admin/patients/${id}`).then((r) => r.data),
};

// ---------- Attendance (clinic admin) ----------

export const attendanceApi = {
  list: (date: string, doctorId?: string) =>
    apiClient
      .get<AttendanceListResponse>('/admin/attendance', {
        params: { date, ...(doctorId ? { doctorId } : {}) },
      })
      .then((r) => r.data),
  override: (payload: { doctorId: string; date: string; status: AttendanceStatus; reason: string }) =>
    apiClient.post<AttendanceDay>('/admin/attendance', payload).then((r) => r.data),
};

// ---------- Doctor Portal (signed-in doctor) ----------

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface DoctorBookingsFilters {
  date?: string;
  from?: string;
  to?: string;
  status?: BookingStatus;
  q?: string;
  page?: number;
  pageSize?: number;
}

export const doctorPortalApi = {
  bookings: (filters: string | DoctorBookingsFilters) => {
    const params = typeof filters === 'string' ? { date: filters } : filters;
    return apiClient.get<BookingListResponse>('/doctor/bookings', { params }).then((r) => r.data);
  },
  progressBooking: (id: string, status: BookingStatus) =>
    apiClient.patch<BookingRow>(`/doctor/bookings/${id}/status`, { status }).then((r) => r.data),
  history: (from: string, to: string) =>
    apiClient
      .get<{ items: AttendanceDay[] }>('/doctor/attendance/me', { params: { from, to } })
      .then((r) => r.data),
  checkIn: (point: GeoPoint) =>
    apiClient.post<AttendanceDay>('/doctor/attendance/check-in', point).then((r) => r.data),
  checkOut: (point: GeoPoint) =>
    apiClient.post<AttendanceDay>('/doctor/attendance/check-out', point).then((r) => r.data),
  getProfile: () =>
    apiClient.get<DoctorPortalProfile>('/doctor/profile').then((r) => r.data),
  updateProfile: (payload: {
    education?: string | null;
    experienceYears?: number | null;
    bio?: string | null;
  }) => apiClient.patch<DoctorPortalProfile>('/doctor/profile', payload).then((r) => r.data),
};

export interface DoctorPortalProfile {
  id: string;
  fullName: string;
  slug: string;
  specialty: string;
  department: { id: string; name: string } | null;
  consultationFee: string;
  slotDurationMinutes: number;
  education: string | null;
  experienceYears: number | null;
  bio: string | null;
  clinic: {
    name: string;
    slug: string;
    currency: string;
    timezone: string;
  };
}

// ---------- Invoicing & earnings (clinic admin) ----------

export interface InvoiceListFilters {
  paymentStatus?: 'unpaid' | 'paid' | 'refunded';
  from?: string;
  to?: string;
}

export const invoicesApi = {
  billableBookings: (date?: string) =>
    apiClient
      .get<BillableBookingsResponse>('/admin/invoices/billable-bookings', {
        params: date ? { date } : {},
      })
      .then((r) => r.data),
  list: (filters: InvoiceListFilters = {}) =>
    apiClient
      .get<Invoice[]>('/admin/invoices', {
        params: {
          ...(filters.paymentStatus ? { paymentStatus: filters.paymentStatus } : {}),
          ...(filters.from && filters.to ? { from: filters.from, to: filters.to } : {}),
        },
      })
      .then((r) => r.data),
  create: (payload: { bookingId: string; additionalCharges?: number; additionalChargesNote?: string }) =>
    apiClient.post<Invoice>('/admin/invoices', payload).then((r) => r.data),
  markPaid: (id: string, paymentMethod: PaymentMethod) =>
    apiClient.patch<Invoice>(`/admin/invoices/${id}/payment`, { paymentMethod }).then((r) => r.data),
  earnings: (from: string, to: string) =>
    apiClient
      .get<EarningsResponse>('/admin/invoices/earnings', { params: { from, to } })
      .then((r) => r.data),
};

export interface DashboardOverview {
  date: string;
  timezone: string;
  currency: string;
  today: {
    totalBookings: number;
    confirmed: number;
    arrived: number;
    inSession: number;
    completed: number;
    noShow: number;
    cancelled: number;
    earningsPaid: number;
    weeklyEarnings: number;
    unpaidInvoicesCount: number;
    unpaidInvoicesAmount: number;
  };
  weeklyTrend: Array<{
    date: string;
    bookingsCount: number;
    completedCount: number;
    revenue: number;
  }>;
  doctorWorkload: Array<{
    doctorId: string;
    fullName: string;
    specialty: string;
    todayBookings: number;
    completedToday: number;
    weeklyBookings: number;
    weeklyRevenue: number;
  }>;
  upcomingAppointments: Array<{
    id: string;
    bookingReference: string;
    bookingDate: string;
    startTime: string;
    endTime: string;
    status: BookingStatus;
    doctorName: string;
    patientName: string;
    patientPhone: string;
  }>;
}

export const dashboardApi = {
  getOverview: (date?: string) =>
    apiClient
      .get<DashboardOverview>('/admin/dashboard', { params: date ? { date } : {} })
      .then((r) => r.data),
  exportCsv: (from?: string, to?: string) =>
    apiClient
      .get<string>('/admin/dashboard/export', {
        params: { ...(from ? { from } : {}), ...(to ? { to } : {}) },
        responseType: 'text',
      })
      .then((r) => r.data),
};

/** Returns the first human-readable message from an API error, or a fallback. */
export function getApiErrorMessage(err: unknown, fallback = 'Something went wrong'): string {
  const message = (err as { response?: { data?: { message?: string | string[] } } })?.response?.data
    ?.message;
  if (Array.isArray(message)) return message[0] ?? fallback;
  return message ?? fallback;
}

/** Returns the bookings a 409 response is asking the admin to review, if any. */
export function getConflictingBookings(err: unknown): ConflictingBooking[] | null {
  const response = (err as { response?: { status?: number; data?: { conflictingBookings?: ConflictingBooking[] } } })
    ?.response;
  if (response?.status !== 409) return null;
  return response.data?.conflictingBookings ?? null;
}
