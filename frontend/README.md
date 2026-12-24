# Coram Web Frontend

Next.js 16 (App Router, React 19, Tailwind CSS v4) web interface for **Coram**, the practice operating system for modern legal chambers.

## Environment variables

Copy `.env.example` to `.env.local` and configure your Supabase project URL and publishable/anon key:

```bash
cp .env.example .env.local
```

Never put server secrets or Supabase service-role keys in `NEXT_PUBLIC_*` variables.

## Development

```bash
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). API requests to `/api/*` are proxied to `BACKEND_API_URL` (defaults to `http://localhost:5000`).

## Scripts

- `npm run dev` — start local dev server
- `npm run lint` — run ESLint
- `npm run typecheck` — run TypeScript checks
- `npm run build` — build production bundle
- `npm run start` — serve production bundle
