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
## Latest implementation slice

### Tenant setup and authentication
- Added the firm workspace API using request-scoped Supabase clients carrying the authenticated user's JWT.
- Added `GET /api/firms`, `POST /api/firms`, the workspace-creation RPC and active membership guard.
- Added the additive firm/membership migration and read-only verification queries.
- Added a `FirmRecord` contract and API helpers. The browser stores an active firm ID, but no firm switcher is exposed until business APIs enforce firm scope.

### Existing API safety
- Authentication for the updated API middleware now validates with the user-scoped client rather than the global elevated client.
- Legacy client and case read/write controllers now use request-scoped user JWT clients so existing RLS applies.
- Case creation verifies the linked client belongs to the authenticated user's legacy records.
- Legacy client and case hard-delete controllers now return HTTP 409. The frontend no longer shows hard-delete actions because the prior schema could cascade into related legal records.
- These legacy routes remain user-scoped, not yet firm-scoped; they are not the multi-user firm implementation.

### Frontend quality
- Added shared API record/input types and typed API helpers.
- Removed lint errors from the dashboard, client, case, chat, auth, header, upload and document views found during CI.
- Disabled direct document URL links in the old document page and added a warning until private storage and download authorisation exist.
- Removed misleading placeholder counts for documents and AI responses.

### CI and tests
- Added backend unit tests for Bearer-token parsing and added `npm test` to CI.
- The first backend typecheck failure caused by Express type augmentation was fixed; a subsequent CI run reported backend typecheck success.
- Frontend lint was reduced from 21 errors to 2 errors in the previous run, and those last two `any` annotations were removed.
- A new CI run is in progress for the latest commits. Do not treat lint/typecheck/build as passing until that run finishes successfully.

## Remaining first-slice blockers
- Confirm current CI run passes frontend lint, frontend typecheck, backend typecheck, backend tests and Next.js build.
- Review and test `001_firm_foundation.sql` in a disposable Supabase staging project; no live migration has been executed.
- Add integration tests with at least two users and two firms before shared access is enabled.
- Implement matter-level access and capabilities before changing old clients/cases APIs to firm-wide access.
- Replace the old upload pipeline with private durable storage and authorised downloads before handling real client files.
- Complete the full repository security and dependency audit; `npm ci` reported dependency advisories which still need triage.
## Workspace onboarding UI
- Added a first-run /workspace screen that calls the authenticated firm API.
- Existing accounts with one active workspace are routed to the dashboard and have the workspace ID stored locally.
- New accounts with no workspace can create one through the create_firm_workspace RPC.
- Accounts with multiple firm memberships are intentionally blocked from switching in this build; legacy client/case APIs do not yet enforce firm context.
- Sign-in now routes through workspace setup.
- Added a proposed role/matter permission matrix and open validation decisions in docs/10-PERMISSION-MATRIX.md.

## Latest verified CI

GitHub Actions run #66 completed successfully for commit ffdd7d2917121e6245469f848959f64c1b3541f0:
- Frontend lint: passed.
- Frontend TypeScript typecheck: passed.
- Next.js production build: passed.
- Backend TypeScript typecheck: passed.
- Backend unit tests: passed (4 Bearer-token parser tests).

This verifies compilation and the included unit tests. It does not verify PostgreSQL migration execution, tenant isolation, production security, or the use of real client data.
## Matter Management slice — implementation in progress

### Added
- `backend/migrations/002_matter_management.sql`: firm-specific practice-area types, atomic reference counters, matters, assignments, parties and append-only activity records.
- Composite foreign keys keep matter types, clients, assignments and parties inside the same firm.
- PostgreSQL access functions and RLS: principals can view all firm matters; other staff require active matter assignments. Client access is limited to principals/administrators, the record creator or users with access to a linked matter.
- Database RPCs create matters, add parties and update matter state with audit activity. Normal authenticated sessions cannot hard-delete matters, parties or activity records.
- Matter APIs: list, type catalogue, detail, create, update status/details and add party. All routes require authentication and active firm context.
- Client API is now firm-scoped. New client records inherit active firm ID and user ID; client RLS controls visibility and edit permission.
- Frontend matter register with search, status filter and create form.
- Matter detail view with parties, assignments/access summary, activity history and permission-aware status/party actions.
- Sidebar and overview dashboard now use matters as the main operational record.
- Matter schema validation tests added.

