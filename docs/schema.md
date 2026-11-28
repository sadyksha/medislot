# MediSlot - Database Schema & ERD

> **Living Document Notice:** This schema is the initial relational design for MediSlot (MySQL 8.0 + TypeORM) based on `requirement.md`. Some columns, enum values, indexes, or supporting tables may be adjusted in future sprints as modules are implemented and tested.

---

## 1. Database Conventions

- **Engine:** MySQL 8.0 
- **Primary Keys:** `CHAR(36)` UUID v4 across all tables
- **Multi-Tenancy:** Every clinic-owned table carries a `clinic_id` foreign key and composite indexes starting with `clinic_id` to enforce strict tenant isolation
- **Timestamps:** Stored in UTC (`DATETIME(3)`). Clinic-local dates and times (`booking_date`, `start_time`, `end_time`) are evaluated using `clinics.timezone`
- **Soft Deletes:** `deleted_at` (`DATETIME(3) NULL`) on core entities (`clinics`, `doctors`, `patients`) so historical bookings and invoices remain intact
- **Money:** `DECIMAL(10, 2)` paired with clinic `currency` (ISO 4217, e.g., `GBP`, `USD`, `NPR`)
- **Geolocation:** `DECIMAL(10, 7)` for latitude/longitude; captured only at doctor check-in/check-out

---

## 2. Entity Relationship Diagram (ERD)

