# Database migrations

## Current migration

`001_firm_foundation.sql` is the first additive Chambers OS migration.

It assumes the existing base schema (`backend/schema.sql`) and dashboard expansion (`backend/schema.v2.sql`) have already been applied to the target Supabase project.

### What it does

- Creates `firms` and `firm_memberships`.
- Creates one isolated legacy workspace for each existing Supabase Auth user, with that user as principal.
- Adds nullable `firm_id` references to existing clients, cases, documents, document chunks, chat sessions and messages.
- Backfills legacy rows to their owner's workspace.
- Stops if known legacy parent/child ownership relationships disagree or any row cannot be assigned to a firm.
- Adds firm and membership RLS policies and a user-authenticated workspace-creation RPC.

### What it deliberately does not do

- It does not make all firm members able to read all clients, cases or documents.
- It does not make legacy `firm_id` columns NOT NULL yet because the existing client/case/upload APIs have not all been migrated to send firm context.
- It does not remove old user-based RLS policies.
- It does not implement invitations, matter-level access grants or matter-role assignments.
- It does not run itself and has not been tested against the user's live database.

This staging avoids silently granting every staff member access to privileged legal records before matter-level permissions exist.

## Applying safely

1. Rotate credentials exposed in the public Git history before using the project.
2. Create a dedicated non-production Supabase project.
3. Apply the existing base SQL and dashboard schema to that project, or confirm the project already has the complete expected schema.
4. Take a database backup/snapshot and verify a restore path.
5. Review the preflight block and compare row counts in the target project.
6. Run this migration in the non-production project only.
7. Verify every existing user received exactly one legacy workspace and active principal membership.
8. Verify no existing client, case, document, chunk, chat session or message has a null `firm_id`.
9. Test workspace listing/creation with two different authenticated users.
10. Test that a user cannot list another firm's workspace or membership.
11. Record the result and any exceptions before planning the next migration.

Do not run this migration against production merely because it is additive. Production rollout requires a reviewed backup, restore test, current schema comparison and a maintenance/rollback plan.

## API configuration

The firm API uses an authenticated, request-scoped Supabase client with the user's access token so RLS applies. Configure:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY` (or `NEXT_PUBLIC_SUPABASE_ANON_KEY` on the backend)
- `SUPABASE_SECRET_KEY` for existing legacy backend operations that still use the server-side elevated client

Do not expose the secret key to browser code. Do not commit real environment files. The OpenAI key is not required to boot the core firm API after the AI client is made lazy.

## Verification status

The SQL has been authored and reviewed statically through GitHub source inspection. It has not been executed against PostgreSQL/Supabase, and no database test result is claimed. A proper staging migration run and RLS integration tests are required before this becomes an approved deployment migration.
