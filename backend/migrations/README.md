# Database migrations

## Target database

Coram uses a dedicated PostgreSQL schema named `chambers` inside the selected `whatsapp-ai-desk` Supabase project. The project already contains other applications in `public` and `orvane`; these migrations do not alter those schemas.

Supabase Auth remains project-wide. A user account created in this Supabase project is a project Auth identity and may be used by other apps on the same project. Chambers business records, memberships, matters, tasks and diary data are stored separately in `chambers`.

## Required Supabase configuration

Before using the API:

1. In Supabase Dashboard, open **Integrations → Data API**.
2. Add `chambers` to **Exposed schemas**. Preserve existing schemas such as `public` and `orvane`; do not replace them.
3. Apply the SQL migrations in numerical order.
4. Verify the schema/table/function grants and RLS policies. Do not grant anonymous access to Chambers business tables.
5. Set Vercel Preview variables first. Production variables remain unset until staging and preview tests pass.

Both the backend request-scoped client and frontend browser client explicitly select `chambers`. The API uses the user's JWT so RLS remains active.

## 001 — Firm foundation

`001_firm_foundation.sql` creates:
- The isolated `chambers` schema.
- Firm and membership tables.
- A Chambers-owned clients table.
- RLS and scoped workspace-creation functions.

It deliberately does not copy, rename or alter existing `public` tables, and does not automatically create workspaces for every existing Auth user.

## 002 — Matter management

`002_matter_management.sql` adds:
- Firm-owned practice-area matter types (eight defaults, seeded for existing and future firms).
- Atomic, year-based matter references in the format `MAT-YYYY-00001`.
- Matters, assignments, parties and append-only activity history.
- Composite foreign keys that prevent cross-firm matter/client/type/membership links.
- Principal-wide visibility plus explicit assignment-based access for other roles.
- Client visibility based on principal/administrator role, record creator or access through a linked matter.
- RPCs for matter creation, party creation and controlled matter updates.

## 003 — Work Queue and Tasks

`003_work_queue_tasks.sql` adds:
- Incoming work capture and triage.
- Tasks with owner, status, due date, matter and source-work-item links.
- Append-only activity records.
- Matter-inherited access and firm-scoped reassignment controls.
- Atomic queue-to-task conversion.

## 004 — Court Diary

`004_court_diary.sql` adds:
- Firm/matter-linked diary events for hearings, filing deadlines, appointments, meetings and follow-ups.
- Source metadata and separate event/legal-date verification states.
- Principal/lawyer verification and dispute workflows.
- Audit history and automatic verification reset after date/source changes.

## 005 — Security and hardening

`005_security_and_hardening.sql` must be applied after 001–004. It:
- Fixes client creation, which failed for every role under 004 and earlier.
- Resets lawyer verification when a diary event's title or location changes.
- Keeps the original task completer, and tightens moving and creating work items and tasks.
- Removes direct updates to matters, so every change is recorded in activity history.
- Makes suspended or archived firms read- and write-blocked, and limits each user to three firms.
- Adds client archiving, staff invitations, staff management and matter access functions.
- Revokes function execution from anonymous users.

Invitations can only be accepted by an account whose email is confirmed, so keep email confirmation switched on in Supabase Auth.

## 008 — Calendar feed ownership

`008_calendar_feed_ownership.sql` limits each calendar feed to the member who created it, removes feeds that break that rule, and stops feeds for inactive firms. It also gives `anon` usage on the `chambers` schema so calendar apps can reach the feed function. Apply it wherever 007 has been applied.

## 009 — Clerk diary and client registration

`009_clerk_diary_and_clients.sql` lets clerks and administrators read the whole firm diary (matter files stay restricted), lets clerks register clients, and lets clerks add entries with no matter to a colleague's diary. It widens what staff can see, so apply it only if the firm wants that.

## Tests

`tests/run.sh` applies every migration to an empty PostgreSQL database (with a minimal Supabase stand-in), then runs the isolation, workflow and invariant tests. Never run it against a real project.

## Validation status

001–008 have been applied to the shared project; 009 has not. GitHub CI applies them to an ephemeral PostgreSQL test service and runs `tests/run.sh`. That test is useful but does not replace a Supabase staging-branch validation of PostgREST schema exposure, Auth integration and Storage behavior.

Do not use real client data until:
- PostgreSQL migration tests pass.
- Supabase Data API exposes `chambers` without disturbing existing schemas.
- RLS has been tested with multiple firms and membership roles.
- Private Storage, backup and restore are implemented and verified.
- Preview authentication and API smoke tests pass.

## Verification SQL

The `*_verify.sql` files contain read-only checks for the corresponding migration. Zero-row integrity checks should return no rows; RLS inventory queries should list all expected tables with RLS enabled.