```mermaid
erDiagram
    CLINICS ||--o{ USERS : "employs"
    CLINICS ||--o{ DEPARTMENTS : "organizes"
    CLINICS ||--o{ DOCTORS : "lists"
    CLINICS ||--o{ PATIENTS : "registers"
    CLINICS ||--o{ BOOKINGS : "hosts"
    CLINICS ||--o{ INVOICES : "issues"
    CLINICS ||--o{ DOCTOR_ATTENDANCES : "tracks"
    CLINICS ||--o{ OTP_VERIFICATIONS : "scopes"
    CLINICS ||--o{ AUDIT_LOGS : "records"
    CLINICS ||--o{ NOTIFICATIONS : "sends"

    USERS ||--o{ REFRESH_TOKENS : "holds sessions"

    USERS ||--o| DOCTORS : "portal account"
    USERS ||--o{ AUDIT_LOGS : "performs"
    USERS ||--o{ BOOKINGS : "creates (staff)"
    USERS ||--o{ INVOICES : "issues"
    USERS ||--o{ DOCTOR_ATTENDANCES : "overrides"

    DEPARTMENTS ||--o{ DOCTORS : "groups"

    DOCTORS ||--o{ DOCTOR_SCHEDULES : "weekly hours"
    DOCTORS ||--o{ DOCTOR_SCHEDULE_OVERRIDES : "exceptions"
    DOCTORS ||--o{ BOOKINGS : "assigned to"
    DOCTORS ||--o{ INVOICES : "earns"
    DOCTORS ||--o{ DOCTOR_ATTENDANCES : "logs"

    PATIENTS ||--o{ BOOKINGS : "books"
    PATIENTS ||--o{ INVOICES : "billed on"

    BOOKINGS ||--o| INVOICES : "generates"
    BOOKINGS ||--o{ NOTIFICATIONS : "triggers"
    BOOKINGS ||--o| BOOKINGS : "rescheduled from"

    CLINICS {
        char(36) id PK
        varchar(150) name
        varchar(100) slug UK
        enum status "demo|active|blocked"
        varchar(255) address
        varchar(40) phone
        varchar(64) timezone
        json working_days
        varchar(10) currency
        decimal latitude
        decimal longitude
        int attendance_radius_meters
        varchar(20) theme_primary_color
        varchar(20) theme_accent_color
        datetime created_at
        datetime updated_at
        datetime deleted_at
    }

    USERS {
        char(36) id PK
        char(36) clinic_id FK "NULL for super_admin"
        varchar(150) full_name
        varchar(255) email UK
        varchar(255) password_hash
        enum role "super_admin|clinic_admin|doctor"
        boolean is_active
        datetime last_login_at
        datetime created_at
        datetime updated_at
    }

    DEPARTMENTS {
        char(36) id PK
        char(36) clinic_id FK
        varchar(120) name
        varchar(255) description
        boolean is_active
        datetime created_at
        datetime updated_at
    }

    DOCTORS {
        char(36) id PK
        char(36) clinic_id FK
        char(36) user_id FK "UK, nullable"
        char(36) department_id FK "nullable"
        varchar(150) full_name
        varchar(100) slug
        varchar(120) specialty
        decimal consultation_fee
        varchar(255) education
        smallint experience_years
        text bio
        smallint slot_duration_minutes
        boolean is_active
        datetime created_at
        datetime updated_at
        datetime deleted_at
    }

    DOCTOR_SCHEDULES {
        char(36) id PK
        char(36) clinic_id FK
        char(36) doctor_id FK
        tinyint day_of_week "0=Sun..6=Sat"
        time start_time
        time end_time
        smallint slot_duration_minutes
        boolean is_active
        datetime created_at
        datetime updated_at
    }

    DOCTOR_SCHEDULE_OVERRIDES {
        char(36) id PK
        char(36) clinic_id FK
        char(36) doctor_id FK
        date override_date
        enum type "day_off|custom_hours|blocked_slot"
        time start_time
        time end_time
        varchar(255) reason
        char(36) created_by_user_id FK
        datetime created_at
        datetime updated_at
    }

    PATIENTS {
        char(36) id PK
        char(36) clinic_id FK
        varchar(150) full_name
        varchar(40) phone
        varchar(255) email
        text notes
        datetime created_at
        datetime updated_at
        datetime deleted_at
    }

    BOOKINGS {
        char(36) id PK
        char(36) clinic_id FK
        char(36) doctor_id FK
        char(36) patient_id FK
        varchar(32) booking_reference UK
        date booking_date
        time start_time
        time end_time
        enum status "confirmed|arrived|in_session|completed|no_show|cancelled"
        enum source "public|walk_in|admin|ai_assistant"
        text visit_notes
        varchar(255) cancellation_reason
        datetime cancelled_at
        char(36) rescheduled_from_id FK
        varchar(64) idempotency_key UK
        char(36) created_by_user_id FK
        datetime created_at
        datetime updated_at
    }

    INVOICES {
        char(36) id PK
        char(36) clinic_id FK
        char(36) booking_id FK "UK"
        char(36) doctor_id FK
        char(36) patient_id FK
        varchar(40) invoice_number
        decimal consultation_fee
        decimal additional_charges
        varchar(255) additional_charges_note
        decimal total_amount
        varchar(10) currency
        enum payment_status "unpaid|paid|refunded"
        enum payment_method "cash|card|bank_transfer"
        datetime paid_at
        char(36) issued_by_user_id FK
        datetime created_at
        datetime updated_at
    }

    DOCTOR_ATTENDANCES {
        char(36) id PK
        char(36) clinic_id FK
        char(36) doctor_id FK
        date attendance_date
        datetime check_in_at
        datetime check_out_at
        decimal check_in_lat
        decimal check_in_lng
        int check_in_distance_meters
        decimal check_out_lat
        decimal check_out_lng
        int check_out_distance_meters
        boolean geofence_verified
        enum status "present|late|absent"
        boolean is_manual_override
        varchar(255) override_reason
        char(36) overridden_by_user_id FK
        datetime created_at
        datetime updated_at
    }

    OTP_VERIFICATIONS {
        char(36) id PK
        char(36) clinic_id FK
        varchar(255) contact
        varchar(255) code_hash
        enum purpose "booking_lookup"
        datetime expires_at
        datetime verified_at
        tinyint attempts
        datetime created_at
    }

    AUDIT_LOGS {
        char(36) id PK
        char(36) clinic_id FK "nullable"
        char(36) actor_user_id FK "nullable"
        varchar(32) actor_role
        varchar(100) action
        varchar(64) entity_type
        char(36) entity_id
        json metadata
        varchar(45) ip_address
        datetime created_at
    }

    NOTIFICATIONS {
        char(36) id PK
        char(36) clinic_id FK
        char(36) booking_id FK
        varchar(255) recipient
        enum channel "email|sms"
        enum type "confirmation|cancellation|reschedule|reminder"
        enum status "pending|sent|failed"
        datetime sent_at
        varchar(255) error_message
        datetime created_at
    }

    REFRESH_TOKENS {
        char(36) id PK
        char(36) user_id FK
        char(36) family_id "shared per login, reuse detection"
        varchar(64) token_hash UK "SHA-256"
        datetime expires_at
        datetime revoked_at
        datetime created_at
    }
```

