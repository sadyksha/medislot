# Test plan: Doctors, departments, schedules, and date overrides

Owner: Urja. Branch: `feature/doctor-schedules`.

This document lists the acceptance criteria for the clinic admin slice of doctor management. Each
criterion is marked with how it is verified:

- **Auto (unit)**: `apps/api/src/**/*.spec.ts`, run with `pnpm --filter @medislot/api test`
- **Auto (e2e)**: `apps/api/test/doctors-schedules.e2e-spec.ts`, run with `pnpm --filter @medislot/api test:e2e`. Real HTTP and MySQL.
- **Manual**: checked by hand in the admin UI before the PR is merged

## 1. Departments

| # | Criterion | Verification |
|---|-----------|--------------|
| D1 | Admin can create a department with a name of 2 to 120 characters | Auto (e2e) |
| D2 | Department names are unique per clinic. A duplicate returns 409. | Auto (e2e) |
| D3 | The list shows each department's doctor count, excluding removed doctors | Auto (e2e, partly) / Manual |
| D4 | A deactivated department cannot be assigned to a new or edited doctor (400) | Auto (e2e) |
| D5 | Every department write is recorded in `audit_logs` | Auto (e2e) |

## 2. Doctors

| # | Criterion | Verification |
|---|-----------|--------------|
| P1 | Creating a doctor generates a slug. Two doctors with the same name get `slug` and `slug-2`. | Auto (e2e) |
| P2 | Slot length must be a multiple of 5 between 5 and 120 minutes (400 otherwise) | Auto (e2e), rule unit tested |
| P3 | Search matches name or specialty. Filters by department and active status. | Auto (e2e) / Manual |
| P4 | Clearing the department (set to none) is saved. A loaded relation must not override it. | Auto (e2e) |
| P5 | Doctors from another clinic return 404 for read, update, schedule, and override routes | Auto (e2e) |
| P6 | Doctor users and other roles get 403 on all `/admin/doctors` routes | Auto (e2e) |
| P7 | Removing a doctor with upcoming bookings returns 409 with `upcomingBookingsCount`. Nothing is cancelled. | Auto (e2e) |
| P8 | Removing a doctor with no upcoming bookings is a soft delete. The doctor is then 404 on read. | Auto (e2e) |
| P9 | Inactive doctors do not appear in public booking | Manual (public booking page) |

## 3. Weekly schedule

| # | Criterion | Verification |
|---|-----------|--------------|
| W1 | Save replaces the whole week. Days not listed are off. | Auto (e2e) |
| W2 | Overlapping intervals on the same day are rejected (400) | Auto (unit + e2e) |
| W3 | End time must be after start time. Malformed times are rejected (400). | Auto (unit + e2e) |
| W4 | At most 6 intervals per day. Slot length must fit inside the interval. | Auto (unit) |
| W5 | Days the clinic is closed (`workingDays`) cannot have working hours (400) | Auto (unit) / Manual |
| W6 | If a confirmed booking falls outside the new hours, the save returns 409 with the bookings listed | Auto (unit + e2e) |
| W7 | With `confirmConflicts: true` the schedule saves and the listed bookings stay confirmed | Auto (e2e) |
| W8 | The UI shows the affected bookings (date, time, patient, phone, reference) before saving. It never saves silently. | Manual |
| W9 | Copy-to-days copies intervals and slot length. Save is still required. | Manual |
| W10 | Unsaved changes are marked, and Discard restores the saved hours | Manual |

## 4. Date overrides

| # | Criterion | Verification |
|---|-----------|--------------|
| O1 | A day off makes public slots for that date empty | Auto (e2e) |
| O2 | Removing a day off makes the date bookable again | Auto (e2e) |
| O3 | Custom hours replace weekly hours for that date only | Auto (unit: `effectiveWindows`) |
| O4 | A blocked slot removes only the overlapping time. Touching edges do not count as overlap. | Auto (unit + e2e) |
| O5 | Adding an exception over a confirmed booking returns 409 with the bookings listed. Confirming keeps the booking. | Auto (unit + e2e) |
| O6 | Unblocking restores the slots in the freed range | Auto (e2e) |
| O7 | Past dates cannot be added (400). Missing times for custom hours or blocked slots return 400. | Auto (e2e) |
| O8 | Past overrides cannot be removed (400) | Auto (e2e, rule in service) |
| O9 | Another clinic cannot remove an override (404) | Auto (e2e) |
| O10 | The UI asks for confirmation before removing an exception | Manual |

