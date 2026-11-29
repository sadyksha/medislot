# MediSlot

MediSlot is a multi-tenant clinic management and online appointment booking platform. Independent clinics manage doctors, schedules, and appointments in isolated workspaces, while patients book appointments online without creating an account.

---

## Features (planned)

- **Super Admin:** onboard clinics, provision clinic admins, control clinic status (demo, active, blocked)
- **Clinic Admin:** doctors, departments, weekly schedules, date overrides, master calendar, bookings, invoices, patients, audit trail
- **Doctor Portal:** personal schedule, consultation status, geolocation-verified check-in and check-out
- **Public Booking:** shareable clinic and doctor links, 5-step booking flow, OTP-verified lookup, reschedule, and cancel

See [`requirement.md`](./requirement.md) for the full scope.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React, TypeScript, Vite, Tailwind CSS, FullCalendar |
| Backend | NestJS, TypeScript, TypeORM, JWT, Swagger |
| Database | MySQL 8.0 |
| Monorepo | pnpm workspaces + Turborepo |
| Local infra | Docker Compose |

---

## Repository Structure

```text
medislot/
├── apps/
│   ├── api/          # NestJS backend (@medislot/api)
│   └── web/          # React + Vite frontend (@medislot/web)
├── packages/
│   └── shared/       # Shared types, enums, and contracts (@medislot/shared)
├── docs/
│   ├── schema.md                  # Database schema and ERD
│   ├── front-end-design-system.md # Design tokens and components
│   └── team-split.md              # Team ownership and delivery plan
├── docker-compose.yml             # MySQL service for local development
├── requirement.md                 # Project requirements
└── turbo.json                     # Turborepo pipeline
```

---

## Prerequisites

- Node.js 20 or newer
- pnpm 11 (`packageManager` is pinned in `package.json`)
- Docker and Docker Compose

---

## Getting Started

### 1. Install dependencies

```bash
pnpm install
```

### 2. Configure environment variables

Copy the example files and adjust values as needed:

```bash
cp .env.example .env
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
```

Key variables are documented in the sections below. Never commit real `.env` files.

### 3. Start MySQL

```bash
pnpm db:up
```

Stop it with `pnpm db:down`, and follow logs with `pnpm db:logs`.

### 4. Create the schema and seed the Super Admin

The API syncs the schema on startup when `DB_SYNCHRONIZE=true`. The seed script also syncs the schema, then creates or updates the Super Admin account from environment variables:

```bash
pnpm --filter @medislot/api seed
```

The seed is idempotent. Running it again updates the existing Super Admin instead of creating a duplicate.

### 5. Run the apps

Run everything through Turborepo:

```bash
pnpm dev
```

Or run one app at a time:

```bash
pnpm dev:api    # API on http://localhost:3001/api
pnpm dev:web    # Web on http://localhost:5173
```

Swagger docs are served at `http://localhost:3001/api/docs`.

---

## Environment Variables

### Root (`.env`) — Docker MySQL

| Variable | Default | Purpose |
|---|---|---|
| `DB_HOST` | `127.0.0.1` | MySQL host |
| `DB_PORT` | `3306` | MySQL port |
| `DB_NAME` | `medislot` | Database name |
| `DB_USERNAME` | `medislot` | Application DB user |
| `DB_PASSWORD` | `medislot` | Application DB password |
| `DB_ROOT_PASSWORD` | `rootpassword` | MySQL root password (container only) |

### API (`apps/api/.env`)

| Variable | Example | Purpose |
|---|---|---|
| `SERVER_PORT` | `3001` | API port |
| `NODE_ENV` | `development` | Runtime environment (`production` requires an explicit `JWT_SECRET`) |
| `CORS_ORIGIN` | `*` | Allowed origins (comma-separated list, or `*` for local development) |
| `JWT_SECRET` | `change-me` | JWT signing secret |
| `JWT_EXPIRES_IN` | `15m` | Access token lifetime |
| `JWT_REFRESH_EXPIRES_IN_DAYS` | `7` | Rotating refresh token lifetime in days |
| `DB_*` | see above | Database connection |
| `DB_SYNCHRONIZE` | `true` | Auto-sync schema (development only; use migrations in production) |
| `DB_LOGGING` | `false` | Log SQL queries |
| `SUPER_ADMIN_NAME` | `MediSlot Super Admin` | Seeded Super Admin display name |
| `SUPER_ADMIN_EMAIL` | `superadmin@medislot.com` | Seeded Super Admin login email |
| `SUPER_ADMIN_PASSWORD` | `********` | Seeded Super Admin password (set your own, never commit it) |
| `RATE_LIMIT_ENABLED` | `true` | Set to `false` to disable rate limiting (used by the e2e tests) |
| `RATE_LIMIT_DEFAULT_PER_MINUTE` | `300` | Global per-IP request ceiling. Login is 10/min, refresh 30/min, public booking 10/min |
| `DEMO_CLINIC_SLUG` | `city-clinic` | Clinic that receives the demo doctors (`seed:demo` only) |

### Web (`apps/web/.env`)

| Variable | Example | Purpose |
|---|---|---|
| `VITE_DEV_PORT` | `5173` | Vite dev server port |
| `VITE_API_PROXY_TARGET` | `http://127.0.0.1:3001` | API proxy target |

---

## Available Scripts

Run from the repository root:

| Script | Description |
|---|---|
| `pnpm dev` | Start all apps in watch mode |
| `pnpm dev:api` | Start the API only |
| `pnpm dev:web` | Start the web app only |
| `pnpm build` | Build all packages and apps |
| `pnpm lint` | Lint all packages and apps |
| `pnpm typecheck` | Type-check all packages and apps |
| `pnpm db:up` / `pnpm db:down` | Start / stop MySQL in Docker |
| `pnpm db:logs` | Follow MySQL logs |

API-specific scripts (run with `pnpm --filter @medislot/api <script>`):

| Script | Description |
|---|---|
| `seed` | Sync schema and create or update the Super Admin |
| `seed:demo` | Add two demo doctors with weekly schedules to `DEMO_CLINIC_SLUG` (idempotent; interim until the Doctors module lands) |
| `test` | Unit tests (slot engine, validators, scheduling, attendance, booking, invoice, and audit rules) |
| `test:e2e` | End-to-end tests against MySQL: auth, roles, tenant isolation, rate limiting, public booking concurrency/idempotency, doctors, schedules, attendance, calendar, bookings, invoices, patients, and audit logs. Needs the DB running. |
| `migration:generate` | Generate a TypeORM migration |
| `migration:run` | Run pending migrations |
| `migration:revert` | Revert the last migration |

---

## Database

- Schema and relationships: [`docs/schema.md`](./docs/schema.md), including the ERD
- ORM: TypeORM entities live in `apps/api/src/database/entities/`
- Enums: `apps/api/src/database/enums.ts`
- Seeds: `apps/api/src/database/seeds/`

The schema is expected to change as features are built. Update `docs/schema.md` whenever an entity changes.

---

## Team

Sadiksha (Platform & Booking Core), Urja (Doctors, Scheduling & Attendance, QA Lead), and Ramu (Design System & Patient/Money UI).

---

## Contributing

1. Create a feature branch from `main` for each issue.
2. Keep commits focused and use clear messages.
3. Open a pull request and get at least one review before merging.
4. Run `pnpm lint`, `pnpm typecheck`, and `pnpm build` before pushing. GitHub Actions (`.github/workflows/ci.yml`) runs these checks plus the API unit and MySQL e2e test suites on every push and pull request to `main`.