---

## 3. Table Definitions

### 3.1 `clinics`

Root tenant table. Every clinic workspace is isolated by `clinics.id`.

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `CHAR(36)` | `PK` | Clinic UUID |
| `name` | `VARCHAR(150)` | `NOT NULL` | Display name of the clinic |
| `slug` | `VARCHAR(100)` | `NOT NULL, UNIQUE` | Public booking URL slug (`/:slug/book`) |
| `status` | `ENUM('demo','active','blocked')` | `NOT NULL, DEFAULT 'demo'` | Lifecycle state managed by Super Admin |
| `address` | `VARCHAR(255)` | `NULL` | Clinic street address |
| `phone` | `VARCHAR(40)` | `NULL` | Public contact phone |
| `timezone` | `VARCHAR(64)` | `NOT NULL, DEFAULT 'UTC'` | IANA timezone (e.g., `Europe/London`, `Asia/Kathmandu`) |
| `working_days` | `JSON` | `NOT NULL` | Array of active weekday numbers `[1,2,3,4,5]` (`0=Sun..6=Sat`) |
| `currency` | `VARCHAR(10)` | `NOT NULL, DEFAULT 'GBP'` | Currency code for fees and invoices |
| `latitude` | `DECIMAL(10,7)` | `NULL` | Clinic geofence center latitude |
| `longitude` | `DECIMAL(10,7)` | `NULL` | Clinic geofence center longitude |
| `attendance_radius_meters` | `INT UNSIGNED` | `NOT NULL, DEFAULT 150` | Allowed radius for doctor geolocation check-in |
| `theme_primary_color` | `VARCHAR(20)` | `NULL` | Custom primary brand hex color |
| `theme_accent_color` | `VARCHAR(20)` | `NULL` | Custom accent brand hex color |
| `created_at` | `DATETIME(3)` | `NOT NULL` | Creation timestamp (UTC) |
| `updated_at` | `DATETIME(3)` | `NOT NULL` | Last update timestamp (UTC) |
| `deleted_at` | `DATETIME(3)` | `NULL` | Soft delete timestamp |

---

### 3.2 `users`

Authenticated portal accounts for Super Admins, Clinic Admins, and Doctors.

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `CHAR(36)` | `PK` | User UUID |
| `clinic_id` | `CHAR(36)` | `FK -> clinics.id, NULL` | `NULL` for `super_admin`; required for clinic roles |
| `full_name` | `VARCHAR(150)` | `NOT NULL` | Display name |
| `email` | `VARCHAR(255)` | `NOT NULL, UNIQUE` | Login email |
| `password_hash` | `VARCHAR(255)` | `NOT NULL` | Bcrypt password hash |
| `role` | `ENUM('super_admin','clinic_admin','doctor')` | `NOT NULL` | RBAC role |
| `is_active` | `BOOLEAN` | `NOT NULL, DEFAULT TRUE` | Account enabled flag |
| `last_login_at` | `DATETIME(3)` | `NULL` | Last successful login |
| `created_at` | `DATETIME(3)` | `NOT NULL` | Creation timestamp |
| `updated_at` | `DATETIME(3)` | `NOT NULL` | Last update timestamp |

---

### 3.3 `departments`

Clinic-scoped medical departments/specialties for organizing doctors.

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `CHAR(36)` | `PK` | Department UUID |
| `clinic_id` | `CHAR(36)` | `FK -> clinics.id, NOT NULL` | Owning clinic |
| `name` | `VARCHAR(120)` | `NOT NULL` | Department name (unique per clinic) |
| `description` | `VARCHAR(255)` | `NULL` | Short description |
| `is_active` | `BOOLEAN` | `NOT NULL, DEFAULT TRUE` | Active flag |
| `created_at` | `DATETIME(3)` | `NOT NULL` | Creation timestamp |
| `updated_at` | `DATETIME(3)` | `NOT NULL` | Last update timestamp |

---

