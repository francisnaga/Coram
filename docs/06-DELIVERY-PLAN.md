# Delivery Plan and Release Gates

**Approach:** Incremental vertical slices, reviewed at each gate. No big-bang rewrite.

## Phase 0 — Discovery and baseline

Deliverables:
- Complete repository audit.
- Existing build/typecheck/lint results.
- Office workflow map.
- Data classification and handling assumptions.
- Competitor and integration research register.
- Approved MVP acceptance criteria.

Exit gate:
- Core workflows are observed or explicitly marked as assumptions.
- Existing data and API compatibility risks are documented.
- Product boundaries and deferred features are agreed.

## Phase 1 — Tenant and identity foundation

Deliverables:
- Firms.
- Memberships and invitations.
- Active firm selection.
- Capability model.
- Matter-access model.
- Tenant-aware request context.
- RLS policies.
- Legacy data backfill plan.
- Isolation tests with at least two firms.

Exit gate:
- Authenticated users can access only their authorised firms.
- Cross-firm reads and writes fail at API and database layers.
- Existing users and records are not lost.
- No new ordinary route relies on the global service-role client without explicit checks.

## Phase 2 — Client and matter vertical slice

Deliverables:
- Client register and search.
- Matter types.
- Matter register and reference generation.
- Multiple matter parties.
- Matter assignments.
- Matter detail and activity timeline.
- Safe archive semantics.

Exit gate:
- A user can create a client and matter, link multiple parties, assign staff, find it again and inspect its history.
- Unique matter references are generated safely under concurrent requests.
- Cross-firm and unauthorised matter access tests pass.

## Phase 3 — Work Queue and tasks

Deliverables:
- Work items.
- Triage and assignment.
- Tasks and task statuses.
- Overdue and unassigned views.
- Activity events.

Exit gate:
- Incoming work can be captured, assigned, processed and traced.
- The dashboard can show unassigned and overdue work from authoritative records.

## Phase 4 — Diary and event verification

Deliverables:
- Hearings, appointments, follow-ups and deadlines.
- Source document/source notes.
- Verified/unverified state.
- Event change history.
- Reminder design and delivery tracking.

Exit gate:
- Staff can record an event and a lawyer can verify it.
- A date change cannot silently overwrite verified information.
- Local display is correct for the firm's timezone.

## Phase 5 — Document management

Deliverables:
- Private durable object storage.
- Upload/download authorisation.
- Metadata and classification.
- Original preservation and derived versions.
- Size/type validation.
- Storage and restore checks.

Exit gate:
- Uploaded files remain available after the request process and temporary files are cleaned.
- Cross-tenant and restricted-matter downloads are denied.
- An original cannot be overwritten through normal UI/API operations.

## Phase 6 — Operational hardening and pilot

Deliverables:
- Monitoring and structured redacted logs.
- Backups and restore runbook.
- Rate limits.
- Session/MFA review.
- Accessibility and browser QA.
- Staff onboarding.
- Parallel-run plan and rollback process.

Exit gate:
- Critical workflows pass acceptance tests.
- Restore has been demonstrated.
- Pilot users can complete real tasks with synthetic or specifically authorised test data.
- The office has a documented manual fallback.

## Phase 7 — Integrations and AI

Candidate order:
1. Gmail read/classify/link/draft workflow.
2. Google Calendar sync.
3. Inkto document handoff.
4. AI-assisted document understanding and matter Q&A.
5. AI-proposed tasks and diary changes with approval.
6. Official court/LawPavilion integrations only where supported by provider agreements and documented access.

Each integration has its own scope, security review, failure handling and acceptance gate.

## Working cadence

For every vertical slice:

1. Write a short scope and acceptance criteria.
2. Inspect existing patterns and identify affected modules.
3. Update the architecture/data decisions if needed.
4. Implement the backend and database first where data integrity is involved.
5. Implement the UI against the real API contract.
6. Add automated tests.
7. Run lint, typecheck, test and build.
8. Review UI states: loading, empty, error, permission denied, success and offline/unsaved.
9. Document setup and migration steps.
10. Commit coherent changes and prepare a reviewable PR.

Do not advance to the next slice when a critical security or data-integrity gate is failing.

## Scope control

New ideas enter a backlog with:
- user problem;
- evidence source;
- affected role;
- frequency;
- severity;
- expected benefit;
- implementation cost;
- security/privacy implications;
- release priority.

A feature is not added to the MVP solely because it is technically possible.