### Important implementation limits
- Migration 002 has not been executed. SQL and RLS are authored but still require disposable staging execution and review.
- There are not yet database integration tests proving cross-firm and matter-level isolation.
- Matter assignments currently default to the creating lawyer/principal; team-member invitation and assignment UI is not included yet.
- Existing legacy cases are not automatically converted to matters. That requires a separate reconciliation/mapping process.
- Tasks, Work Queue, diary, secure documents and integrations remain future slices.
- Do not load privileged client records until migrations, RLS, file storage and restore tests are verified.
## Work Queue and Tasks slice — implementation in progress

### Added
- `backend/migrations/003_work_queue_tasks.sql`: `work_items`, `tasks`, separate activity records, firm-safe foreign keys, RLS and controlled RPCs.
- Read-only migration verification file `backend/migrations/003_work_queue_tasks_verify.sql`.
- Backend Zod schemas, controllers and routes for work item capture/list/detail/triage and task create/list/detail/update.
- Routes are mounted at `/api/work-items` and `/api/tasks`; both require authentication and active firm context.
- Frontend API types and clients for work items and tasks.
- Work Queue screen with capture, source/status filters, triage/dismiss notes, optional matter link and task conversion.
- Task register with status/priority/due-state filters, create task, start, complete and reopen actions.
- Sidebar navigation now includes Work Queue and Tasks.
- Backend schema tests for Work Queue and task request validation.

### Security and domain constraints
- A matter-linked work item/task inherits matter visibility; staff cannot bypass matter assignment by being the original creator or assignee.
- Only principals/administrators can reassign unlinked items or tasks to another member.
- Assignees must be active firm members; matter-linked assignees must also have active matter assignment.
- A work item can be converted into a task only once.
- Normal API roles cannot hard-delete queue items, tasks or activity records.

### Not yet verified
- Migration 003 has not been executed; its RLS and RPCs still require staging review and integration tests.
- Current test additions cover request schemas, not database access policies.
- No reminder/notification jobs or diary are included in this slice.
- Task assignee UI is intentionally self-assignment by default; team assignment management will need the separate member/assignment interface.
## Court Diary slice — implementation in progress

### Added
- `backend/migrations/004_court_diary.sql`: firm/matter-linked diary events and append-only diary activity.
- Hearing and filing-deadline events must have a matter and a source note and start unverified.
- Verification and dispute RPCs require an active principal/lawyer; matter-linked dates additionally require work access to the matter.
- Changing a verified or disputed start/end, all-day setting or source note/reference resets verification to unverified. The activity metadata records old/new values.
- Event cancellation/completion preserves the record; only scheduled events can be newly verified or disputed.
- Diary API: list, detail, create, update, verify and dispute, all behind authentication and active firm context.
- Agenda-first `/dashboard/diary` interface with type/status/verification filters, source information, warning states, date verification and dispute notes.
- Diary controls now read matter assignment access from the API so UI actions match the backend's work-access policy.
- Schema tests added for legal-date source requirements, time ordering and verification/dispute notes.

### Explicitly excluded
- Statutory deadline calculation, court portal ingestion, calendar sync, reminders and automatic escalations.
- Source document upload/linking until private durable storage and access-controlled downloads are ready.

### Release gates
- Migration 004 is not executed. Run migrations 001–004 only in a disposable staging Supabase project.
- Run `004_court_diary_verify.sql` and test principal/lawyer/clerk/admin, cross-firm and matter-assignment access.
- Confirm a date change resets verification and records old/new source and date values.
- The latest CI run for diary changes must finish green before the slice is marked build-verified.
### Court Diary follow-up hardening
- Diary API responses now include matter assignments so the UI can show event actions only to principals, administrators on unlinked events, creators/assignees of unlinked events, or members with matter work access.
- Date verification and dispute controls are restricted in the UI to the same roles/access boundary enforced by PostgreSQL functions.
- Disputed dates can be resolved with a fresh verification note; changing date/source also resets disputed/verified status to unverified.
- Diary update activity records previous/new start and end, all-day state, source note/reference, status and verification state.
- The current full CI rerun is required after these final changes; do not treat this note as confirmation of a passing frontend build.

