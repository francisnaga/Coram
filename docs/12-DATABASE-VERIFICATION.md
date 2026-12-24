# Database verification (24 December 2026)

Migrations 001 and 002 were run on a local PostgreSQL 16 with a minimal Supabase stub.
They apply cleanly and backfill legacy rows. Behaviour tests then found the defects fixed in
`backend/migrations/003_access_fixes.sql`.

| Defect after 002 | Effect |
|---|---|
| Client insert with `RETURNING` rejected by RLS | No role could add a client through the API |
| No `public.users` row for new signups | New accounts could not add a client |
| Legacy case policy ignored firm | Cross-firm case rows possible; new cases had no `firm_id` |
| Any client ID could be linked to a new matter | A lawyer could gain access to a client they could not see |
| Revoked members kept clients they had entered | Access survived removal |
| Direct `UPDATE` on `matters` allowed | Changes could skip the activity log |
| Seeding function callable by `anon` | Unnecessary anonymous write path |

Run: `python3 backend/tests/db/test_isolation.py` (add `--without-003` to reproduce).

## Not covered
- A real Supabase project (grants, auth triggers and PostgREST behaviour are only approximated).
- pgvector and the vector search functions.
- Express controllers, storage, and the frontend.
- Tasks, diary, work queue and private document storage are not built yet.