### 3.4 `doctors`

Providers belonging to a clinic, optionally linked 1:1 to a `users` account for the Doctor Portal.

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `CHAR(36)` | `PK` | Doctor UUID |
| `clinic_id` | `CHAR(36)` | `FK -> clinics.id, NOT NULL` | Owning clinic |
| `user_id` | `CHAR(36)` | `FK -> users.id, UNIQUE, NULL` | Linked Doctor Portal login account |
| `department_id` | `CHAR(36)` | `FK -> departments.id, NULL` | Optional department |
| `full_name` | `VARCHAR(150)` | `NOT NULL` | Doctor's display name |
| `slug` | `VARCHAR(100)` | `NOT NULL` | Direct booking link slug (unique per clinic) |
| `specialty` | `VARCHAR(120)` | `NOT NULL` | Primary specialty label |
| `consultation_fee` | `DECIMAL(10,2)` | `NOT NULL, DEFAULT 0.00` | Standard consultation fee |
| `education` | `VARCHAR(255)` | `NULL` | Qualifications / degrees |
| `experience_years` | `SMALLINT UNSIGNED` | `NULL` | Years of clinical experience |
| `bio` | `TEXT` | `NULL` | Short public profile bio |
| `slot_duration_minutes` | `SMALLINT UNSIGNED` | `NOT NULL, DEFAULT 30` | Default appointment slot length |
| `is_active` | `BOOLEAN` | `NOT NULL, DEFAULT TRUE` | Visible for booking flag |
| `created_at` | `DATETIME(3)` | `NOT NULL` | Creation timestamp |
| `updated_at` | `DATETIME(3)` | `NOT NULL` | Last update timestamp |
| `deleted_at` | `DATETIME(3)` | `NULL` | Soft delete timestamp |

---

### 3.5 `doctor_schedules`

Recurring weekly availability windows per doctor (supports multiple blocks per day, e.g., morning and afternoon).

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `CHAR(36)` | `PK` | Schedule rule UUID |
| `clinic_id` | `CHAR(36)` | `FK -> clinics.id, NOT NULL` | Owning clinic |
| `doctor_id` | `CHAR(36)` | `FK -> doctors.id, NOT NULL` | Target doctor |
| `day_of_week` | `TINYINT UNSIGNED` | `NOT NULL` | `0` (Sunday) to `6` (Saturday) |
| `start_time` | `TIME` | `NOT NULL` | Window start (clinic-local time) |
| `end_time` | `TIME` | `NOT NULL` | Window end (clinic-local time) |
| `slot_duration_minutes` | `SMALLINT UNSIGNED` | `NULL` | Optional override of doctor's default slot duration |
| `is_active` | `BOOLEAN` | `NOT NULL, DEFAULT TRUE` | Active flag |
| `created_at` | `DATETIME(3)` | `NOT NULL` | Creation timestamp |
| `updated_at` | `DATETIME(3)` | `NOT NULL` | Last update timestamp |

---

### 3.6 `doctor_schedule_overrides`

Date-specific exceptions: full day off, special open hours, or blocked time range.

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `CHAR(36)` | `PK` | Override UUID |
| `clinic_id` | `CHAR(36)` | `FK -> clinics.id, NOT NULL` | Owning clinic |
| `doctor_id` | `CHAR(36)` | `FK -> doctors.id, NOT NULL` | Target doctor |
| `override_date` | `DATE` | `NOT NULL` | Specific calendar date (clinic-local) |
| `type` | `ENUM('day_off','custom_hours','blocked_slot')` | `NOT NULL` | Exception behavior |
| `start_time` | `TIME` | `NULL` | Required for `custom_hours` / `blocked_slot`; `NULL` for full `day_off` |
| `end_time` | `TIME` | `NULL` | Required for `custom_hours` / `blocked_slot` |
| `reason` | `VARCHAR(255)` | `NULL` | Optional note (holiday, leave, conference) |
| `created_by_user_id` | `CHAR(36)` | `FK -> users.id, NULL` | Admin who created the override |
| `created_at` | `DATETIME(3)` | `NOT NULL` | Creation timestamp |
| `updated_at` | `DATETIME(3)` | `NOT NULL` | Last update timestamp |

---

