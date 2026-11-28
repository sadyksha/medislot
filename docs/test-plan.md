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

## 6. Known gaps (not in this slice)

- Resolving affected bookings (reschedule or cancel) needs the Appointments module (owner: Urja, later slice). Until then, the admin contacts the patient directly, and the bookings stay confirmed.
- Doctor login accounts (Doctor Portal) are not created here.
- The Overview page and the public booking page are not changed by this slice.
