# Implementation Status

**Branch:** `feat/chambers-os-foundation`
**Status:** Foundation in progress; not ready for real client data or production deployment.

## Delivered in this branch

### Product and engineering baseline
- Product charter, scope and deferred features.
- Initial repository audit and risk register.
- Architecture, matter-centred domain model, UX/workflow baseline, security baseline, delivery plan and testing strategy.

### Repository security work
- Removed the tracked backend environment file from this branch.
- Added repository-wide environment/generated-file exclusions.
- Removed the two identical unexplained obfuscated init files from the normal execution path and removed their npm precommands. They were not executed; their purpose was not established.
- Added backend environment template with placeholders only.
- Backend elevated client now accepts `SUPABASE_SECRET_KEY`, retaining the old variable as a temporary compatibility fallback.

### Firm workspace foundation
- Added `backend/migrations/001_firm_foundation.sql`.
- Adds `firms` and `firm_memberships`.
- Backfills one isolated legacy workspace and principal membership per existing Auth user.
- Adds nullable `firm_id` columns to legacy data tables and fails if known ownership relationships disagree or any row cannot be backfilled.
- Adds RLS for workspace and membership discovery and a user-authenticated workspace-creation RPC.
- Added read-only migration verification queries and migration instructions.
- Added request-scoped Supabase client using the signed-in user's JWT so RLS applies to new firm routes.
- Added `GET /api/firms` and `POST /api/firms`.
- Added `requireFirmContext` middleware to verify active membership for future firm-scoped API routes.

### Existing-code safety improvements
- AI client is constructed only when an AI operation is requested; the core API can start without an OpenAI key.
- Chat request validation now requires the `caseId` consumed by its controller.
- Removed logging of client chat instructions and upload-processing details.
- Added frontend and backend `typecheck` scripts.
- Added GitHub Actions CI for frontend lint/typecheck/build and backend typecheck.

## Deliberately not complete

- No migration has been executed against any Supabase project.
- No staging database test has been run.
- No firm selector/onboarding UI has been implemented yet.
- Existing client/case APIs still use legacy user-level ownership and have not yet been moved behind `requireFirmContext`.
- `firm_id` columns remain nullable during the transition; not all legacy write paths populate them.
- Matter-level access restrictions, staff invitations and detailed capabilities are not implemented yet.
- Existing document upload still lacks durable private object-storage persistence and has partial-failure concerns; do not use it for real privileged records.
- Existing chat/upload workflows still call paid AI services when invoked.
- Gmail, calendar, Inkto and court integrations are not implemented.
- No UI QA, accessibility audit, staging RLS test, restore drill or production security assessment has been completed.

## Verification status

| Check | Status | Evidence required next |
|---|---|---|
| Static source review | Partial | Finish inventory of all routes, storage policies and SQL |
| SQL syntax / migration execution | Not run | Apply only to disposable staging project and verify |
| Backend typecheck | Not run locally | GitHub Actions result |
| Frontend lint | Not run locally | GitHub Actions result |
| Frontend typecheck | Not run locally | GitHub Actions result |
| Frontend production build | Not run locally | GitHub Actions result |
| Tenant isolation tests | Not run | Two-user/two-firm RLS integration tests |
| Backup/restore test | Not run | Staging restore exercise |

## Next engineering sequence

1. Review this foundation and complete the GitHub checks.
2. Build the firm's first-run onboarding and active-firm selector UI.
3. Run the migration in an isolated staging Supabase project and prove RLS with at least two test users.
4. Migrate clients and legacy cases into matter-aware APIs with firm context and matter-level permissions.
5. Add automated database/API tests before enabling shared staff access.
6. Replace legacy document handling with private durable storage, versioning and download authorisation.
7. Implement Work Queue, tasks and diary as connected workflows.

## Operational warning

The public Git history contained apparent Supabase elevated and OpenAI credentials. Removing the environment file from the current branch does not revoke them or erase Git history. The account owner must rotate/revoke them and review usage before relying on the project.