### 3.7 `patients`

Clinic-scoped patient directory (data-minimized: contact & scheduling details only, no EMR/diagnoses).

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `CHAR(36)` | `PK` | Patient UUID |
| `clinic_id` | `CHAR(36)` | `FK -> clinics.id, NOT NULL` | Owning clinic |
| `full_name` | `VARCHAR(150)` | `NOT NULL` | Patient full name |
| `phone` | `VARCHAR(40)` | `NOT NULL` | Primary phone number |
| `email` | `VARCHAR(255)` | `NULL` | Optional email address |
| `notes` | `TEXT` | `NULL` | Brief administrative/scheduling notes |
| `created_at` | `DATETIME(3)` | `NOT NULL` | Creation timestamp |
| `updated_at` | `DATETIME(3)` | `NOT NULL` | Last update timestamp |
| `deleted_at` | `DATETIME(3)` | `NULL` | Soft delete timestamp |

---

### 3.8 `bookings`

Core appointment records for online, walk-in, admin, and AI-assisted bookings.

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `CHAR(36)` | `PK` | Booking UUID |
| `clinic_id` | `CHAR(36)` | `FK -> clinics.id, NOT NULL` | Owning clinic |
| `doctor_id` | `CHAR(36)` | `FK -> doctors.id, NOT NULL` | Assigned doctor |
| `patient_id` | `CHAR(36)` | `FK -> patients.id, NOT NULL` | Patient |
| `booking_reference` | `VARCHAR(32)` | `NOT NULL, UNIQUE` | Human-readable confirmation code (e.g., `MS-2026-8F4K2`) |
| `booking_date` | `DATE` | `NOT NULL` | Appointment date (clinic-local) |
| `start_time` | `TIME` | `NOT NULL` | Slot start time (clinic-local) |
| `end_time` | `TIME` | `NOT NULL` | Slot end time (clinic-local) |
| `status` | `ENUM('confirmed','arrived','in_session','completed','no_show','cancelled')` | `NOT NULL, DEFAULT 'confirmed'` | Appointment lifecycle status |
| `source` | `ENUM('public','walk_in','admin','ai_assistant')` | `NOT NULL, DEFAULT 'public'` | Booking origin |
| `visit_notes` | `TEXT` | `NULL` | Brief reason for visit provided by patient/staff |
| `cancellation_reason` | `VARCHAR(255)` | `NULL` | Reason if cancelled |
| `cancelled_at` | `DATETIME(3)` | `NULL` | Cancellation timestamp |
| `rescheduled_from_id` | `CHAR(36)` | `FK -> bookings.id, NULL` | Links to prior booking if rescheduled |
| `idempotency_key` | `VARCHAR(64)` | `UNIQUE, NULL` | Prevents duplicate submissions on retries |
| `created_by_user_id` | `CHAR(36)` | `FK -> users.id, NULL` | Staff user for walk-in/admin bookings; `NULL` for public |
| `created_at` | `DATETIME(3)` | `NOT NULL` | Creation timestamp |
| `updated_at` | `DATETIME(3)` | `NOT NULL` | Last update timestamp |

---

### 3.9 `invoices`

Simple consultation receipts and daily/weekly clinic earnings tracking (no online payment gateway).

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `CHAR(36)` | `PK` | Invoice UUID |
| `clinic_id` | `CHAR(36)` | `FK -> clinics.id, NOT NULL` | Owning clinic |
| `booking_id` | `CHAR(36)` | `FK -> bookings.id, UNIQUE, NOT NULL` | 1:1 with booking |
| `doctor_id` | `CHAR(36)` | `FK -> doctors.id, NOT NULL` | Denormalized for fast per-doctor earnings queries |
| `patient_id` | `CHAR(36)` | `FK -> patients.id, NOT NULL` | Billed patient |
| `invoice_number` | `VARCHAR(40)` | `NOT NULL` | Clinic-scoped receipt number (unique per clinic) |
| `consultation_fee` | `DECIMAL(10,2)` | `NOT NULL` | Base consultation fee at time of invoice |
| `additional_charges` | `DECIMAL(10,2)` | `NOT NULL, DEFAULT 0.00` | Optional extra charges |
| `additional_charges_note` | `VARCHAR(255)` | `NULL` | Description of additional charges |
| `total_amount` | `DECIMAL(10,2)` | `NOT NULL` | `consultation_fee + additional_charges` |
| `currency` | `VARCHAR(10)` | `NOT NULL` | Snapshot of clinic currency |
| `payment_status` | `ENUM('unpaid','paid','refunded')` | `NOT NULL, DEFAULT 'unpaid'` | Payment state |
| `payment_method` | `ENUM('cash','card','bank_transfer')` | `NULL` | Recorded offline payment method |
| `paid_at` | `DATETIME(3)` | `NULL` | Timestamp when marked paid |
| `issued_by_user_id` | `CHAR(36)` | `FK -> users.id, NULL` | Staff who generated/updated the invoice |
| `created_at` | `DATETIME(3)` | `NOT NULL` | Creation timestamp |
| `updated_at` | `DATETIME(3)` | `NOT NULL` | Last update timestamp |

