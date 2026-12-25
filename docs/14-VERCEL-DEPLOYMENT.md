# Vercel deployment

## Architecture

This repository is configured as one Vercel Services deployment with two independently built services:

- `frontend`: Next.js application rooted at `frontend/`. It receives all public paths other than `/api/*`.
- `backend`: Express API rooted at `backend/`. It receives public requests under `/api/*` through the top-level rewrite.

The API retains the `/api` prefix because Vercel Services forwards the original request path to the selected service. Do not strip the prefix in a rewrite.

The frontend browser uses the same-origin `/api` base URL. There is no frontend-to-backend server-side call, so no private service binding is currently required. If a future server-side component calls the API directly, add a binding to the caller and use the injected URL at runtime (not during build or in middleware).

## Vercel project settings

- Connect the GitHub repository `francisnaga/coram`.
- Set the project framework to **Services**.
- Keep the project root at the repository root (do not set it to `frontend/`).
- Use `main` as the production branch.
- Let `vercel.json` define each service root and framework. Do not add project-wide build/install commands that override per-service detection.

Vercel Services is currently documented as Beta. Validate preview deployments before enabling production traffic.

## Environment variables

Configure variables in Vercel Project Settings for the appropriate environments.

Frontend (Production, Preview, Development):
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`

Backend (Production, Preview, Development):
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `CORS_ALLOWED_ORIGINS` only when cross-origin browser clients are intentionally supported. Same-origin Vercel routing does not need CORS.

Use the Supabase project URL and public anon/publishable key only. Never put a Supabase service-role key, database password, JWT signing secret, or third-party API key in a `NEXT_PUBLIC_*` variable or frontend bundle. Keep secret values in Vercel's encrypted environment-variable store.

Do not copy credentials from historical repository files. Rotate any credentials that were previously committed before using this deployment.

## Supabase Auth settings

Keep email confirmation on, and add `/workspace` and `/auth/reset` on each deployed origin to the allowed redirect URLs.

`/api/health` returns 503 when the API is missing its environment variables.

## Release gates

A successful Vercel build does not mean the application is production-ready. Before production traffic or privileged client data:

1. Confirm the intended Coram Supabase project and implement/test the schema isolation plan. The selected WhatsApp AI Desk project contains existing applications in `public` and `orvane`. Coram is being isolated in a separate `chambers` schema. The new migrations no longer alter legacy `public` tables or auto-create Chambers workspaces for every existing Auth user. Supabase Auth itself remains project-wide and is shared by apps on this project.
2. Add `chambers` to Supabase Dashboard → Integrations → Data API → Exposed schemas, preserving `public` and `orvane`; grant only the required schema/table/function privileges. Then apply migrations 001–005 and validate them against a disposable staging database.
3. Test authenticated RLS isolation with at least two firms and multiple membership roles.
4. Verify private document storage, upload limits, access controls and retention.
5. Test backups and restoration.
6. Complete dependency and security review; rotate exposed historical credentials and review provider usage.
7. Deploy a Vercel Preview, smoke-test login, workspace selection, `/api` routes and error handling, then promote only after approval.

## Local validation

Install each service's dependencies using its own lockfile. Run the frontend and backend test/build scripts from their respective directories. Use the Vercel CLI `vercel dev` from the repository root to validate Services routing locally after linking or using local mode.
