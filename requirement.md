# MediSlot - Project Overview & Requirements

## 1. Problem Statement & Project Overview

Many small and medium-sized independent clinics still manage patient appointments manually through phone calls, messaging apps, and spreadsheets. This leads to frequent double-bookings, missed schedule updates when doctors take time off, long response times for patients, and lack of visibility into daily clinic workload.

**MediSlot** is a multi-tenant clinic management and online appointment booking platform built to solve this problem. It allows independent clinics to manage their doctors, schedules, and appointments in isolated workspaces while giving patients a fast, self-service online booking experience without needing to create an account.

### Stakeholders & User Groups

- **Super Admins:** Onboard and manage clinics on the platform, provision clinic admin accounts, and control clinic lifecycle status (demo, active, or blocked).
- **Clinic Admins & Staff:** Configure clinic profile, working days, timezone, location geofence, and branding; manage doctors, weekly schedules, and date-specific exceptions; view the master calendar; monitor doctor attendance; handle walk-in and online bookings; manage invoices; and review clinic patient records and reports.
- **Doctors:** Sign in to their dedicated Doctor Portal to view their own daily and upcoming appointments, update appointment progress, and record geolocation-verified check-in and check-out attendance at the clinic.
- **Patients (Public Users):** Access a clinic's or doctor's shareable booking link, check live availability, book appointments, verify their identity to view, reschedule, or cancel their own bookings, download confirmation slips, and get booking guidance via an AI assistant.

---

## 2. Core Features

### 2.1 Multi-Tenant Clinic Management (Super Admin)

- Onboard new clinics with a unique shareable booking link and an initial Clinic Admin account.
- View all registered clinics with summary metrics and current status.
- Activate, set to demo, block, or remove clinics.
- Enforce strict data isolation so each clinic can only access its own doctors, schedules, bookings, and patients.

### 2.2 Clinic Operations & Scheduling (Clinic Admin)

- **Dashboard & Reporting:** At-a-glance daily appointment counts, total daily earnings per clinic, weekly booking and revenue trends, doctor workload, upcoming appointments, and exportable booking/revenue summaries.
- **Clinic Settings:** Manage clinic name, public booking link, address, phone number, timezone, working days, currency, clinic location coordinates and allowed attendance radius, and custom brand theme colors.
- **Doctor & Department Management:** Add, edit, view, and remove doctors with their department/specialty, consultation fee, education, experience, and doctor portal login credentials.
- **Doctor Attendance Monitoring:** View daily and monthly attendance records for every doctor (present, late, absent, check-in and check-out timestamps) with geofence verification status and audited manual override if needed.
- **Invoicing & Daily Earnings:** Generate simple appointment invoices/receipts based on consultation fees (with optional additional charges), track payment status (unpaid, paid, refunded) and payment method (cash, card, bank transfer), download PDF receipts, and view total daily and weekly earnings per clinic and per doctor.
- **Weekly Availability Schedules:** Configure recurring weekly availability windows and appointment durations per doctor.
- **Date-Specific Overrides & Blocking:** Block or unblock full days or specific time periods for doctor leave, holidays, or special open hours, with warnings when an override conflicts with existing bookings.
- **Interactive Master Calendar:** Day, week, and month calendar views across all doctors or filtered by a single doctor, allowing staff to create walk-in bookings and update appointments directly.
- **Bookings Management:** Searchable, filterable (by date, date range, doctor, and status), and paginated bookings list supporting appointment progress tracking (confirmed, arrived, in session, completed, no-show, or cancelled), rescheduling, and cancellation.
- **Patient Directory:** Clinic-specific patient directory with search and individual appointment history.
- **Activity & Audit Trail:** Record key administrative and booking actions (creation, updates, cancellations, schedule changes) for accountability.

### 2.3 Doctor Portal & Geolocation Attendance (Doctors)

- **Doctor Login & Personal Schedule:** Dedicated portal where doctors sign in to view only their own daily and upcoming appointments and update consultation status (arrived, in session, completed).
- **Geolocation-Verified Check-In & Check-Out:** Doctors check in and check out at the clinic using browser geolocation; the system verifies that the doctor is within the clinic's configured radius before recording attendance, preventing remote check-ins.
- **Attendance History:** Doctors can view their own check-in/check-out logs and attendance status (present, late, or absent).

### 2.4 Public Self-Service Booking (Patients)