---

### 3.10 `doctor_attendances`

Daily geolocation-verified check-in/check-out records per doctor, with audited manual override support.

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `CHAR(36)` | `PK` | Attendance UUID |
| `clinic_id` | `CHAR(36)` | `FK -> clinics.id, NOT NULL` | Owning clinic |
| `doctor_id` | `CHAR(36)` | `FK -> doctors.id, NOT NULL` | Doctor |
| `attendance_date` | `DATE` | `NOT NULL` | Clinic-local date (unique with `doctor_id`) |
| `check_in_at` | `DATETIME(3)` | `NULL` | Check-in timestamp (UTC) |
| `check_out_at` | `DATETIME(3)` | `NULL` | Check-out timestamp (UTC) |
| `check_in_lat` | `DECIMAL(10,7)` | `NULL` | Latitude at check-in |
| `check_in_lng` | `DECIMAL(10,7)` | `NULL` | Longitude at check-in |
| `check_in_distance_meters` | `INT UNSIGNED` | `NULL` | Computed Haversine distance from clinic |
| `check_out_lat` | `DECIMAL(10,7)` | `NULL` | Latitude at check-out |
| `check_out_lng` | `DECIMAL(10,7)` | `NULL` | Longitude at check-out |
| `check_out_distance_meters` | `INT UNSIGNED` | `NULL` | Computed Haversine distance at check-out |
| `geofence_verified` | `BOOLEAN` | `NOT NULL, DEFAULT FALSE` | True if within `clinics.attendance_radius_meters` |
| `status` | `ENUM('present','late','absent')` | `NOT NULL, DEFAULT 'present'` | Attendance classification |
| `is_manual_override` | `BOOLEAN` | `NOT NULL, DEFAULT FALSE` | True if manually set/corrected by Clinic Admin |
| `override_reason` | `VARCHAR(255)` | `NULL` | Required justification when manually overridden |
| `overridden_by_user_id` | `CHAR(36)` | `FK -> users.id, NULL` | Admin who performed the override |
| `created_at` | `DATETIME(3)` | `NOT NULL` | Creation timestamp |
| `updated_at` | `DATETIME(3)` | `NOT NULL` | Last update timestamp |

---

### 3.11 `otp_verifications`

Short-lived one-time passcodes for public patient booking lookup, rescheduling, and cancellation.

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `CHAR(36)` | `PK` | OTP record UUID |
| `clinic_id` | `CHAR(36)` | `FK -> clinics.id, NOT NULL` | Scoped clinic |
| `contact` | `VARCHAR(255)` | `NOT NULL` | Normalized phone or email |
| `code_hash` | `VARCHAR(255)` | `NOT NULL` | Hashed 6-digit OTP |
| `purpose` | `ENUM('booking_lookup')` | `NOT NULL, DEFAULT 'booking_lookup'` | OTP intent |
| `expires_at` | `DATETIME(3)` | `NOT NULL` | Expiration timestamp (e.g., +5–10 minutes) |
| `verified_at` | `DATETIME(3)` | `NULL` | Set once verified |
| `attempts` | `TINYINT UNSIGNED` | `NOT NULL, DEFAULT 0` | Failed verification counter for rate limiting |
| `created_at` | `DATETIME(3)` | `NOT NULL` | Creation timestamp |

---