## Post-merge repository status — 2026-12-24

- Security PR #1 is merged into `main` (merge commit `5b26004d9ab406a31f455e51f6fb1eae4d8a31c0`).
- Chambers OS PR #2 is merged into `main` (merge commit `e98af47a38f5d2f256fb9e0992a4256d4fb8163b`).
- The feature branch was reconciled with the security merge before PR #2 was merged. No open pull requests remained at the time of this update.
- GitHub Actions run #160 passed both configured jobs on commit `e36c682170d96a49ad816555cd16bbbb5ce9b7bd`: frontend lint, typecheck and production build; backend typecheck and unit tests. The final merge commit has no separately recorded workflow run/status in the repository at this check, so do not claim post-merge CI has been rerun.
- Migrations 001–004 remain unexecuted. No staging database, tenant-isolation/RLS integration tests, backup/restore drill or production security assessment has been completed.
- The exposed historical OpenAI and Supabase credentials still require account-owner revocation/rotation and provider-usage review. Removing the tracked environment file does not invalidate credentials or purge Git history.
- Do not deploy this branch or enter privileged client information until credentials are rotated, staging migrations and RLS tests pass, private document storage is implemented, and recovery controls are verified.


## Matter counter RLS hardening — 2026-12-24

- PR #3 merged into `main` as `baa4bf98dfdfaff15cef0753dd2197fb0920c836`.
- Enabled RLS on `matter_reference_counters`, explicitly revoked table privileges from `PUBLIC`, `anon` and `authenticated`, and extended migration 002 verification to require RLS on all six matter-management tables.
- CI run #167 passed frontend lint, typecheck and production build, plus backend typecheck and tests: https://github.com/francisnaga/Legal-Ai-Assistant/actions/runs/51585797275.
- This is static/CI validation only. It does not prove PostgreSQL migration execution or tenant isolation. Continue to require a disposable Supabase staging project and authenticated multi-user RLS tests.


## Repository hygiene and database privilege hardening — 2026-12-24

- PR #3 merged: `matter_reference_counters` now has RLS enabled, direct privileges are revoked from PUBLIC/anon/authenticated, and migration verification checks all six matter-management tables.
- PR #5 merged: removed tracked `backend/node_modules` files from the current tree while preserving package manifests and lockfile. The current tree no longer contains `backend/node_modules`.
- PR #4 merged: revoked PUBLIC EXECUTE on trigger-only functions in migrations 002–004, including matter reference assignment, matter/task/work-item/diary updated-at triggers and firm matter-type seeding trigger. Added backend regression tests for counter RLS and trigger function privileges.
- PR #4 CI run #170 passed frontend lint, typecheck, Next.js build, backend typecheck and tests: https://github.com/francisnaga/Legal-Ai-Assistant/actions/runs/51586797256.
- These changes improve the checked-in migration definitions. They do not alter any live Supabase database and do not establish runtime RLS correctness.

## Remaining external blockers

- The connected Supabase account currently lists projects `Quick-invoice` and `whatsapp-ai-desk`; neither is identified as Chambers OS. No database changes have been applied to either project.
- The owner must identify the correct Chambers OS Supabase project/account or explicitly approve a new staging project after reviewing its quoted cost and organization.
- Historical Supabase/OpenAI credentials were exposed in Git history. This repository cleanup does not revoke those credentials or purge historical commits. Rotate/revoke the affected credentials in their provider dashboards, review provider usage, and then plan a coordinated Git-history cleanup.
- No production deployment or privileged legal-data pilot is authorised by this implementation status. Staging migration execution, two-firm authenticated RLS tests, private durable document storage, backup/restore and security review remain release gates.
