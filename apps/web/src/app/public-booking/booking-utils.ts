/**
 * Helpers for the patient booking flow. Dates are clinic-local YYYY-MM-DD strings, so all
 * calendar arithmetic is done in UTC to avoid the browser's own timezone shifting a date.
 */

export const PHONE_RE = /^\+?[0-9\s\-().]{7,25}$/;
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MAX_NOTES_LENGTH = 500;

export interface PatientDetails {
  fullName: string;
  phone: string;
  email: string;
  visitNotes: string;
}

export type PatientErrors = Partial<Record<keyof PatientDetails, string>>;

export const EMPTY_PATIENT: PatientDetails = { fullName: '', phone: '', email: '', visitNotes: '' };

export function validateDetails(v: PatientDetails): PatientErrors {
  const errors: PatientErrors = {};
  if (v.fullName.trim().length < 2) errors.fullName = 'Enter your full name.';
  if (!PHONE_RE.test(v.phone.trim())) {
    errors.phone = 'Enter a valid phone number, with digits only and an optional leading +.';
  }
  if (!v.email.trim()) {
    errors.email = 'Enter your email. We send your booking code here.';
  } else if (!EMAIL_RE.test(v.email.trim())) {
    errors.email = 'Enter a valid email address.';
  }
  if (v.visitNotes.length > MAX_NOTES_LENGTH) errors.visitNotes = `Keep notes under ${MAX_NOTES_LENGTH} characters.`;
  return errors;
}

/** Today's date in the clinic's timezone, YYYY-MM-DD. */
export function clinicToday(timeZone: string, now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** 0 = Sunday .. 6 = Saturday, for a clinic-local date. */
export function weekdayOfIso(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

const UTC = 'UTC';

export function formatDateLong(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: UTC,
  });
}

export function formatDateShort(iso: string): { weekday: string; dayMonth: string } {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return {
    weekday: date.toLocaleDateString('en-GB', { weekday: 'short', timeZone: UTC }),
    dayMonth: date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: UTC }),
  };
}

export function formatMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

/** Client-generated key for POST /bookings. Reused on retry so the server returns the same booking. */
export function newIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // Fallback for non-secure origins (for example, a phone on the LAN). Length is within 8 to 64.
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}-${Math.random().toString(36).slice(2, 12)}`;
}
