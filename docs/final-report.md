# MediSlot — Group Technical Report

**Module:** CMS22202 Software Engineering (Level 5)  
**Institution:** Ravensbourne University London  
**Assessment:** Group Technical Report (40%)  
**Word limit:** ~2,000 words (sections 1–9)  
**Deadline:** 11 December 2026, 4pm  

| Field | Value |
|---|---|
| Group name | [GROUP NAME] |
| Members | Sadiksha · Urja · Ramu — Student IDs: [ID1], [ID2], [ID3] |
| GitHub repository | https://github.com/sadyksha/medislot |
| Demo / staging | [OPTIONAL DEMO URL, or local Docker staging on http://localhost:8080] |

---

<!-- Authoring note (delete before Canvas export):
  Replace every [SCREENSHOT: …] and [DIAGRAM: …] block with the real image.
  Prefer embedding images next to the paragraph that discusses them.
  Extra evidence goes in Appendix A.
  Confirm e2e test totals after `pnpm --filter @medislot/api test:e2e`.
-->

## 1. Introduction

Independent clinics still lose appointments to phone queues, informal chat messages and shared spreadsheets. Double-booking and last-minute doctor leave are hard to catch when the “system of record” is a spreadsheet tab. Patients, meanwhile, expect a shareable link and a confirmation they can keep.

We built **MediSlot**, a multi-tenant clinic management and public booking platform. Each clinic gets an isolated workspace for doctors, schedules, bookings, attendance and simple invoicing. Patients book without creating an account, using a clinic or doctor URL. The product targets small UK private clinics; hospital EMR workflows stay outside our brief.

This report covers how we scoped the problem, designed the system, ran an Agile delivery with GitHub, implemented and tested the artefact, and judged what we would change next. The live artefact and process evidence sit in the GitHub repository above.

```
[SCREENSHOT: Public booking landing for City Health Clinic — http://localhost:8080/city-clinic/book
 (or staging WEB_PORT). Show clinic name, theme colours, and start of the 5-step flow.]
```

---

## 2. Requirements and Scope

### Stakeholders and needs

Four actor groups shaped the backlog. Super Admins onboard clinics and control lifecycle status (demo, active, blocked). Clinic Admins configure settings, doctors, schedules, calendar, invoices and patients. Doctors use a portal for their own queue and geofenced check-in/out. Patients are public users: they need availability, a booking reference, and a way to reschedule or cancel without a permanent account.

Constraints we accepted early: a Level 5 group project with a fixed deadline (11 December 2026), three developers, and no real clinic as a paid client. That pushed us toward a modular monolith, MySQL, and containerised local infrastructure. We skipped a microservices split and a payment gateway on purpose.

### Functional scope

Must-have behaviour includes tenant isolation, role-based login, doctor scheduling with overrides, a slot engine that refuses double-booking, public booking, admin booking management, and geolocation attendance. Should-have items such as master calendar, OTP lookup, invoicing/earnings and audit trail were delivered once the core paths worked. Could-have items (AI assistant, PDF slips, patient directory) landed where time allowed; we treated the assistant as the first cut candidate if the schedule slipped (Schwaber and Sutherland, 2020).

### Non-functional requirements

Security needs covered bcrypt passwords, short-lived JWTs with rotating refresh tokens, RBAC, rate limits on public routes, and tenant isolation that returns **404** on cross-clinic access (we avoid 403 here so clinic IDs are not confirmed to outsiders). Reliability focused on concurrent booking. Privacy limited geolocation to the check-in/out moment. Accessibility and responsive layout sat in the design-system brief from week one.

### Out of scope

We explicitly excluded EMR/clinical notes, insurance claims, and online card capture. Sommerville (2021) frames product scope as a deliberate trade: we preferred depth on concurrency and tenancy over breadth into clinical records.

```
[DIAGRAM: Use-case diagram — actors Super Admin, Clinic Admin, Doctor, Patient;
 include Book Appointment, Manage Schedule, Check In, Issue Invoice, Onboard Clinic.
 Export from draw.io / diagrams.net and insert here.]
```

---

## 3. System Design

### Architecture

MediSlot is a **Turborepo** monorepo: NestJS API (`apps/api`), React + Vite web app (`apps/web`), and shared contracts (`packages/shared`). MySQL 8.0 is the system of record. We stayed with a modular monolith so feature modules (auth, bookings, slots, attendance, invoices) share one database while keeping folder ownership clear for three people (Martin, 2017).

```
[DIAGRAM: Component / deployment sketch —
 Browser → Vite/nginx web → NestJS API → MySQL;
 show Docker Compose staging (mysql, api, web) vs dev (MySQL only).
 Source: draw.io or export from README architecture notes.]
```

### Data model

Fourteen tables centre on `clinics` as the tenant root. Doctors, schedules, overrides, patients, bookings, invoices and attendances all carry `clinic_id`. Soft deletes on clinics, doctors and patients keep historical bookings readable. Money is `DECIMAL` with clinic currency (demo seed uses GBP / `Europe/London`).

```
[DIAGRAM: ERD — paste export from docs/schema.dbml via https://dbdiagram.io
 (or use docs/schema-diagram.png if already exported). Caption: MediSlot logical data model.]
```

### Critical design decisions

**Double-booking prevention** uses three layers: a transaction with `SELECT … FOR UPDATE` on the doctor row; a generated `active_slot_key` unique index that clears when a booking is cancelled; and a clinic-scoped SHA-256 idempotency key so retries return the same booking instead of creating a second one.

**Timezone handling** stores UTC timestamps but treats schedule dates/times as clinic-local via `Intl` helpers. Getting this wrong produces empty slot grids for London clinics on UTC servers, which we hit during early API tests.

**Auth** uses 15-minute access tokens and hashed refresh tokens with family reuse detection. Doctor portal accounts are optional 1:1 links from `doctors.user_id` to `users`.

**Attendance** recomputes Haversine distance on the server. Outside the configured radius the API returns 403 with the measured distance; the browser never streams location in the background.

```
[DIAGRAM: Sequence diagram — Patient books a slot:
 Web → POST /api/public/:slug/bookings → SlotsService/DB transaction → confirmation + reference.
 Keep message text free of semicolons if rendering with Mermaid.]
```

```mermaid
sequenceDiagram
  participant P as Patient browser
  participant W as Web app
  participant A as NestJS API
  participant D as MySQL
  P->>W: Submit slot and details
  W->>A: POST /api/public/slug/bookings
  A->>D: BEGIN + lock doctor row
  A->>D: Insert booking if slot free
  D-->>A: Commit or unique conflict
  A-->>W: Reference or error
  W-->>P: Confirmation screen
```

---

## 4. Agile Development and Project Management

We ran a compact Scrum-inspired cadence with a shared backlog on GitHub Issues and a Projects board for sprint columns. Ownership followed complete vertical slices: Sadiksha (platform, auth, slots, public booking API, Docker/CI), Urja (doctors, schedules, attendance, calendar, bookings, QA lead), Ramu (design system, public UI, invoices, notifications/PDF, dashboard).

Sprint 1 focused on contracts in `packages/shared`, monorepo bootstrapping, login/roles, and design-system primitives against mocks. Sprint 2 delivered parallel feature modules behind feature branches, then an integration checkpoint (create doctor → schedule → public book → check-in → invoice). Feature freeze sat near 7 December so the last days could go to defects and this report.

```
[SCREENSHOT: GitHub Projects board — https://github.com/sadyksha/medislot/projects
 Show To do / In progress / Done columns with real MediSlot issues.]
```

Risks we tracked: merge conflicts on shared entities (mitigated by contracts-first enums), blocked UI work while APIs lagged (mitigated with mocks), and concurrency bugs that unit tests alone would miss (mitigated with dedicated e2e). Change requests that expanded into EMR territory were rejected against the written Won’t list.

```
[SCREENSHOT: Sample GitHub Issue with acceptance criteria and assignee —
 e.g. an issue from the doctors or public-booking milestone.]
```

---

## 5. Version Control, Collaboration and DevOps

The repository at `https://github.com/sadyksha/medislot` uses feature branches, pull requests and at least one peer review before merge to `main`. Conventional commit messages (`feat(scope): …`) keep history readable. Each team member commits under their own Git identity so contribution is attributable.

CI runs on push/PR to `main` via GitHub Actions (`.github/workflows/ci.yml`): frozen lockfile install, build, lint, type-check, unit tests, and a MySQL service job for API e2e. Locally we split Compose files: `docker-compose.dev.yml` for MySQL-only development, and `docker-compose.staging.yml` for a full stack (MySQL + API + nginx web) with Super Admin and UK demo seed on boot.

```
[SCREENSHOT: GitHub Actions green CI run — https://github.com/sadyksha/medislot/actions
 Show checks + e2e jobs succeeding on a main or PR build.]
```

```
[SCREENSHOT: Pull request with review comments and passing checks —
 pick a merged PR such as attendance/bookings or public booking UI.]
```

Swagger at `/api/docs` acted as the living API contract once modules landed. That reduced “what’s the DTO field called?” chat during parallel UI work.

```
[SCREENSHOT: Swagger UI — http://localhost:3001/api/docs
 (staging API_PORT). Show a public booking or admin bookings endpoint expanded.]
```

---

## 6. Implementation Summary

### Platform and tenancy

TypeORM entities mirror the schema in `docs/schema.md`. Guards (`JwtAuthGuard`, `RolesGuard`, `TenantGuard`) wrap clinic-owned routes. Super Admin UI onboards clinics; clinic settings persist timezone, working days, branding and geofence radius used later by attendance.

```
[SCREENSHOT: Super Admin clinic directory — http://localhost:8080/super-admin
 Login: superadmin@medislot.com]
```

```
[SCREENSHOT: Clinic settings with map/radius fields — http://localhost:8080/admin/settings
 Login: admin@city-clinic.demo / DemoPass123!]
```

### Scheduling and booking

Weekly schedules and date overrides feed `SlotsService`. Public booking is a five-step React flow under `/:slug/book`. Admin calendar and bookings screens support walk-ins and status transitions. Booking references (for example `MS-DEMO-0003`) are the ownership proof in the manage UI; OTP endpoints remain for contact-based lookup where enabled.

```
[SCREENSHOT: Admin master calendar month/week view — http://localhost:8080/admin/calendar]
```

```
[SCREENSHOT: Public 5-step booking mid-flow (date/time step) — http://localhost:8080/city-clinic/book]
```

```
[SCREENSHOT: Manage booking by reference — http://localhost:8080/city-clinic/manage
 Enter MS-DEMO-0003]
```

### Doctor portal and money

Doctors sign in to `/doctor`, update consultation status, and check in only inside the Harley Street demo geofence (`51.5205, -0.1470`, 200 m). Invoices and earnings pages consume consultation fees in GBP from completed visits.

```
[SCREENSHOT: Doctor portal with check-in control — http://localhost:8080/doctor
 Login: emily@city-clinic.demo / DemoPass123!]
```

```
[SCREENSHOT: Admin invoices or earnings — http://localhost:8080/admin/invoices
 or http://localhost:8080/admin/earnings]
```

Where NestJS module boundaries felt awkward (shared booking helpers used by public and admin paths), we preferred duplication of thin mappers over a premature “core domain” package. Clean Code guidance on small functions helped in the pure rule modules (`slot-engine`, `schedule-rules`, `attendance-rules`) that we unit-tested without HTTP (Martin, 2025).

---

## 7. Testing and Quality Assurance

Urja maintained `docs/test-plan.md` as numbered acceptance criteria mapped to auto or manual checks. Automated coverage sits in Jest:

| Layer | Location | Latest local result |
|---|---|---|
| Unit | `apps/api/src/**/*.spec.ts` (9 suites) | **111 passed** |
| E2E | `apps/api/test/*.e2e-spec.ts` (14 suites) | **[RUN test:e2e and paste total]** |

E2E suites hit real HTTP and MySQL for platform auth, tenant isolation, rate limits, public booking concurrency/idempotency, doctors/schedules, attendance, calendar, bookings, invoices, patients, audit and booking lookup. Unit suites lock pure rules (slots, schedules, booking transitions, attendance Haversine classification, invoice numbering, timezone validation, notifications, assistant).

```
[SCREENSHOT: Terminal or IDE test summary showing unit 111 passed —
 command: pnpm --filter @medislot/api test]
```

```
[SCREENSHOT: E2E summary after pnpm --filter @medislot/api test:e2e
 with MySQL up via pnpm db:up]
```

Manual QA still matters for geolocation prompts, calendar drag affordances and mobile widths. We did not run a formal usability study with clinic staff; that remains a limitation in §9.

Validation uses `class-validator` DTOs with whitelist stripping. Public routes are throttled. CI failing on lint/type errors blocked merges even when feature demos “looked fine” locally—an early painful lesson after a shared package build was forgotten.

---

## 8. Professional and Responsible Practice

### Security and privacy

Passwords are bcrypt-hashed. Tokens are short-lived; refresh rotation detects reuse of a stolen family. Tenant queries filter `clinic_id`. We collect patient name, phone and optional email for booking—not clinical history. Geolocation is requested only at check-in/out with browser permission. OTP codes for lookup are hashed at rest; in development, codes may log to the console when SMTP is unset.

We still lack HTTP security headers (for example helmet), a strict patient unique constraint beyond phone search indexes, and a background reminder worker. We treat those as open defects for any production hand-off.

### Accessibility and sustainability

The design system targets keyboard-usable controls and responsive layouts. Pagination and server aggregations limit payload size on admin lists. We prefer measuring Lighthouse on the public booking page before asserting scores.

```
[SCREENSHOT: Chrome DevTools Lighthouse (or axe) summary for
 http://localhost:8080/city-clinic/book — paste accessibility score]
```

### Responsible AI

Cursor and related assistants sped up boilerplate and test scaffolding. We kept humans accountable for concurrency design, tenancy rules and final review. The in-product AI booking assistant discloses that it is not medical advice, only books with patient-supplied details, and fails gracefully if the LLM key is missing. Risks we discussed: hallucinated availability, over-reliance on generated code without reading diffs, and assessment rules on undeclared AI use (we declare it here).

UK GDPR-minded practice guided data minimisation; ICO guidance on lawful bases for contact data remains relevant for any real deployment (ICO, [access date]).

---

## 9. Evaluation and Reflection

Against the Must-have list, the artefact demonstrates multi-tenant onboarding, scheduling, public booking with concurrency controls, doctor attendance, admin operations and CI. Demo seed data (UK clinic on Harley Street, GBP fees, sample references `MS-DEMO-*`) makes a 15-minute demo repeatable after `pnpm docker:up`.

What worked: contracts-first shared enums cut integration thrash; vertical ownership reduced “who owns this folder?” debates; e2e concurrency tests caught races that demos alone missed.

What hurt: early timezone bugs; waiting on foundation merges before UI could leave mocks; three people on one schema invited migration tension until soft-delete and unique indexes stabilised.

If we restarted, we would add patient uniqueness rules earlier, enable helmet and stricter CORS defaults in staging, automate a reminder/notification worker, and schedule one observed booking session with a real receptionist. Peer feedback from tutors at formative points is summarised here once captured:

```
[PLACEHOLDER: short note on Week 6 / Week 10 formative feedback and what we changed]
```

Overall we judge the scope appropriate for Level 5: deep enough on tenancy and booking integrity, and narrow enough that the GitHub history and CI runs can carry the process story alongside the demo.

---

## References

ICO (n.d.) *Guide to the UK General Data Protection Regulation (UK GDPR)*. Available at: https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/ (Accessed: [DATE]).

Martin, R.C. (2017) *Clean Architecture: A Craftsman’s Guide to Software Structure and Design*. Pearson.

Martin, R.C. (2025) *Clean Code: A Handbook of Agile Software Craftsmanship*. 2nd edn. Addison-Wesley Professional.

OWASP (n.d.) *OWASP Top Ten*. Available at: https://owasp.org/www-project-top-ten/ (Accessed: [DATE]).

Schwaber, K. and Sutherland, J. (2020) *The Scrum Guide*. Available at: https://scrumguides.org/ (Accessed: [DATE]).

Sommerville, I. (2021) *Engineering Software Products: An Introduction to Modern Software Engineering*. Pearson.

---

## Appendices

### Appendix A — Screenshot checklist (capture and file naming)

Use these when the inline slot is filled, or park extras here for the PDF.

| ID | Capture | URL / source | Suggested filename |
|---|---|---|---|
| A1 | Public booking start | http://localhost:8080/city-clinic/book | `a1-public-book.png` |
| A2 | Public manage by reference | http://localhost:8080/city-clinic/manage | `a2-manage-ref.png` |
| A3 | Super Admin clinics | http://localhost:8080/super-admin | `a3-super-admin.png` |
| A4 | Clinic settings / geofence | http://localhost:8080/admin/settings | `a4-clinic-settings.png` |
| A5 | Doctors list | http://localhost:8080/admin/doctors | `a5-doctors.png` |
| A6 | Master calendar | http://localhost:8080/admin/calendar | `a6-calendar.png` |
| A7 | Bookings admin | http://localhost:8080/admin/bookings | `a7-bookings.png` |
| A8 | Attendance admin | http://localhost:8080/admin/attendance | `a8-attendance.png` |
| A9 | Doctor portal | http://localhost:8080/doctor | `a9-doctor-portal.png` |
| A10 | Invoices / earnings | http://localhost:8080/admin/invoices | `a10-invoices.png` |
| A11 | Patients | http://localhost:8080/admin/patients | `a11-patients.png` |
| A12 | Audit trail | http://localhost:8080/admin/audit | `a12-audit.png` |
| A13 | Swagger | http://localhost:3001/api/docs | `a13-swagger.png` |
| A14 | CI Actions | https://github.com/sadyksha/medislot/actions | `a14-ci.png` |
| A15 | Projects board | https://github.com/sadyksha/medislot/projects | `a15-projects.png` |
| A16 | PR review | https://github.com/sadyksha/medislot/pulls?q=is%3Apr+is%3Amerged | `a16-pr.png` |
| A17 | Lighthouse / a11y | http://localhost:8080/city-clinic/book | `a17-lighthouse.png` |
| A18 | Unit test run | terminal | `a18-unit-tests.png` |
| A19 | E2E test run | terminal | `a19-e2e-tests.png` |
| A20 | Staging Docker `ps` | `docker compose -f docker-compose.staging.yml ps` | `a20-docker-ps.png` |

Demo logins (seeded): `superadmin@medislot.com` / `ChangeMe123!`; `admin@city-clinic.demo`, `emily@city-clinic.demo`, `james@city-clinic.demo` / `DemoPass123!`.

### Appendix B — Process evidence

| Evidence | Location |
|---|---|
| Source code & history | https://github.com/sadyksha/medislot |
| CI workflow | `.github/workflows/ci.yml` |
| Test plan / acceptance IDs | `docs/test-plan.md` |
| Schema + DBML | `docs/schema.md`, `docs/schema.dbml` |
| Team split / sprint plan | `docs/team-split.md` |
| Product requirements | `requirement.md` |
| Compose (dev / staging) | `docker-compose.dev.yml`, `docker-compose.staging.yml` |

```
[SCREENSHOT: git log --oneline -15 or GitHub commits page showing multi-author history]
```

### Appendix C — Mermaid / diagram source notes

- ERD: prefer `docs/schema.dbml` → dbdiagram.io export (PNG/SVG).
- Use-case and deployment diagrams: diagrams.net; keep actor names consistent with §2.
- Booking sequence: Mermaid source already in §3; render to PNG if Canvas PDF strips Mermaid.

### Appendix D — Contribution and declaration

| Member | Primary contribution areas | Approx. share [agree as a team] |
|---|---|---|
| Sadiksha | Monorepo, Docker/CI, auth, tenancy, slots, public booking API, Super Admin | [%] |
| Urja | Doctors/schedules, attendance, calendar, bookings, patients, audit, test plan/e2e | [%] |
| Ramu | Design system, public booking UI, manage/lookup, invoices/earnings, notifications/PDF, dashboard | [%] |

We confirm this report is our own group work. AI-assisted tools were used for drafting support and coding assistance as described in §8, with human review of technical claims and final wording.

Signatures / student IDs: [NAME — ID] · [NAME — ID] · [NAME — ID]  
Date: [DATE]

### Appendix E — Glossary (short)

| Term | Meaning |
|---|---|
| Tenant isolation | Every clinic-owned query filters `clinic_id`; cross-tenant → 404 |
| `active_slot_key` | Generated unique key preventing two live bookings on one slot |
| Geofence | Server-side radius check around clinic lat/lng at check-in/out |
| Modular monolith | Single deployable API with module folders, not separate microservices |
