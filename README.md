# Coram

**The operating system for a modern legal practice.**

Coram is a matter-centred workspace for running the day-to-day operations of a law office. It brings client records, matters, incoming work, tasks and court dates into one structured system, with firm-level access controls at its core.

Built for real chambers: clear records, accountable work and fewer things slipping through the cracks.

> Coram is practice-management software, not a source of legal advice. Lawyers remain responsible for legal judgment, filings, deadlines and client communications.

## What it does

- **Firm workspaces** — keep each firm's operational data within its own tenant boundary.
- **Client register** — maintain a searchable record of clients.
- **Matter management** — organise matters, parties, assignments, references and activity history.
- **Assistant** — type, speak, or send a photo, recording or email; it proposes changes and nothing is saved until approved.
- **Tasks** — track ownership, priority, due dates and completion.
- **Court diary** — record hearings, filing deadlines, appointments and follow-ups, with source notes and verification status.
- **Staff and access** — invite colleagues, set roles and grant access matter by matter.
- **Access control** — enforce firm and matter access in the database, not just in the interface.

## Product status

The current foundation covers firm onboarding, client and matter management, work queue, tasks, court diary, staff invitations and matter access.

Some capabilities are deliberately not enabled yet:

- Document upload and download are disabled while private, durable document storage and access checks are completed.
- AI capture turns a voice note, typed note or photo into assigned tasks and diary entries. It needs `ANTHROPIC_API_KEY` on the backend, and `TRANSCRIBE_API_KEY` (Groq by default) for voice notes.
- Capture saves clear items automatically, with undo. Court hearings, filing deadlines and anything the AI is unsure about wait for a person. Automatic saving can be switched off.
- Capture sends the note, photo or recording, staff names, and open matter titles and party names to these AI providers. Check that this is acceptable under the firm's confidentiality duties before using real client data.
- Calendar integrations, notifications and invitation emails remain future work.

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

Copy `backend/.env.example` to `backend/.env` and `frontend/.env.example` to `frontend/.env.local`, then fill in your own project values.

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

In development the web app proxies `/api` to the API on port 5000. Never commit environment files or place server secrets in browser-exposed variables.

### Gmail and Google Calendar (optional)

1. In Google Cloud Console, enable the Gmail API and the Google Calendar API.
2. Configure the OAuth consent screen in testing mode and add each lawyer's address as a test user.
3. Create a Web application OAuth client and add the site's address under Authorised JavaScript origins.
4. Set `NEXT_PUBLIC_GOOGLE_CLIENT_ID` on the frontend and redeploy.

The browser talks to Google directly. Coram's server stores no Google token, so each connection lasts about an hour and nothing runs in the background.

## Database and deployment

Database migrations are in `backend/migrations/` (apply `001` to `005` in order; see [its README](backend/migrations/README.md)).

**Do not run Chambers migrations against the shared production project until a disposable staging environment has been provisioned and validated.** The current Supabase plan does not support database branching. No Chambers migration has been applied to the live shared project.

Deployment architecture, environment-variable scope, local validation and release gates are documented in [the Vercel deployment guide](docs/14-VERCEL-DEPLOYMENT.md).

## Checks

```bash
cd backend && npm run typecheck && npm test && npm run build
cd frontend && npm run lint && npm run typecheck && npm run build
# against an empty PostgreSQL 16 database
PGDATABASE=coram_test backend/migrations/tests/run.sh
```

## Security and release gates

Coram is not ready for real client records until these checks are complete:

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
