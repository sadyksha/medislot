# MediSlot

MediSlot is a multi-tenant clinic management and online appointment booking platform. Independent clinics manage doctors, schedules, and appointments in isolated workspaces, while patients book appointments online without creating an account.

---

## Features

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
| Containers | Docker Compose (`dev` = MySQL only, `staging` = MySQL + API + Web) |

---

## Repository Structure

```text
medislot/
├── apps/
│   ├── api/                       # NestJS backend (@medislot/api)
│   │   ├── Dockerfile             # Multi-stage API image
│   │   └── docker-entrypoint.sh   # Wait for MySQL, optional seed
│   └── web/                       # React + Vite frontend (@medislot/web)
│       ├── Dockerfile             # Multi-stage SPA → nginx image
│       └── nginx.conf             # SPA + /api reverse proxy
├── packages/
│   └── shared/                    # Shared types, enums, and contracts
├── docs/
│   ├── schema.md                  # Database schema and ERD
│   ├── front-end-design-system.md # Design tokens and components
│   └── team-split.md              # Team ownership and delivery plan
├── docker-compose.yml             # Default → includes staging
├── docker-compose.staging.yml     # Staging: MySQL + API + Web
├── docker-compose.dev.yml         # Dev: MySQL only
├── .env.example                   # Root env for Compose
├── requirement.md
└── turbo.json
```

---

## Prerequisites

- Node.js **22.13+** (required by pnpm 11)
- pnpm 11 (`packageManager` is pinned in `package.json`)
- Docker and Docker Compose

---

## Getting Started

### Option A — Staging full stack (recommended for demo)

Uses `docker-compose.staging.yml`. Builds and runs **MySQL + API + Web** in containers.

On `up`, startup order is:

1. MySQL becomes healthy
2. API waits for MySQL, seeds Super Admin (`RUN_SEED=true`) and the full demo dataset (`RUN_DEMO_SEED=true`), then starts
3. Web (nginx) starts after the API is healthy and proxies `/api` to the API

```bash
cp .env.example .env
pnpm docker:up
# aliases: pnpm staging:up
# raw:     docker compose -f docker-compose.staging.yml up -d --build
```

| Service | URL / port |
|---|---|
| Web | http://localhost:8080 |
| API | http://localhost:3001/api |
| Swagger | http://localhost:3001/api/docs |
| MySQL (host) | `localhost:3307` (`STAGING_DB_PORT`) |

#### Demo logins (seeded automatically)

| Role | Email | Password | Where |
|---|---|---|---|
| Super Admin | `superadmin@medislot.com` | `ChangeMe123!` | `/login` → Super Admin |
| Clinic Admin | `admin@city-clinic.demo` | `DemoPass123!` | `/login` → Admin |
| Doctor (Emily Watson) | `emily@city-clinic.demo` | `DemoPass123!` | `/login` → Doctor portal |
| Doctor (James Patel) | `james@city-clinic.demo` | `DemoPass123!` | `/login` → Doctor portal |

#### Demo patient flows

| What | URL / value |
|---|---|
| Public booking | http://localhost:8080/city-clinic/book |
| Manage booking | http://localhost:8080/city-clinic/manage — try reference `MS-DEMO-0003` |
| Sample invoice | `INV-DEMO-0001` (paid, GBP) / `INV-DEMO-0002` (unpaid) |
| Check-in geofence | Harley Street, London `51.5205, -0.1470` (200 m radius) |

The UK-flavoured demo seed is idempotent and creates City Health Clinic (GBP, `Europe/London`), departments, weekly schedules, a day-off override, patients, mixed booking statuses, attendance rows, plus extra clinics (`edinburgh-wellness` demo, `manchester-road` blocked) for the Super Admin directory.

Useful commands:

```bash
pnpm docker:logs    # follow staging logs
pnpm docker:seed    # re-run Super Admin + full demo seed
pnpm docker:down    # stop staging stack
```

`docker compose up` (without `-f`) also starts staging, because `docker-compose.yml` includes the staging file.

---

### Option B — Local Node apps + Docker MySQL

Uses `docker-compose.dev.yml` for **MySQL only**. Run the API and web on the host with pnpm.

#### 1. Install dependencies

```bash
pnpm install
```

#### 2. Configure environment variables

```bash
cp .env.example .env
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
```

Never commit real `.env` files.

#### 3. Start MySQL (dev compose)

```bash
pnpm db:up
# raw: docker compose -f docker-compose.dev.yml up -d
```

MySQL is published on `localhost:3306`. Stop with `pnpm db:down`; logs with `pnpm db:logs`.

Dev and staging use **separate Compose projects, volumes, and host ports**, so they can run at the same time without clashing (`3306` vs `3307`).

#### 4. Seed Super Admin + demo data

The API syncs the schema on startup when `DB_SYNCHRONIZE=true`.

```bash
pnpm --filter @medislot/api seed        # Super Admin only
pnpm --filter @medislot/api seed:demo   # full demo clinic, doctors, bookings, invoices, …
```

Both seeds are idempotent. After `seed:demo`, use the same demo logins listed under Option A.

#### 5. Run the apps

```bash
pnpm dev
```

Or one app at a time:

```bash
pnpm dev:api    # http://localhost:3001/api
pnpm dev:web    # http://localhost:5173
```

Swagger: http://localhost:3001/api/docs

---

## Docker Compose overview

| File | Project name | Services | Typical use |
|---|---|---|---|
| `docker-compose.dev.yml` | `medislot-dev` | `mysql` | Day-to-day coding with `pnpm dev` |
| `docker-compose.staging.yml` | `medislot-staging` | `mysql`, `api`, `web` | Demo / full-stack container run |
| `docker-compose.yml` | (includes staging) | same as staging | Default `docker compose up` |

