import type { AuthUser, Clinic, ClinicStatus } from 'types';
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