## 5. Cross-cutting

| # | Criterion | Verification |
|---|-----------|--------------|
| X1 | Every write (department, doctor, schedule, override, delete) writes an `audit_logs` row in the same transaction | Auto (e2e, checks action names) |
| X2 | Times are clinic-local. "Today" and "past" use the clinic timezone. | Auto (unit: `clinicClock`) |
| X3 | Schedule and override writes lock the doctor row, so they serialize with booking transactions | Code review (`SchedulesService`, `findDoctor(lock)`) |
| X4 | Typecheck, lint (for this slice), and build pass for API and web | Manual / CI (CI deferred) |

## 6. Appointments: bookings management (staff)

Owner: Urja. Branch: `feature/attendance-and-bookings`. Covers `/api/admin/bookings` only. Automated tests are in `apps/api/src/modules/bookings/booking-rules.spec.ts` and `apps/api/test/bookings.e2e-spec.ts`.

| # | Criterion | Verification |
|---|-----------|--------------|
| B1 | A day lists its bookings in time order, with doctor and patient details | Auto (e2e) |
| B2 | With no date, the list defaults to today (clinic-local) | Auto (e2e) |
| B3 | Results are paged (default 20, maximum 100) with a total | Auto (e2e) |
| B4 | A range needs both `from` and `to`, cannot end before it starts, and cannot exceed 93 days (400) | Auto (unit + e2e) |
| B5 | Search matches patient name, phone, or booking reference. `%` and `_` are plain text. | Auto (unit + e2e) |
| B6 | A doctor user gets 403 on every `/admin/bookings` route | Auto (e2e) |
| B7 | Progress is one step at a time: confirmed to arrived or no-show, arrived to in session or no-show, in session to completed. Other moves return 409. | Auto (unit + e2e) |
| B8 | Cancelled cannot be set through the progress route (400). Cancel has its own route. | Auto (e2e) |
| B9 | Cancelling a confirmed booking frees its slot for patients at once | Auto (e2e) |
| B10 | Only a confirmed booking can be cancelled or rescheduled. Others return 409. | Auto (unit + e2e) |
| B11 | Past bookings cannot be cancelled or rescheduled (409), and cannot be moved to a past date (400) | Auto (e2e) |
| B12 | Reschedule keeps the same doctor. It cancels the old booking and creates a new one with a new reference, linked by `rescheduledFromId`. | Auto (e2e) |
| B13 | If the new slot is taken, the reschedule returns 409 and the original booking stays confirmed (the transaction rolls back) | Auto (e2e) |
| B14 | Rescheduling to the same date and time returns 400 | Auto (e2e) |
| B15 | Every status change, cancel, and reschedule writes an `audit_logs` row | Auto (e2e) |
| B16 | Another clinic's booking returns 404 on every route | Auto (e2e) |
| B17 | The new booking never copies the old `idempotency_key` (it is unique) | Code review (`BookingsService.reschedule`) |

Not in this slice: walk-in creation, the master calendar, and patient-side cancel and reschedule (Ramu, after OTP lookup). The staff screen at `/admin/bookings` is covered in section 9.

## 7. Attendance: geolocation check-in and monitoring

Owner: Urja. Branch: `feature/attendance-and-bookings`. Covers `/api/doctor/attendance` (Doctor Portal) and `/api/admin/attendance` (monitoring and overrides). Automated tests are in `apps/api/src/modules/attendance/attendance-rules.spec.ts` and `apps/api/test/attendance.e2e-spec.ts`.

