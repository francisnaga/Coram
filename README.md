![Chambers OS](public/chambers-os-logo.svg)

# Chambers OS

**The operating system for a modern legal practice.**

Chambers OS is a matter-centred workspace for running the day-to-day operations of a law office. It brings client records, matters, incoming work, tasks and court dates into one structured system, with firm-level access controls at its core.

Built for real chambers: clear records, accountable work and fewer things slipping through the cracks.

> Chambers OS is practice-management software, not a source of legal advice. Lawyers remain responsible for legal judgment, filings, deadlines and client communications.

## What it does

- **Firm workspaces** — keep each firm's operational data within its own tenant boundary.
- **Client register** — maintain a searchable record of clients.
- **Matter management** — organise matters, parties, assignments, references and activity history.
- **Work queue** — capture incoming work, triage it and convert it into assigned tasks.
- **Tasks** — track ownership, priority, due dates and completion.
- **Court diary** — record hearings, filing deadlines, appointments and follow-ups, with source notes and verification status.
- **Access control** — enforce firm and matter access in the database, not just in the interface.

## Product status

The current foundation covers firm onboarding, client and matter management, work queue, tasks and court diary.

Some capabilities are deliberately not enabled yet:

- Document upload and download are disabled while private, durable document storage and access checks are completed.
- AI chat and document analysis are not enabled.
- Calendar integrations, notifications and staff invitation workflows remain future work.

This is intentional. Legal records need dependable permissions and storage before convenience features are switched on.

## Architecture

The repository is a two-service application:

| Service | Location | Responsibility |
| --- | --- | --- |
| Web app | `frontend/` | Next.js application and user interface |
| API | `backend/` | Express API and authenticated business operations |

The browser calls the API through the same-origin `/api` path. Vercel Services routes application pages to the frontend and API requests to the backend.

### Stack

- Next.js and React
- TypeScript
- Express
- Supabase Auth and PostgreSQL
- Row-level security (RLS)
- Tailwind CSS
- Vercel Services

### Tenant model

Chambers-owned tables and functions live in the dedicated `chambers` Postgres schema. Firm membership and matter access are enforced with database policies and request-scoped authenticated clients.

The selected Supabase project also hosts other applications. Its existing `public` and `orvane` schemas must remain untouched. Supabase Auth is project-wide, so identity storage is shared even though Chambers business data is isolated.

## Local development

### Requirements

- Node.js 20 or newer
- npm
- A Supabase project configured for the Chambers schema

### Install dependencies

From the repository root:

```bash
cd frontend
npm ci

cd ../backend
npm ci
```

### Run locally

Open two terminals from the repository root.

Terminal 1 — frontend:

```bash
cd frontend
npm run dev
```

Terminal 2 — API:

```bash
cd backend
npm run dev
```

Configure each service using its own environment file. Use the variable names documented in [the Vercel deployment guide](docs/14-VERCEL-DEPLOYMENT.md). Never commit environment files or place server secrets in browser-exposed variables.

## Database and deployment

Database migrations are in the repository's Supabase migration directory. Read the migration and verification SQL before applying anything.

**Do not run Chambers migrations against the shared production project until a disposable staging environment has been provisioned and validated.** The current Supabase plan does not support database branching. No Chambers migration has been applied to the live shared project.

Deployment architecture, environment-variable scope, local validation and release gates are documented in [the Vercel deployment guide](docs/14-VERCEL-DEPLOYMENT.md).

## Security and release gates

Chambers OS is not ready for real client records until these checks are complete:

1. Validate all migrations against a disposable Supabase staging project.
2. Verify tenant isolation across multiple firms, users and membership roles.
3. Implement and test private document storage, authorised downloads, limits and retention.
4. Test backup and restore procedures.
5. Rotate credentials that were exposed in earlier Git history and review provider usage.
6. Smoke-test authentication, workspace selection and API routing in a Vercel Preview.

A green build is not a substitute for these checks. Do not add production client data before they pass.

## Project principles

- **Matter-centred:** work should have a clear place in the firm's records.
- **Accountable:** tasks, assignments and important changes should be traceable.
- **Private by default:** access belongs at the database boundary.
- **Practical:** build for how chambers actually work, not for a feature checklist.
- **Incremental:** ship dependable workflows before adding AI or integrations.

## License

MIT. See [LICENSE](LICENSE).
