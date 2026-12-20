# CampusFix — Smart College Complaint Management System

A full-stack college complaint management web application built with **React + Vite + Express + Cloud SQL (PostgreSQL) + Drizzle ORM + Firebase Auth + Google Gemini AI + Resend Email Integration**, plus standalone **Supabase migration SQL and Edge Functions** in `/supabase/`.

## Core Capabilities

- **Public Website**: Responsive landing page with live PostgreSQL statistics, feature showcase, 4-step workflow, and contact form.
- **Authentication & Lockout Security**:
  - Student & Staff registration (Staff registration toggleable by Admin).
  - Protected Admin login (public Admin registration disabled).
  - Server-side **5 consecutive failed login attempts → 15-minute temporary lockout**.
  - `scrypt` salted password hashing, timing-safe comparison, non-enumerating errors, and verified Google Sign-In via Firebase Auth.
  - One-time Admin initialization when no Admin account exists yet, plus single-use Admin invitation tokens and last-active-Admin deactivation protection.
- **Role-Based Dashboards**:
  - **Student**: Submit complaints with supporting images, track status timeline in real time, receive status notifications, and submit 1–5 star resolution feedback.
  - **Staff**: All reporting & tracking capabilities plus a dedicated **Assigned Work** queue (update progress remarks and propose resolutions without independently closing tickets).
  - **Admin**: 14-section console featuring live KPIs, interactive Recharts analytics, Gemini AI operations briefing, complaint filtering/assignment/resolution/rejection, user/admin management, feedback review, email delivery logs, audit logs, date-filtered CSV reports, and system settings.
- **Server-Side Gemini AI**: Advisory category/priority/department recommendations, duplicate detection against recent complaints, writing refinement, and live Admin dashboard briefings.
- **Notifications & Email Alerts**: Real-time SSE updates, in-app notification center, and Resend email alerts sent exclusively to the Admin notification email on new Student/Staff complaints with deduplication and retry logging.

## Environment Variable Names

Set these via your environment / Secrets panel (never commit values):

- `GEMINI_API_KEY`
- `APP_URL`
- `RESEND_API_KEY` (optional — logs to Email Delivery Logs when omitted)
- `RESEND_FROM_EMAIL` (optional)
- `ADMIN_NOTIFICATION_EMAIL` (defaults to `sachingaddada6@gmail.com`)
- `SESSION_SECRET` (optional — falls back to in-memory random bytes)
- `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`, `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD`

## External Supabase Artifacts

- `supabase/migrations/001_campusfix_schema.sql`: PostgreSQL schema with Row Level Security policies.
- `supabase/functions/send-complaint-email/index.ts`: Resend Edge Function template.
