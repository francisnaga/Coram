<picture>
  <source media="(prefers-color-scheme: dark)" srcset="public/coram-logo-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="public/coram-logo.svg" />
  <img alt="Coram — Practice Operating System" src="public/coram-logo.svg" width="420" />
</picture>

# Coram

**The practice operating system for modern legal chambers.**

Coram is a matter-centred workspace for running the day-to-day operations of a law office. It brings client records, matters, incoming work, tasks and court dates into one structured system, with firm-level access controls enforced at the database boundary.

Built for real chambers: clear records, accountable work and fewer things slipping through the cracks.

> Coram is practice-management software, not a source of legal advice. Lawyers remain responsible for legal judgment, filings, deadlines and client communications.

## What it does

- **Firm workspaces** — keep each firm's operational data strictly within its own tenant boundary, with safe multi-firm switching.
- **Client register** — maintain a searchable record of clients with edit workflows and audit-safe retention (no hard deletes).
- **Matter management** — organise matters, parties, staff assignments, sequential references (`MAT-YYYY-00001`) and immutable activity history inside a tabbed matter workspace.
- **Work queue** — capture incoming work, link it to a matter, triage it and convert it into assigned tasks with atomic audit trails.
- **Tasks** — track ownership, priority, overdue status, due dates and completion across staff.
- **Court diary** — record hearings, filing deadlines, appointments and follow-ups in Agenda and Month Calendar views, with timezone-safe scheduling, source notes and explicit lawyer verification.
- **Access control** — enforce firm membership and matter access in PostgreSQL Row-Level Security (RLS), not just in the interface.
- **Themeable editorial interface** — responsive Parchment (light) and Obsidian (dark) themes with accessible Radix dialogs, mobile drawer navigation and `⌘K` quick switching.

## Product status

The current foundation covers firm onboarding and settings, client and matter management, work queue, tasks and court diary.

Some capabilities are deliberately disabled until foundational gates pass:

- **Document upload and download** are disabled while private, durable object storage, access policies, retention rules and recovery checks are completed.
- **AI chat and document analysis** are disabled until matter permissions, audit logging and legal-source boundaries are validated.
- **Calendar integrations, notifications and staff invitation emails** remain future work.

This is intentional. Legal records need dependable permissions and storage before convenience features are switched on.

## Architecture

Coram is a two-service monorepo routed via `vercel.json` (Vercel Services):

| Service | Location | Responsibility |
| --- | --- | --- |
| Web app | `frontend/` | Next.js 16 (React 19) application and user interface |
| API | `backend/` | Express 5 (TypeScript) API with Zod v4 validation and authenticated business operations |

The browser calls the API through the same-origin `/api` path. In production, Vercel Services routes pages to `frontend/` and `/api/*` requests to `backend/`. In local development, `frontend/next.config.mjs` proxies `/api/*` to the local Express server.

### Stack

- Next.js 16, React 19, Tailwind CSS v4, Radix UI, TanStack Query v5
- TypeScript
- Express 5, Zod v4, Helmet, express-rate-limit
- Supabase Auth and PostgreSQL
- PostgreSQL Row-Level Security (RLS)
- Vercel Services

### Tenant model

Coram-owned tables, policies and RPCs live inside the dedicated `chambers` PostgreSQL schema (retained for migration continuity). Firm membership and matter access are enforced with database RLS policies and request-scoped authenticated clients — no Supabase service-role key is used at runtime.

The shared Supabase project also hosts sibling applications (`public` and `orvane` schemas), which remain untouched.

## Local development

### Requirements

- Node.js 20 or newer (CI runs Node 22)
- npm
- A Supabase project configured with the `chambers` schema migrations (`001`–`005`)

### Configure environment variables

Copy the templates and supply your staging values (never commit `.env` files):

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
```

### Install dependencies

From the repository root:

```bash
cd backend && npm ci
cd ../frontend && npm ci
```

### Run locally

Open two terminals from the repository root:

Terminal 1 — API (`http://localhost:5000`):

```bash
cd backend
npm run dev
```

Terminal 2 — Web app (`http://localhost:3000`):

```bash
cd frontend
npm run dev
```

Check API health at `http://localhost:5000/api/health`.

### Validate & build

```bash
# Backend
cd backend && npm run typecheck && npm run build && npm test

# Frontend
cd frontend && npm run lint && npm run typecheck && npm run build
```

## Database and deployment

Migrations live in `backend/migrations/`:

1. `001_firm_foundation.sql` — `chambers` schema, firms, memberships, clients
2. `002_matter_management.sql` — matters, sequential references, parties, assignments, activity
3. `003_work_queue_tasks.sql` — incoming work queue, tasks, conversion RPCs
4. `004_court_diary.sql` — court hearings, deadlines, source provenance, lawyer verification
5. `005_security_and_hardening.sql` — RBAC fixes, active-firm checks, audit log integrity, reference overflow fix, `updated_at` triggers, performance indexes, member profile directory helper

**Do not run migrations against a shared production project until a disposable staging environment has been provisioned and validated.**

Deployment architecture, environment-variable scope and release gates are documented in [the Vercel deployment guide](docs/14-VERCEL-DEPLOYMENT.md).

## Security and release gates

Coram is not ready for live client records until these external checks are complete:

1. Rotate/revoke any credentials exposed in historical Git commit `71b5d52`, review provider usage logs and consider rewriting public history.
2. Validate migrations `001`–`005` against a disposable Supabase staging project.
3. Verify tenant isolation across multiple firms, users and all 5 roles (`principal`, `lawyer`, `clerk`, `administrator`, `accounts`).
4. Implement and test private document storage (signed URLs, limits, retention) before re-enabling uploads.
5. Test backup and restore procedures.
6. Smoke-test authentication, workspace selection, `/api/*` routing and security headers in a Vercel Preview deployment.

## Project principles

- **Matter-centred:** work belongs in a clear place inside the firm's record.
- **Accountable:** tasks, assignments, verifications and status changes are traceable.
- **Private by default:** access is enforced at the database boundary.
- **Practical:** built for how chambers actually operate, not for a feature checklist.
- **Incremental:** dependable workflows come before AI or third-party integrations.

## License

MIT. See [LICENSE](LICENSE).