| # | Criterion | Verification |
|---|-----------|--------------|
| A1 | A doctor check-in or check-out is refused (403) when the browser location is outside the clinic radius. The refusal is audited. | Auto (e2e) |
| A2 | The server recalculates the distance. It does not trust the browser's answer alone. | Auto (e2e) |
| A3 | A point exactly on the radius counts as inside. A point just outside is refused. | Auto (unit + e2e) |
| A4 | A check-in records the time, coordinates, distance, and `geofence_verified = true` | Auto (e2e) |
| A5 | One check-in per doctor per day (409) | Auto (e2e) |
| A6 | Check-out needs a check-in first (409), and only one check-out per day (409) | Auto (e2e) |
| A7 | Check-in is `late` after the scheduled start plus 10 minutes, and `present` otherwise. No schedule means `present`. | Auto (unit) |
| A8 | A past day the doctor was rostered for, with no record, shows `absent` (derived) | Auto (unit + e2e) |
| A9 | Today and future days with no record show no status yet | Auto (unit + e2e) |
| A10 | A day off (override) is not counted as absent | Code review (`buildDays`) |
| A11 | A doctor login with no linked doctor profile is refused (403) | Auto (e2e) |
| A12 | If the clinic has no location set up, check-in returns 409 with a clear message | Auto (e2e) |
| A13 | Monitoring lists every doctor for each day, filterable by doctor. Ranges are at most 31 days. | Auto (unit + e2e) |
| A14 | An override needs a reason of at least 3 characters (400), cannot be for a future date (400), and is audited with the previous status | Auto (e2e) |
| A15 | Overrides are marked `is_manual_override` and show the reason | Auto (e2e) |
| A16 | Another clinic's doctor returns 404 on monitoring and override | Auto (e2e) |
| A17 | A doctor can see only their own history, with absences | Auto (e2e) |

Known limitations: check-out after midnight is not linked to the previous day's check-in yet. The check-in is matched to the clinic-local date on which it was made.

## 9. Doctor Portal: logins, portal, and staff screens

Owner: Urja. Covers `/api/admin/doctors/:id/login`, `/api/doctor/bookings`, and the web screens `/admin/bookings`, `/admin/attendance`, `/admin/doctors/:id` (login card), and `/doctor`. Automated tests are in `apps/api/test/doctor-login.e2e-spec.ts` and `apps/api/test/bookings.e2e-spec.ts` (doctor portal block).

| # | Criterion | Verification |
|---|-----------|--------------|
| P1 | An admin creates a login for a doctor with an initial password of 10 to 72 characters. The password is never returned or audited. | Auto (e2e) |
| P2 | A doctor can have only one login (409). An email already in use is refused (409). | Auto (e2e) |
| P3 | Another clinic's doctor returns 404 on every login route. A doctor user gets 403 on admin routes. | Auto (e2e) |
| P4 | The new doctor can sign in, reaches `/api/doctor/bookings`, and sees only their own bookings for the day | Auto (e2e) |
| P5 | Reset password: the old password fails and existing sessions are signed out (refresh tokens revoked) | Auto (e2e) |
| P6 | Disable: sign-in is refused and refresh tokens are revoked. Enable restores sign-in. Setting the same state again writes no audit row. | Auto (e2e) |
| P7 | A doctor progresses their own visit (arrived, in session, completed, no-show). The audit row records the doctor role. | Auto (e2e) |
| P8 | A doctor cannot see or progress another doctor's booking (404). Cancel and reschedule are refused to a doctor (403). | Auto (e2e) |
| P9 | A login with no linked profile is refused on the portal (403) | Auto (e2e) |
| P10 | Doctor login card on the doctor page: create, generate a password, reset, disable and enable | Manual |
| P11 | Doctor signs in and lands on `/doctor`. Staff are sent away from `/doctor`. | Manual |
| P12 | Appointments screen: filter by date, doctor, status, and search. Progress a visit, cancel, and reschedule with the public slot list. | Manual |
| P13 | Attendance screen: a day's list, the verified/not-verified location, and an override that needs a reason | Manual |
| P14 | Doctor Portal check-in and check-out ask for the browser location. Outside the clinic radius, the server refuses with the distance. | Manual (needs a phone or laptop near the clinic, and location allowed) |

Known limitation: sessions are JWTs. A disabled or reset login keeps its current access token until that token expires. Its refresh token is revoked at once, so it cannot be renewed. A per-request check against the database is not in this slice.

## 10. Master calendar

Owner: Urja. Covers `GET /api/admin/calendar?date=YYYY-MM-DD` and the web screen `/admin/calendar`. Automated tests are in `apps/api/test/calendar.e2e-spec.ts`. The screen is read-only. Changes go through the bookings routes in section 6.

