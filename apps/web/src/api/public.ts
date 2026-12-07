import axios from 'axios';
import type {
  CreatePublicBookingRequest,
  PublicBookingConfirmation,
  PublicClinicInfo,
  PublicDoctor,
  PublicSlotsResponse,
} from '@medislot/shared';

/**
 * Patient-facing calls. Deliberately separate from the admin client: patients are never logged in,
 * so these requests must not carry a token or trigger the admin refresh flow.
 */
const publicClient = axios.create({
  baseURL: '/api/public',
  headers: { 'Content-Type': 'application/json' },
});

const base = (slug: string) => `/${encodeURIComponent(slug)}`;

export const publicApi = {
  getInfo: (slug: string) =>
    publicClient.get<PublicClinicInfo>(`${base(slug)}/info`).then((r) => r.data),

  listDoctors: (slug: string) =>
    publicClient.get<PublicDoctor[]>(`${base(slug)}/doctors`).then((r) => r.data),

  getSlots: (slug: string, doctorId: string, date: string) =>
    publicClient
      .get<PublicSlotsResponse>(`${base(slug)}/slots`, { params: { doctorId, date } })
      .then((r) => r.data),

  createBooking: (slug: string, body: CreatePublicBookingRequest) =>
    publicClient
      .post<PublicBookingConfirmation>(`${base(slug)}/bookings`, body)
      .then((r) => r.data),

  /** Always answers the same way, so it does not reveal whether the email has bookings. */
  requestLookupCode: (slug: string, email: string) =>
    publicClient
      .post<{ message: string }>(`${base(slug)}/lookup/request-code`, { email })
      .then((r) => r.data),

  verifyLookupCode: (slug: string, email: string, code: string) =>
    publicClient
      .post<PatientBookingLookup>(`${base(slug)}/lookup/verify-code`, { email, code })
      .then((r) => r.data),

  getBookingByReference: (slug: string, reference: string) =>
    publicClient
      .get<PublicBookingByReference>(`${base(slug)}/bookings/${encodeURIComponent(reference.trim())}`)
      .then((r) => r.data),

  cancelBookingByReference: (slug: string, reference: string, reason?: string) =>
    publicClient
      .post<PublicBookingByReference>(
        `${base(slug)}/bookings/${encodeURIComponent(reference.trim())}/cancel`,
        reason ? { reason } : {},
      )
      .then((r) => r.data),

  rescheduleBookingByReference: (slug: string, reference: string, date: string, startTime: string) =>
    publicClient
      .post<PublicBookingByReference>(
        `${base(slug)}/bookings/${encodeURIComponent(reference.trim())}/reschedule`,
        { date, startTime },
      )
      .then((r) => r.data),

  chatAssistant: (slug: string, messages: Array<{ role: 'user' | 'assistant'; content: string }>) =>
    publicClient
      .post<{ reply: string; booking: PublicBookingConfirmation | null }>(
        `${base(slug)}/assistant/chat`,
        { messages },
      )
      .then((r) => r.data),
};

export interface PublicBookingByReference {
  reference: string;
  status: string;
  date: string;
  startTime: string;
  endTime: string;
  timezone: string;
  visitNotes: string | null;
  cancellationReason: string | null;
  clinic: { name: string; slug: string };
  doctor: { id: string; fullName: string; specialty: string } | null;
  patient: { fullName: string } | null;
  createdAt: string;
}

export interface LookupBooking {
  reference: string;
  status: string;
  bookingDate: string;
  startTime: string;
  endTime: string;
  isPast: boolean;
  doctor: { fullName: string; specialty: string };
}

export interface PatientBookingLookup {
  email: string;
  clinic: { name: string; phone: string | null };
  bookings: LookupBooking[];
}

export function getHttpStatus(err: unknown): number | undefined {
  return (err as { response?: { status?: number } })?.response?.status;
}
