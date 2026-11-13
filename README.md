# Acme Payroll GraphQL API (NestJS)

Backend for a small company payroll and HR system: departments, employees and
salary history, weekly timesheets with approval, monthly pay runs that
calculate payslips (progressive income tax, social contribution, pension,
other deductions), reports and an audit log.

It exposes a **GraphQL API** (code-first, Apollo), a few **REST endpoints**
(health check and CSV exports) and a small **server-rendered admin console**
(Handlebars) for administrators and managers. Everything uses the same
services and the same SQLite database through Prisma.

## Tech stack

| Concern        | Choice |
|----------------|--------|
| Runtime        | Node.js 20+ |
| Framework      | NestJS 10 (Express) |
| API            | GraphQL code-first with `@nestjs/graphql` + Apollo Server 4, DataLoader for batching |
| Auth           | JWT (`@nestjs/jwt`), bcrypt password hashes, guards with `@Roles()` decorator |
| Database / ORM | SQLite + Prisma 5 (migrations, `prisma db seed`) |
| Admin UI       | NestJS MVC with Handlebars (`hbs`) |
| Tests          | Jest unit tests, one e2e suite with Supertest |

## Prerequisites

- Node.js **20 or newer** (tested with 20 and 24) and npm 10+
- No database server needed (SQLite file in `prisma/dev.db`)

## Getting started

```bash
npm install
npm start
```

`npm install` generates the Prisma client; `npm start` applies the migrations
and starts the server on **http://localhost:3000**. On the first start the
database is empty and the demo company is loaded automatically.

- Admin console: http://localhost:3000/admin
- GraphQL endpoint: http://localhost:3000/graphql (POST; use any GraphQL client, introspection is on)
- Health check: http://localhost:3000/health

Other scripts:

| Command | What it does |
|---------|--------------|
| `npm run start:dev` | Start in watch mode |
| `npm run build && npm run start:prod` | Production build |
| `npm run db:seed` | Load demo data with `prisma db seed` (no-op if data exists) |
| `npm run db:reset` | Drop the database, re-apply migrations and re-seed |
| `npm run db:migrate` | Create a new migration after changing `schema.prisma` |

Configuration lives in `.env` (defaults for local development are committed):
`DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `PORT`, `SKIP_SEED`.

## Demo accounts

Password for every account: `Passw0rd!`

| Email                | Role | Access |
|----------------------|------|--------|
| `admin@acme.test`    | ADMIN | Everything |
| `manager@acme.test`  | MANAGER (Engineering) | Employees, reports, approve/reject Engineering timesheets |
| `employee@acme.test` | EMPLOYEE (Ethan Brown, hourly) | Own profile, own payslips, own timesheets (GraphQL) |

The seed creates 5 departments, 25 employees (salaried and hourly, three
inactive), salary history, timesheets in every status, two paid pay runs
(September and October 2026) and a draft run for November 2026.

## Admin console (server-rendered)

| Route | Page |
|-------|------|
| `/admin/login` | Sign in (validation, wrong password message), sign out |
| `/admin` | Dashboard: headcount, last payroll, pending timesheets, next pay date, chart |
| `/admin/employees` | Search, department and status filters, pagination; `/admin/employees/:id` detail |
| `/admin/timesheets` | Status filter, approve / reject with reason |
| `/admin/pay-runs` | Create, calculate, review lines, approve, mark paid (locked); `/admin/pay-runs/:id` |
| `/admin/payslips/:id` | Print-friendly payslip |
| `/admin/reports` | Payroll cost by department for a month range, CSV export |

## GraphQL API

Authenticate with the `login` mutation and send the token as
`Authorization: Bearer <token>`.

```graphql
mutation {
  login(input: { email: "admin@acme.test", password: "Passw0rd!" }) {
    accessToken
    user { id role }
  }
}
```

```bash
curl -s http://localhost:3000/graphql -H 'Content-Type: application/json' \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"query":"{ employees(filter: {search: \"lee\"}) { total items { fullName department { name } } } }"}'
```

Main operations:

- Queries: `me`, `users`, `dashboard`, `departments`, `department`, `employees(filter)`, `employee(id)` (with `salaryHistory`, `payslips`), `timesheets(filter)`, `timesheet(id)`, `payRuns`, `payRun(id)` (with `payslips`), `payslip(id)`, `myPayslips`, `payrollCostReport(from, to)`, `rates`, `deductionTypes`, `auditLogs(filter)`
- Mutations: `login`, `createDepartment`, `updateDepartment`, `deleteDepartment`, `createEmployee`, `updateEmployee`, `deactivateEmployee`, `activateEmployee`, `addRaise`, `saveTimesheet`, `submitTimesheet`, `approveTimesheet`, `rejectTimesheet`, `createPayRun`, `calculatePayRun`, `approvePayRun`, `markPayRunPaid`, `updateRates`

## REST endpoints

| Method & path | Auth | Description |
|---------------|------|-------------|
| `GET /health` | none | Liveness + database check |
| `GET /exports/payroll-cost.csv?from=YYYY-MM&to=YYYY-MM` | admin, manager | Cost by department |
| `GET /exports/pay-runs/:id` | admin | All payslip lines of a run (CSV) |
| `GET /exports/payslips/:id` | admin or owner | One payslip (CSV) |

The exports accept the bearer token or the admin console cookie.

## Payroll rules

- Salaried: monthly gross = annual salary / 12.
- Hourly: rate x regular hours + rate x 1.5 x overtime, overtime = hours above 40 per week (approved timesheets of the period).
- Income tax (progressive, monthly gross): up to 1,000 at 0%, 1,000.01-4,000 at 15%, above 4,000 at 25% (editable via `updateRates`).
- Social contribution 5%, pension 3% if the employee opted in, plus a fixed "other" deduction per employee.
- Net = gross - tax - social - pension - other, rounded half-up to the cent. Money is stored in integer cents.

## Project structure

```
prisma/
  schema.prisma          data model
  migrations/            SQL migrations
  seed.ts                `prisma db seed` entry point
src/
  main.ts, app.setup.ts  bootstrap (validation, cookies, views)
  app.module.ts          GraphQL (Apollo) + DataLoader context
  common/                enums, money/date helpers, guards, decorators
  auth/                  login, JWT, users
  departments/ employees/ timesheets/ payroll/ reports/ settings/ audit/
  loaders/               request-scoped DataLoaders
  database/              demo data + seed on first start
  admin/                 server-rendered admin console (controllers)
  health/                GET /health
views/                   Handlebars templates for the admin console
public/                  CSS
test/                    e2e test (Supertest)
```

## Tests

```bash
npm test           # unit tests (calculator, auth, timesheets, pay runs)
npm run test:e2e   # boots the app against a fresh SQLite file and calls /health, GraphQL and /admin
```

CI (GitHub Actions) type-checks, builds, runs the unit tests, migrates and
seeds a database and runs the e2e suite on every push.