### 3.12 `audit_logs`

Immutable accountability trail for administrative, scheduling, attendance override, and booking actions.

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `CHAR(36)` | `PK` | Log UUID |
| `clinic_id` | `CHAR(36)` | `FK -> clinics.id, NULL` | `NULL` for platform-level Super Admin events |
| `actor_user_id` | `CHAR(36)` | `FK -> users.id, NULL` | Authenticated actor (`NULL` for public patient actions) |
| `actor_role` | `VARCHAR(32)` | `NOT NULL` | `super_admin`, `clinic_admin`, `doctor`, `patient`, or `system` |
| `action` | `VARCHAR(100)` | `NOT NULL` | Action key (e.g., `booking.created`, `override.added`, `attendance.overridden`) |
| `entity_type` | `VARCHAR(64)` | `NOT NULL` | Target entity name (e.g., `booking`, `doctor`, `invoice`) |
| `entity_id` | `CHAR(36)` | `NOT NULL` | Target record UUID |
| `metadata` | `JSON` | `NULL` | Before/after diff or contextual payload |
| `ip_address` | `VARCHAR(45)` | `NULL` | Request IP (IPv4/IPv6) |
| `created_at` | `DATETIME(3)` | `NOT NULL` | Event timestamp |

---

### 3.13 `notifications`

Tracks automated booking confirmations, cancellations, reschedules, and reminders.

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `CHAR(36)` | `PK` | Notification UUID |
| `clinic_id` | `CHAR(36)` | `FK -> clinics.id, NOT NULL` | Owning clinic |
| `booking_id` | `CHAR(36)` | `FK -> bookings.id, NOT NULL` | Related booking |
| `recipient` | `VARCHAR(255)` | `NOT NULL` | Email address or phone number |
| `channel` | `ENUM('email','sms')` | `NOT NULL` | Delivery channel |
| `type` | `ENUM('confirmation','cancellation','reschedule','reminder')` | `NOT NULL` | Notification event type |
| `status` | `ENUM('pending','sent','failed')` | `NOT NULL, DEFAULT 'pending'` | Delivery status |
| `sent_at` | `DATETIME(3)` | `NULL` | Delivery timestamp |
| `error_message` | `VARCHAR(255)` | `NULL` | Failure reason if `failed` |
| `created_at` | `DATETIME(3)` | `NOT NULL` | Creation timestamp |

---

### 3.14 `refresh_tokens`

Rotating refresh tokens for login sessions. Only a SHA-256 hash of each token is stored. Every login starts a new `family_id`, and each refresh rotates the token within that family. Presenting an already-revoked token revokes the whole family (reuse detection).

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `CHAR(36)` | `PK` | Refresh token record UUID |
| `user_id` | `CHAR(36)` | `FK -> users.id, NOT NULL, ON DELETE CASCADE` | Owning user |
| `family_id` | `CHAR(36)` | `NOT NULL, INDEX` | Shared by all tokens rotated from one login (used for reuse detection) |
| `token_hash` | `VARCHAR(64)` | `NOT NULL, UNIQUE` | SHA-256 hash of the opaque refresh token |
| `expires_at` | `DATETIME(6)` | `NOT NULL` | Expiry (default 7 days, `JWT_REFRESH_EXPIRES_IN_DAYS`) |
| `revoked_at` | `DATETIME(6)` | `NULL` | Set on rotation, logout, or reuse detection |
| `created_at` | `DATETIME(6)` | `NOT NULL` | Creation timestamp |

---

## 4. Relationships Summary

| Parent | Child | Cardinality | Delete Policy |
|---|---|---|---|
| `clinics` | `users`, `departments`, `doctors`, `patients`, `bookings`, `invoices`, `doctor_attendances`, `otp_verifications`, `notifications` | `1 : N` | `RESTRICT` (soft-delete clinic) |
| `clinics` | `audit_logs` | `1 : N` | `SET NULL` |
| `users` | `doctors` | `1 : 0..1` | `SET NULL` |
| `departments` | `doctors` | `1 : N` | `SET NULL` |
| `doctors` | `doctor_schedules`, `doctor_schedule_overrides` | `1 : N` | `CASCADE` |
| `doctors` | `bookings`, `invoices`, `doctor_attendances` | `1 : N` | `RESTRICT` |
| `patients` | `bookings`, `invoices` | `1 : N` | `RESTRICT` |
| `bookings` | `invoices` | `1 : 0..1` | `RESTRICT` |
| `bookings` | `notifications` | `1 : N` | `CASCADE` |
| `bookings` | `bookings` (`rescheduled_from_id`) | `1 : 0..1` | `SET NULL` |
| `users` | `refresh_tokens` | `1 : N` | `CASCADE` |

