# Lela Secondary School Management System

A modern full-stack school management platform for **Lela Secondary School**, built with React, Express, JWT authentication, role-based access control, demo data, and a PostgreSQL-ready Prisma schema.

## What Is Included

- Responsive admin dashboard with analytics, quick actions, charts, dark/light mode, and global search.
- Role-aware modules for administrators, principals, teachers, students, parents, accountants, and librarians.
- Student, staff, academic, timetable, finance, portal, communication, library, inventory, hostel, transport, audit, backup, and AI insight surfaces.
- Express REST API with JWT login, RBAC middleware, reporting exports, SSE-ready real-time notifications, and demo seed data.
- Prisma PostgreSQL schema covering users, students, staff, classes, attendance, exams, fees, payments, assets, library records, transport, hostels, audit logs, and announcements.
- API, architecture, deployment, database, and security documentation.

## Quick Start

```bash
npm install
cp .env.example .env
docker compose up -d --wait postgres
npm run dev
```

Frontend: [http://localhost:5173](http://localhost:5173)  
API: [http://localhost:4000](http://localhost:4000)

## GitHub Pages

The repository includes `.github/workflows/deploy-pages.yml`. After the code is pushed to `main`, GitHub Actions builds `apps/web` and publishes the static frontend to GitHub Pages.

Expected Pages URL:

[https://meshacdrax.github.io/Lela-Secondary-School/](https://meshacdrax.github.io/Lela-Secondary-School/)

GitHub Pages hosts the frontend only. The Express API should be deployed separately to a Node-compatible host and wired into the frontend with `VITE_API_BASE_URL`. Publishing requires a healthy school API and disables offline demo login.

## Demo Credentials

| Role | Email | Password |
| --- | --- | --- |
| Admin | admin@lela.sch.ke | Admin@123 |
| Principal | principal@lela.sch.ke | Principal@123 |
| Deputy Principal | deputy@lela.sch.ke | Deputy@123 |
| Teacher | teacher@lela.sch.ke | Teacher@123 |
| Student | student@lela.sch.ke | Student@123 |
| Parent | parent@lela.sch.ke | Parent@123 |
| Accountant | accounts@lela.sch.ke | Accounts@123 |
| Librarian | librarian@lela.sch.ke | Library@123 |

## Finance Workflows

- Accountants record student fee payments and can print or edit submitted payment receipts.
- Accountants record expenses and school purchases; each starts as pending approval.
- Principals and Deputy Principals approve or reject pending expenses and purchase payments.
- Expenses and payments are committed to PostgreSQL.

## Production Notes

The API requires PostgreSQL. See [database setup](docs/DATABASE.md) for live accounts, backups and testing. Demo credentials are for local testing only.

See:

- [API documentation](docs/API.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Database schema guide](docs/DATABASE.md)
- [Deployment guide](docs/DEPLOYMENT.md)
- [Security guide](docs/SECURITY.md)

## School workflows

Use an API-connected session for the full workflows. The production Pages workflow requires a healthy API. Browser-only demo mode must be explicitly enabled in a separate local build. Existing parent and student sessions must sign in again for the linked student ID to appear in their token.

- Home refreshes totals on navigation, focus and every minute while visible. Attendance uses Nairobi dates and counts late arrivals as present.
- In Students, select a profile to print an ID or edit details. An administrator or principal can create a parent login after verifying the guardian. Each login links to one student.
- In Academics, enter a score out of 100. Report cards cover the selected student's filtered results, with an unweighted mean. Confirm the provisional A/B/C/D thresholds of 80/70/60/50 with the school before official use.
- In Finance, select an account to set tuition, boarding and other charges in whole KES. The accountant records externally verified M-Pesa codes and prints receipts. No funds are transferred or automatically reconciled.
- In Teachers & Staff, filter by subject and open a teacher to change classes and subjects.
- In Attendance, choose a date and class. Changing a status saves it immediately. Clear the search to see the daily register and print it.
- Family updates show linked marks, balances and absence notices inside the portal. They do not send SMS or email.