- **Shareable Clinic & Doctor Booking Links:** Each clinic receives a unique public booking page styled with its brand theme, plus direct booking links for individual doctors.
- **5-Step Booking Flow:**
  1. **Identity:** Enter phone number or email to continue as a new or returning patient.
  2. **Doctor Selection:** Browse and filter clinic doctors by name or specialty with upcoming availability indicators.
  3. **Date & Time Selection:** Interactive monthly calendar and live available time-slot picker respecting clinic working days, doctor schedules, date overrides, timezone, and existing bookings.
  4. **Patient Details:** Enter or confirm patient name, phone number, optional email, and brief visit notes.
  5. **Confirmation:** Instant booking confirmation with a unique reference and downloadable PDF booking slip.
- **Verified Booking Lookup, Rescheduling & Cancellation:** Patients verify their identity using a short-lived one-time passcode (OTP) to view their upcoming bookings, download slips, reschedule to another open slot, or cancel an appointment (automatically releasing the slot).
- **Notifications & Reminders:** Automated booking confirmation and cancellation notifications.
- **AI Booking Assistant:** Built-in conversational assistant that helps patients check doctors, find available slots, and complete bookings, with clear user disclosure and privacy safeguards.

---

## 3. Non-Functional Requirements

- **Security & Privacy:** Encrypted password storage, token-based authentication, role-based access control, OTP verification for public booking lookups, rate limiting on public endpoints, and strict tenant data isolation.
- **Data Minimization & Ethics:** Collect only the contact and scheduling details necessary for appointment booking -avoiding unnecessary sensitive medical records — and request geolocation strictly at check-in/check-out with clear user consent (never continuous background tracking).
- **Reliability & Concurrency:** Prevent double-bookings and duplicate submissions even when multiple patients attempt to book the same slot simultaneously, using transactional database checks and idempotent booking handling.
- **Timezone Accuracy:** All scheduling and availability calculations respect the clinic's configured timezone.
- **Usability & Accessibility:** Responsive layouts for desktop and mobile devices, clear loading/error/validation feedback, keyboard navigation, and accessible form/modal controls.
- **Sustainability & Performance:** Efficient server-side pagination and aggregation to minimize unnecessary data transfer and resource usage.

---

## 4. Project Scope & Out-of-Scope Boundaries

### In Scope

- Multi-tenant clinic onboarding, admin operations portal, doctor portal with geolocation-verified attendance, doctor scheduling and overrides, public self-service booking, verified booking lookup/cancellation/rescheduling, consultation invoicing and daily clinic earnings tracking, audit logging, automated testing, and CI/CD.

### Out of Scope

- Full Electronic Medical Records (EMR), clinical diagnoses, prescriptions, or laboratory management.
- Online payment gateway integration (e.g., card processing) or insurance claims management.
- Complex distributed microservices (a modular monolith is intentionally chosen for maintainability and Level 5 scope feasibility).

---

## 5. Tech Stack

- **Frontend:** React, TypeScript, Vite, Tailwind CSS, and FullCalendar.
- **Backend:** NestJS, TypeScript, TypeORM, JWT authentication, and Swagger API documentation.
- **Database & Infrastructure:** MySQL 8.0 , organized in a Turborepo monorepo.

---

## 6. User Roles & Capabilities

| Role | Area | Capabilities |
|---|---|---|
| **Super Admin** | Super Admin Portal | Sign in, view all clinics, onboard clinics with admin accounts, update clinic status, and remove clinics |
| **Clinic Admin** | Clinic Admin Portal | Sign in, view dashboard and daily earnings reports, configure clinic settings, geofence location, and branding, manage doctors, weekly schedules, date overrides, attendance records, calendar, bookings, invoices, patients, and audit history |
| **Doctor** | Doctor Portal | Sign in, view personal daily/upcoming appointments, update consultation status, record geolocation-verified check-in/check-out attendance, and view personal attendance history |
| **Public / Patient** | Public Booking Site | View landing page, book via clinic or doctor link, verify identity via OTP to view/reschedule/cancel bookings, download PDF confirmations, and use the AI booking assistant |

---

## 7. Engineering, Quality & Delivery Practices

- **Agile & Iterative Delivery:** Sprint-based planning, prioritized backlog management, issue tracking, and risk/change management tracked via GitHub Projects.
- **Collaborative Version Control:** Feature branching, meaningful commit history, pull requests, and peer code reviews in GitHub.
- **Testing & Quality Assurance:** Automated unit tests (scheduling and validation logic), integration tests (booking workflows, tenant isolation, OTP verification), concurrency tests (simultaneous booking attempts), and end-to-end user flow tests.
- **DevOps & CI/CD:** Containerized local development with Docker Compose and automated linting, build, and test checks via GitHub Actions.
- **Documentation & Responsible AI:** System architecture and UML/ERD models, technical documentation, and transparent reflection on development decisions and responsible use of AI tools.