Images:

| Dockerfile | Image tag (staging) | Notes |
|---|---|---|
| `apps/api/Dockerfile` | `medislot-api:staging` | Node 22, pnpm build + `deploy`, entrypoint waits for DB |
| `apps/web/Dockerfile` | `medislot-web:staging` | Vite production build served by nginx 1.27 |

In staging, the browser talks to the web container; nginx proxies `/api/*` to `api:3001`, so the SPA keeps using relative `/api` paths.

---

## Environment Variables

### Root (`.env`) — Docker Compose

| Variable | Default | Purpose |
|---|---|---|
| `DB_HOST` | `127.0.0.1` | MySQL host for local Node (`mysql` inside staging) |
| `DB_PORT` | `3306` | Host port for **dev** MySQL |
| `DB_NAME` | `medislot` | Database name |
| `DB_USERNAME` | `medislot` | Application DB user |
| `DB_PASSWORD` | `medislot` | Application DB password |
| `DB_ROOT_PASSWORD` | `rootpassword` | MySQL root password |
| `STAGING_DB_PORT` | `3307` | Host port for **staging** MySQL |
| `API_PORT` | `3001` | Host port for staging API |
| `WEB_PORT` | `8080` | Host port for staging web |
| `RUN_SEED` | `true` | Seed Super Admin when staging API starts |
| `RUN_DEMO_SEED` | `true` | Seed full demo dataset on staging API start |
| `DEMO_CLINIC_SLUG` | `city-clinic` | Primary demo clinic slug |
| `DEMO_PASSWORD` | `DemoPass123!` | Shared password for demo clinic admin + doctors |
| `JWT_SECRET` | (dev default) | JWT signing secret for staging API |
| `CORS_ORIGIN` | staging web origins | Allowed browser origins for staging API |
| `SUPER_ADMIN_EMAIL` / `SUPER_ADMIN_PASSWORD` | see `.env.example` | Seeded Super Admin login |

### API (`apps/api/.env`) — local Node only

| Variable | Example | Purpose |
|---|---|---|
| `SERVER_PORT` | `3001` | API port |
| `NODE_ENV` | `development` | Runtime (`production` requires an explicit `JWT_SECRET`) |
| `CORS_ORIGIN` | `*` | Allowed origins (comma-separated, or `*`) |
| `JWT_SECRET` | `change-me` | JWT signing secret |
| `JWT_EXPIRES_IN` | `15m` | Access token lifetime |
| `JWT_REFRESH_EXPIRES_IN_DAYS` | `7` | Refresh token lifetime (days) |
| `DB_*` | see root table | Database connection (`DB_HOST=127.0.0.1` with `pnpm db:up`) |
| `DB_SYNCHRONIZE` | `true` | Auto-sync schema (dev only) |
| `DB_LOGGING` | `false` | Log SQL queries |
| `SUPER_ADMIN_*` | see `.env.example` | Seeded Super Admin |
| `RATE_LIMIT_ENABLED` | `true` | Set `false` for e2e tests |
| `RATE_LIMIT_DEFAULT_PER_MINUTE` | `300` | Global per-IP ceiling |
| `DEMO_CLINIC_SLUG` | `city-clinic` | Target clinic for `seed:demo` |
| `MAILJET_*` / `SMTP_*` | empty | Email (codes log to console when unset) |
| `GROQ_API_KEY` | empty | Optional AI assistant |

### Web (`apps/web/.env`) — local Node only

| Variable | Example | Purpose |
|---|---|---|
| `VITE_DEV_PORT` | `5173` | Vite dev server port |
| `VITE_API_PROXY_TARGET` | `http://127.0.0.1:3001` | Dev proxy target for `/api` |

---

## Available Scripts

| Script | Description |
|---|---|
| `pnpm dev` | Start all apps in watch mode |
| `pnpm dev:api` / `pnpm dev:web` | Start one app |
| `pnpm build` / `pnpm lint` / `pnpm typecheck` | Build, lint, type-check |
| `pnpm db:up` / `pnpm db:down` / `pnpm db:logs` | Dev MySQL only (`docker-compose.dev.yml`) |
| `pnpm docker:up` / `pnpm staging:up` | Build and run staging stack |
| `pnpm docker:down` / `pnpm staging:down` | Stop staging stack |
| `pnpm docker:logs` / `pnpm staging:logs` | Follow staging logs |
| `pnpm docker:seed` | Re-run Super Admin + full demo seed in staging |

API scripts (`pnpm --filter @medislot/api <script>`):

| Script | Description |
|---|---|
| `seed` | Sync schema and create/update Super Admin |
| `seed:demo` | Full demo dataset (clinic, admins, doctors, schedules, bookings, invoices, attendance) |
| `test` | Unit tests |
| `test:e2e` | MySQL e2e suites (DB must be running) |
| `migration:generate` / `migration:run` / `migration:revert` | TypeORM migrations |

---

## Database

- Schema and ERD: [`docs/schema.md`](./docs/schema.md)
- Entities: `apps/api/src/database/entities/`
- Enums: `apps/api/src/database/enums.ts`
- Seeds: `apps/api/src/database/seeds/`

Update `docs/schema.md` whenever an entity changes.

---

## Team

Sadiksha (Platform & Booking Core), Urja (Doctors, Scheduling & Attendance, QA Lead), and Ramu (Design System & Patient/Money UI).

---

## Contributing

1. Create a feature branch from `main` for each issue.
2. Keep commits focused and use clear messages.
3. Open a pull request and get at least one review before merging.
4. Run `pnpm lint`, `pnpm typecheck`, and `pnpm build` before pushing. GitHub Actions (`.github/workflows/ci.yml`) runs these checks plus the API unit and MySQL e2e suites on every push and pull request to `main`.
