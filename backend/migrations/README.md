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

## 002 — Matter management

`002_matter_management.sql` requires migration 001 and adds:
- Firm-owned practice-area matter types (eight defaults, seeded for existing and future firms).
- Atomic, year-based matter references in the format `MAT-YYYY-00001`.
- Matters, matter assignments, parties and append-only activity history.
- Composite foreign keys that prevent cross-firm matter/client/type/membership links.
- Principal-wide visibility plus explicit assignment-based access for other roles.
- Client visibility based on principal/administrator role, record creator or access through a linked matter.
- RPCs for matter creation, party creation and controlled matter updates; no normal hard-delete workflow.

### Staging checks

1. Apply 001, then 002, in the disposable project only.
2. Run `002_matter_management_verify.sql`.
3. Test with at least two firms, a principal in each, lawyers, a clerk and one unassigned member.
4. Verify list/detail/update access for assigned and unassigned members, including attempts with guessed UUIDs.
5. Create matters concurrently and confirm unique references within each firm.
6. Attempt cross-firm client/type/assignment references and confirm the database rejects them.
7. Confirm the principal can see all firm matters while an ordinary member sees only assigned matters.

These checks are not yet executed. Do not apply this migration to the live project until staging results are recorded and reviewed.
## 003 — Work Queue and Tasks

`003_work_queue_tasks.sql` requires migrations 001 and 002. It adds:
- `work_items`: incoming work captured for triage, with source, owner, priority, status and optional matter link.
- `tasks`: concrete actions with an owner, status, optional due date, optional matter link and optional source work item.
- Separate append-only activity records for queue items and tasks.
- Matter-inherited access: a work item or task linked to a matter is visible only to members who have access to that matter; unlinked items are limited to principals, administrators and their creator/assignee.
- Controlled RPCs for work item capture/triage, task creation/conversion and task updates.
- Same-firm foreign keys, active membership/assignment checks, and a unique constraint preventing a work item from being converted into multiple tasks.

### Staging checks

1. Apply 001, 002, then 003 in a disposable Supabase project.
2. Run `003_work_queue_tasks_verify.sql`.
3. Test an unlinked queue item with principal, administrator, creator, assignee and unrelated firm member.
4. Test matter-linked queue/task visibility for assigned, unassigned and revoked matter members.
5. Confirm only principals/administrators can reassign an unlinked item/task to another member.
6. Convert a queue item to a task once and confirm duplicate conversion is rejected.
7. Confirm completion timestamps are set and cleared on reopen.

These checks are not executed yet. Do not apply this migration to production until staging tests and review are complete.
## 003 — Work Queue and Tasks

`003_work_queue_tasks.sql` requires migrations 001 and 002. It adds:
- `work_items`: incoming work captured for triage, with source, owner, priority, status and optional matter link.
- `tasks`: concrete actions with an owner, status, optional due date, optional matter link and optional source work item.
- Separate append-only activity records for queue items and tasks.
- Matter-inherited access: linked items/tasks require access to their matter. Unlinked items are visible only to principals, administrators and their creator/assignee.
- Controlled RPCs for work item capture/triage, task creation/conversion and task updates.
- Same-firm foreign keys, active membership/assignment checks, and a unique constraint preventing a work item from being converted into more than one task.

### Staging checks

1. Apply 001, 002, then 003 in a disposable Supabase project.
2. Run `003_work_queue_tasks_verify.sql`.
3. Test an unlinked queue item with principal, administrator, creator, assignee and unrelated firm member.
4. Test matter-linked queue/task visibility for assigned, unassigned and revoked matter members.
5. Confirm only principals/administrators can reassign an unlinked item/task to another member.
6. Convert a queue item to a task once and confirm duplicate conversion is rejected.
7. Confirm task completion timestamps are set and cleared on reopen.

These checks are not executed yet. Do not apply this migration to production until staging tests and review are complete.
## 004 — Court Diary

`004_court_diary.sql` requires migrations 001–003. It adds:
- Firm/matter-linked diary events for hearings, filing deadlines, appointments, meetings, follow-ups and other events.
- Source type, source reference and source note fields.
- Event status separate from legal-date verification status.
- Hearing and filing-deadline events must be matter-linked, have a source note and start unverified.
- Principal/lawyer-only verification and dispute RPCs, with verifier identity, timestamp and note.
- Verified/disputed date or source changes reset verification to unverified and write before/after activity metadata.
- Matter-inherited access for linked events and creator/assignee/administrator access for unlinked events.
- Append-only event activity records and no normal hard-delete permissions.

### Staging checks

1. Apply 001–004 in a disposable Supabase project.
2. Run `004_court_diary_verify.sql`.
3. Test principal, lawyer, clerk and administrator access across two firms.
4. Confirm a clerk can record but cannot verify a hearing date.
5. Confirm a lawyer without matter work access cannot verify a linked hearing.
6. Verify a hearing, change its date, and confirm it returns to unverified with both values in activity.
7. Dispute a date and confirm it is not rendered as verified.
8. Confirm cancelled events remain visible in history and cannot be newly verified.

Reminder delivery, statutory deadline calculation and court portal integration are intentionally not part of migration 004. These checks are not executed yet; do not apply this migration to production before staging review.