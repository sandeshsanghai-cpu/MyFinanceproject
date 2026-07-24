# FinCRM — Finance & Expense CRM (PRD)

_Last updated: 2026-07-24_

## Original Problem Statement
Role-Based CRM System for Finance & Expense Management with Super Admin / Admin / User roles, daily cash collection, expenses tracking, printable A4 daily sheet with currency denominations, reports (date-wise filters + PDF export), dashboard, category & module management, audit logs, WhatsApp daily report sharing.

## User Choices Locked
- **Stack:** React + FastAPI + MongoDB (PHP/MySQL not supported on platform)
- **Currency:** ₹ (INR), denominations 500 / 200 / 100 / 50 / 20 / 10 only
- **Export:** PDF only
- **Advanced features:** All including WhatsApp (Meta Cloud API — credentials to be added later)
- **Default super admin:** `admin@crm.com` / `Admin@123` (change via `.env`)

## Architecture
- Backend `/app/backend/server.py` (single FastAPI app, `/api` prefix, MongoDB via motor, JWT auth in httpOnly cookies + Bearer fallback, bcrypt password hashing, ReportLab PDF, httpx for Meta WhatsApp Cloud API)
- Frontend React 19 + Tailwind + shadcn/ui + Recharts; SPA with `AuthContext`, `ProtectedRoute`, role-scoped routes.

## User Personas
- **Super Admin** — full control (users incl. super admins, modules toggle, category CRUD, all data, all reports).
- **Admin** — user CRUD (non-super-admin), all collections & expenses, reports, audit logs. Cannot modify modules/categories.
- **User** — own collections & expenses CRUD, view daily sheet, generate own printable sheet.

## Core Requirements — Delivered (v1)
- [x] Auth: login/logout/refresh/me, JWT + bcrypt, role-based dashboard redirect, session cookies
- [x] Users CRUD (Admin + Super Admin)
- [x] Modules list + toggle active/visible (Super Admin)
- [x] Expense Categories CRUD (Super Admin)
- [x] Collections CRUD with Cash/UPI/Bank Transfer/Card modes + date filters
- [x] Expenses CRUD with category + date filters
- [x] Dashboard: today's collection, expense, net balance, mode-wise, 7-day trend, 6-month summary charts
- [x] Daily Sheet (A4 printable): mode-wise left, category-wise right, denominations 500/200/100/50/20/10 with auto totals, save per user+date
- [x] Reports: filter by date range + kind (combined/collection/expense) + PDF export
- [x] Audit Logs (all create/update/delete events)
- [x] WhatsApp share (Meta Cloud API) — env-driven, returns preview when unconfigured
- [x] Role-scoped sidebar; RBAC enforced server + client
- [x] Design: Swiss/high-contrast light theme with Work Sans + IBM Plex Sans + JetBrains Mono

## Testing
- 35/35 backend pytest cases passing (`/app/backend/tests/test_crm_api.py`)
- Playwright E2E flows verified for both super_admin and user roles

## Backlog (Prioritized)
- **P1** WhatsApp keys wire-up (once user adds them to `.env`)
- **P1** Attach ₹ TTF (e.g. Noto Sans) to ReportLab so PDF renders `₹` glyph natively (currently uses `Rs.`)
- **P2** Multi-branch support (users → branch_id + branch filter in reports)
- **P2** Excel export alongside PDF
- **P2** Failed-login brute-force lockout (5 attempts / 15 min)
- **P2** Password reset flow (forgot / reset via email)
- **P3** Mobile REST API tokens for external clients

## Files of Note
- `/app/backend/server.py`
- `/app/backend/.env` (JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD, WHATSAPP_*)
- `/app/frontend/src/App.js` (router)
- `/app/frontend/src/pages/*.jsx`
- `/app/memory/test_credentials.md`
- `/app/design_guidelines.json`