---

## 5. Key Indexes, Constraints & Concurrency Strategy

### Unique Constraints

- `clinics (slug)`
- `users (email)`
- `departments (clinic_id, name)`
- `doctors (clinic_id, slug)`
- `doctors (user_id)`
- `bookings (booking_reference)`
- `bookings (idempotency_key)`
- `invoices (booking_id)`
- `invoices (clinic_id, invoice_number)`
- `doctor_attendances (doctor_id, attendance_date)`

### Performance Indexes

- `bookings (clinic_id, booking_date, status)` — dashboard counts, daily agenda, status filters
- `bookings (clinic_id, doctor_id, booking_date, start_time)` — calendar board and slot conflict checks
- `bookings (clinic_id, patient_id, booking_date)` — patient appointment history
- `patients (clinic_id, phone)` and `patients (clinic_id, email)` — returning patient lookup
- `doctor_schedules (doctor_id, day_of_week, is_active)` — live slot generation
- `doctor_schedule_overrides (doctor_id, override_date)` — exception lookup
- `invoices (clinic_id, payment_status, paid_at)` — daily/weekly clinic earnings aggregation
- `audit_logs (clinic_id, created_at)` and `audit_logs (entity_type, entity_id)` — audit trail queries
- `otp_verifications (clinic_id, contact, expires_at)` — OTP lookup and cleanup

### Double-Booking Prevention (MySQL 8.0)

Because MySQL does not support partial unique indexes (`WHERE status != 'cancelled'`), slot exclusivity is enforced with two layers:

1. **Transactional row locking:** Booking creation runs in a database transaction that first locks the doctor row with `SELECT ... FOR UPDATE`, so bookings for one doctor are serialized. Availability is then re-checked under the lock, including a locking read of that day's non-cancelled bookings, before the insert.
2. **Generated-column unique index (DB-level guard, implemented):** Virtual generated column `active_slot_key` evaluates to `CONCAT(doctor_id, '|', booking_date, '|', start_time)` when `status != 'cancelled'` and `NULL` when `cancelled`. The `UQ_bookings_active_slot` `UNIQUE` index on it rejects a second active booking for the same slot (MySQL allows multiple `NULL`s in a unique index). The API maps that error to `409 Conflict`.
3. **Idempotency (implemented):** Public booking requests send an `idempotency_key`. The stored value is `SHA-256(clinic_id + ':' + key)`, so keys are scoped per clinic and fit the 64-character column. A retry with the same key and the same doctor, date, and time returns the original booking (`200`, `replayed: true`). Reusing a key for a different slot returns `409`.

---

## 6. Notes on Future Changes

This schema covers the core requirements in `requirement.md` and is expected to evolve during implementation:

- **AI Assistant Sessions:** If multi-turn conversation persistence is needed beyond stateless requests, a `chat_sessions` / `chat_messages` pair may be added.
- **Invoice Line Items:** Currently `invoices` stores `consultation_fee` + `additional_charges`. If itemized billing is needed, an `invoice_items` child table can be introduced.
- **Reminder Scheduling:** `notifications` may gain a `scheduled_for` column if a background reminder worker is added.
- **Refresh Token Cleanup:** Expired and revoked rows in `refresh_tokens` may be pruned by a scheduled job.

---

## 7. Changelog

- **Added `refresh_tokens` table** for rotating refresh tokens alongside short-lived JWT access tokens (`JWT_EXPIRES_IN=15m`).
- **Added `family_id` to `refresh_tokens`** so a reused (revoked) token revokes its whole login session chain.
- **Added `active_slot_key` generated column and `UQ_bookings_active_slot` unique index to `bookings`** to enforce one non-cancelled booking per doctor, date, and start time at the database level.