| # | Criterion | Verification |
|---|-----------|--------------|
| C1 | With no date, the calendar shows today in the clinic timezone, with `isToday = true` | Auto (e2e) |
| C2 | Every doctor in the clinic has a column. Another clinic's doctors do not appear. | Auto (e2e) |
| C3 | Each column lists bookings and free times in time order. Each booking shows the patient, status, and reference. | Auto (e2e) |
| C4 | A booked time is never offered as free | Auto (e2e) |
| C5 | A cancelled booking's time appears as free again | Auto (e2e) |
| C6 | Status counts exclude cancelled bookings | Auto (e2e) |
| C7 | A deactivated doctor's bookings stay on the calendar, and the column is marked inactive | Auto (e2e) |
| C8 | A past day shows its bookings, and no free times | Auto (e2e) |
| C9 | A date that is not a real calendar day returns 400 | Auto (e2e) |
| C10 | A doctor user gets 403 | Auto (e2e) |
| C11 | "Show free times" hides free rows and keeps bookings. Previous, Next, and Today move the date. | Manual |

Not in this slice: a week view, click-through from a booking to its detail, and drag-to-reschedule.


## 8. Known gaps (not in this slice)

- Patient-side reschedule and cancel (Ramu's OTP lookup) will reuse the staff endpoints above. The patient flow is not built yet.
- Notifications for cancel and reschedule are not sent yet.
- Cancelling a booking that already has an invoice is not blocked yet. This needs the invoices branch merged, and the rule should be agreed with Ramu.
- Attendance tests for doctor logins still link the login to the profile directly in the database. The login API is covered in section 9.
- The Overview page and the public booking page are not changed by this slice.

## 11. Audit trail viewer

Owner: Urja. Covers `GET /api/admin/audit-logs` and the web screen `/admin/audit`. Automated tests are in `apps/api/test/audit.e2e-spec.ts` and `apps/api/src/modules/audit/audit-range.spec.ts`. The viewer is read-only. Entries are written by `recordAudit` in the same transaction as each change.

| # | Criterion | Verification |
|---|-----------|--------------|
| U1 | With no range, the trail covers the last seven clinic days ending today | Auto (e2e) |
| U2 | Entries are newest first, and each shows who did it (name and role) | Auto (e2e) |
| U3 | The action filter returns only that action | Auto (e2e) |
| U4 | A clinic never sees another clinic's entries | Auto (e2e) |
| U5 | A login password never appears in an entry or response | Auto (e2e) |
| U6 | Results are paged (default 25, maximum 100) with a total that counts every match | Auto (e2e) |
| U7 | A reversed range, a range over 31 days, or a bad action name returns 400 | Auto (e2e) |
| U8 | A date that is not a real calendar day returns 400 | Auto (e2e) |
| U9 | A doctor user gets 403 | Auto (e2e) |
| U10 | Day boundaries follow the clinic timezone (for example Nepal, UTC+5:45) | Auto (unit) |
| U11 | Filter by type of change, the From and To dates, and paging work on the screen | Manual |

Known limitation: the viewer lists entries but does not link a record to its screen yet. Entries for removed records keep their id.

## 12. Patient directory

Owner: Urja. Covers `GET /api/admin/patients` and `GET /api/admin/patients/:id`, and the web screen `/admin/patients`. Automated tests are in `apps/api/test/patients.e2e-spec.ts`. The directory is read-only: patients are created by bookings.

| # | Criterion | Verification |
|---|-----------|--------------|
| P-D1 | The list shows only this clinic's patients, sorted by name | Auto (e2e) |
| P-D2 | Visit counts and last visit skip cancelled bookings | Auto (e2e) |
| P-D3 | Search matches part of the name or phone, case-insensitively | Auto (e2e) |
| P-D4 | LIKE wildcards (`%`, `_`) in the search are treated as plain text | Auto (e2e) |
| P-D5 | Results are paged, and the total counts every match | Auto (e2e) |
| P-D6 | A page size over 100 returns 400 | Auto (e2e) |
| P-D7 | A doctor login gets 403, and no token gets 401 | Auto (e2e) |
| P-D8 | The detail view lists every booking, newest first, including cancelled ones | Auto (e2e) |
| P-D9 | A patient from another clinic returns 404, and a non-UUID id returns 400 | Auto (e2e) |
| P-D10 | Search, paging, and opening a patient show the right visits on the screen | Manual |

Known limitation: the detail view shows the latest 50 bookings. The count still shows the full total.
