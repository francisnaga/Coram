# Initial System Architecture

**Status:** Proposed baseline; subject to complete repository audit and threat modelling.

## 1. System shape

For the first release, retain the existing repository's two application surfaces:

- **Web client:** Next.js App Router, React, TypeScript and Tailwind.
- **Domain API:** existing Express TypeScript service.
- **Identity and data:** Supabase Auth and PostgreSQL.
- **File storage:** private object storage; Supabase Storage is the first candidate, subject to bucket-policy and retention review.
- **AI:** optional provider adapter, not required by core workflows.

This is an incremental architecture decision, not an endorsement of keeping two services forever. Do not migrate the API into Next.js while the repository is only partially audited. First document current routes, deployments, contracts and integration behaviour. A later ADR may consolidate the API if doing so materially reduces operational complexity.

Do not introduce microservices, Kubernetes, a separate vector database, event streaming infrastructure or a large orchestration framework for the MVP.

## 2. Logical modules

The domain API should be organised into explicit modules:

1. Identity and firm membership.
2. Firm configuration.
3. Clients and parties.
4. Matters and assignments.
5. Tasks and work queue.
6. Diary and events.
7. Documents and versions.
8. Activity/audit history.
9. Notifications.
10. Integrations (later).
11. AI assistance (later).

Modules must not duplicate business rules. HTTP controllers should validate input, resolve identity/firm context, call domain services and return typed responses. Domain services own business rules. Repositories own database access.

## 3. Request lifecycle

For any firm-owned request:

1. Validate the access token.
2. Resolve the authenticated user.
3. Resolve the requested firm from an allowed membership.
4. Check membership status.
5. Check the required capability.
6. For matter-specific data, check matter access.
7. Validate the operation and referenced records belong to the same firm.
8. Execute through a controlled data-access layer.
9. Record the relevant audit event.
10. Return only fields the caller is authorised to see.

A `firm_id` supplied by the client is a selector, not proof of permission.

## 4. Database access and RLS

The existing backend uses a service-role Supabase client. This is a migration risk because RLS does not protect ordinary service-role queries.

Preferred direction:

- Use the user's verified JWT on a request-scoped Supabase client for ordinary reads and writes so PostgreSQL RLS applies.
- Centralise firm and matter authorisation in middleware/domain services.
- Keep privileged service-role operations isolated, narrowly scoped and independently authorised.
- Do not allow frontend code to select a different tenant by modifying request payloads.
- Add database policies for firm membership and firm-owned records.
- Test cross-tenant and cross-matter access with at least two firms and multiple roles.

Avoid relying on frontend filters as a security control.

## 5. Domain and event behaviour

Use relational records for authoritative state. An event/activity log supplements the current state; it does not replace it.

- Tasks are operational work with an owner and a status.
- Events are scheduled occurrences or deadlines with dates, source and verification state.
- Work Queue items are incoming work that has not yet been fully triaged or converted into a task/matter action.
- Audit events are append-only records of meaningful changes.
- Notifications are delivery attempts and user-facing reminders, not the source of truth for deadlines.

Use transactions for operations that must succeed together, such as creating a matter plus its initial party/assignment and activity record. Avoid a sequence of independent client requests that can leave half-created data.

## 6. Time and date handling

- Store instants as PostgreSQL `timestamptz`.
- Store a firm timezone (initial default `Africa/Lagos`).
- Preserve source text and source document reference for court dates/deadlines.
- Store verification status, verifier and verification timestamp.
- Do not derive authoritative deadlines from an AI estimate.
- Distinguish all-day events from timed events.
- Show local display time with timezone context where ambiguity is possible.

## 7. Documents

- Store document metadata in PostgreSQL and file bytes in private object storage.
- Store object keys, not temporary local disk paths or public URLs.
- Keep original upload immutable.
- Store extracted text and working drafts as separate derived artifacts.
- Version changes explicitly.
- Use short-lived signed download URLs after access checks.
- Scan/validate uploads and impose file size and type limits.
- Keep document access in the same firm/matter permission boundary as its parent record.

## 8. Search

Start with PostgreSQL indexes and full-text search for clients, matter references, titles, tasks and document metadata.

Keep the current vector/RAG implementation separate. Reintroduce semantic document retrieval only after the tenant boundary, data classification, retention, provider terms, and source-citation strategy are validated.

## 9. Background processing

Do not make task creation, diary display or core CRUD depend on an external AI provider or an always-running job worker.

When scheduled jobs are introduced, they must have:

- Durable job state.
- Retry policy and bounded retry count.
- Idempotency keys.
- Failure/dead-letter visibility.
- Delivery status for notifications.
- A manual fallback for critical office workflows.

Choose a managed job provider only after the first workflow requires it and its current free/paid limits are checked.

## 10. Offline and degraded connectivity

The MVP should first prevent data loss rather than claim full offline support:

- Preserve unsent form drafts locally where safe.
- Display saved/unsaved/synchronising/synchronised/failed states.
- Retry safe idempotent requests.
- Use operation IDs to prevent duplicate writes.
- Do not cache confidential documents indiscriminately on shared devices.
- Make it clear when a local change has not reached the server.

Full offline mutation sync is a separate architecture project requiring conflict-resolution rules.

## 11. Operational environments

- Local: synthetic seed data and local environment variables.
- Preview: isolated Supabase project and synthetic data.
- Pilot/production: separate project, strict secrets, backups, monitoring, access controls and tested recovery.

Never reuse a production database as a preview environment.

## 12. Architecture decision records

Create an ADR before changing any of these:

- API consolidation or replacement.
- ORM adoption.
- Storage provider.
- Background job provider.
- AI provider or embedding model.
- Offline sync architecture.
- Billing and tenant-plan model.

Each ADR must record context, options, decision, consequences, risks and revisit triggers.
