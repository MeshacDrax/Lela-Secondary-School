## Persistent school records

With PostgreSQL running, the API creates `lela_collections` on first startup. It stores each collection as a JSONB array, locks collections in a consistent order, and commits related changes together before responding. This suits a small installation. Writes serialize and load all collections, so benchmark before scaling. The Prisma schema below is a separate design and is not used by these routes.

### Local testing

Use the README quick start. The example environment opts into demo data on first startup. Restarting never reseeds existing collections. Keep the Docker volume and avoid `docker compose down -v`. For a restart test with synthetic data, run these commands from the repository root after building.

```sh
docker compose exec -T postgres createdb -U lela lela_test
TEST_DATABASE_URL=postgresql://lela:lela_password@localhost:5432/lela_test node apps/api/test/persistence.mjs
```

### Live installation

Use a dedicated empty PostgreSQL database with durable storage, restricted access, TLS, and automated encrypted backups. Test restoration regularly. Configure the API through private environment variables.

- Set `NODE_ENV=production`, `DATABASE_URL`, a random `JWT_SECRET` of at least 32 characters, and `WEB_ORIGIN` matching the frontend origin. Leave `SEED_DEMO` disabled.
- For the first start only, set `INITIAL_USERS` to a JSON array with at least one administrator. Replace all example values, including the password. Add other staff accounts such as ACCOUNTANT and PRINCIPAL as needed. Remove this variable after setup.

```json
[{"id":"staff-01","name":"School Administrator","email":"admin@example.org","role":"ADMIN","avatarInitials":"SA","password":"<unique random password>"}]
```

Set the GitHub Actions repository variable `VITE_API_BASE_URL` to the HTTPS API origin and rebuild Pages. The Pages workflow defaults to the school Vercel API and verifies database readiness and access controls before publishing. Existing browser records and records from older running servers are not imported automatically. Export and reconcile them before switching. Never place database credentials in frontend variables.

### Prisma reference design

# Database Schema Guide

The Prisma schema is located at:

```text
apps/api/prisma/schema.prisma
```

## Covered Domains

- Users and role-based access.
- Students, guardians, classes, streams, admissions, transfers, alumni state, medical information, and academic history.
- Staff profiles, subjects, attendance, leave, payroll, and performance notes.
- Attendance sessions with manual or QR/biometric-ready methods.
- Subjects, exams, grading scales, assignments, report-card-ready results, transcripts, rankings, and analytics-ready exam scores.
- Timetable slots with unique teacher and room constraints for conflict prevention.
- Fee structures, fee accounts, payments, receipts, expenses, and M-Pesa-ready payment providers.
- Announcements, message threads, and notification audiences.
- Library catalog, loans, returns, and fines.
- Inventory and asset tracking.
- Hostel rooms and allocations.
- Transport routes, drivers, and student allocation.
- AI insights, backup runs, and audit logs.

## Secondary School Levels

`SchoolClass.level` stores the Kenyan senior secondary grade number. Valid levels
for this system are `10`, `11`, and `12`, displayed as Grade 10, Grade 11, and
Grade 12. Streams belong to a class level, so names such as `Grade 10 Green`
combine the grade with its stream. Alumni records remain separate from active
Grade 10–12 classes.

## Local PostgreSQL Setup

```bash
docker compose up -d postgres
npm install
cp .env.example .env
npm run prisma:generate
npm --workspace @lela/api run prisma:migrate
```

## Migration Strategy

1. Keep `schema.prisma` as the source of truth.
2. Create migrations with `npm --workspace @lela/api run prisma:migrate`.
3. Review generated SQL before applying in production.
4. Run backups before migrations that modify existing tables.
5. Seed reference data for roles, grading scales, classes, streams, subjects, rooms, and fee structures.

## Indexing Priorities

- `User.email`
- `Student.admissionNumber`
- `Student.studentId`
- `Student.classId`
- `Student.status`
- `StudentAttendance.studentId`
- `ExamResult.studentId`
- `AuditLog.module`
- `AuditLog.createdAt`
