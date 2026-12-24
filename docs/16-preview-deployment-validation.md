# Preview deployment validation

This branch exists to validate the merged Chambers OS code against the Vercel Preview environment.

- The frontend and Express API are deployed as Vercel Services.
- The browser calls the backend through the same-origin `/api` path.
- Preview-only Supabase variables point to the shared WhatsApp AI Desk project.
- Chambers OS database objects are not yet installed. Do not enter real client data or use this preview for legal work until the dedicated `chambers` schema, RLS policies, private storage and restore procedures are verified.
- The legacy chat, case and document upload endpoints are intentionally disabled.
