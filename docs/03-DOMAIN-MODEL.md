# Domain Model — Matter-Centred

**Status:** Proposed conceptual model. This is not yet an executable database migration.

## 1. Core relationships

- A user may belong to multiple firms.
- A firm has many memberships.
- A firm has many clients and matters.
- A client may be associated with many matters.
- A matter may have many parties, assignments, tasks, events, documents and activity entries.
- A matter may be restricted to explicitly authorised members.
- A document may have multiple derived artifacts or versions while preserving the immutable original.
- A work item may exist before a matter is created, then be linked to a matter when triaged.

## 2. Core entities

### firms

Fields: `id`, `name`, `slug`, `timezone`, `status`, `created_by`, timestamps.

A firm is the tenant boundary. Its slug is not an access-control mechanism.

### firm_memberships

Fields: `id`, `firm_id`, `user_id`, `status`, `primary_role`, `joined_at`, timestamps.

Unique constraint: one active membership record per firm/user pair, with explicit handling for invitations and reactivation.

Initial role codes: `principal`, `lawyer`, `clerk`, `administrator`, `accounts`.

Keep permissions separate from display labels. A capability map or permission-grant table should allow a user to carry additional responsibilities without creating an explosion of role names.

### clients

Fields: `id`, `firm_id`, `client_number`, `client_kind` (individual/organisation), `display_name`, contact fields, address fields, notes, status, created/updated audit fields.

Do not assume a client is always an individual. A represented organisation must be supported.

### matter_types

Fields: `id`, `firm_id`, `name`, `slug`, `description`, `configuration`, `is_active`.

The firm can configure matter types and custom fields. Provide sensible defaults without forcing every firm into the same workflow.

### matters

Fields: `id`, `firm_id`, `reference`, `title`, `matter_type_id`, `status`, `priority`, `description`, `opened_at`, `closed_at`, `lead_member_id`, `created_by`, timestamps.

Reference numbers must be unique within a firm and generated atomically. Do not generate them in browser code.

Suggested statuses: `open`, `on_hold`, `completed`, `archived`. Avoid treating every practice-area milestone as a global matter status.

### matter_parties

Fields: `id`, `firm_id`, `matter_id`, optional `client_id`, `party_name`, `party_type`, `relationship_role`, `is_primary`, timestamps.

Allows multiple clients, counterparties, claimants, defendants, beneficiaries, petitioners and other participants. Where a party is an existing client, link the client record rather than duplicating identity data.

### matter_assignments

Fields: `id`, `firm_id`, `matter_id`, `membership_id`, `assignment_role`, `assigned_by`, `assigned_at`.

A matter can have several staff members. The lead responsible member should be explicit.

### matter_access

Fields: `firm_id`, `matter_id`, `membership_id`, `access_level`, `granted_by`, `granted_at`.

Used for restricted matters and exceptions to default firm-level visibility. Principal access and emergency access rules must be explicit and audited.

### tasks

Fields: `id`, `firm_id`, optional `matter_id`, `title`, `description`, `status`, `priority`, `assigned_to`, `created_by`, `due_at`, `completed_at`, `completed_by`, timestamps.

Suggested statuses: `open`, `in_progress`, `blocked`, `completed`, `cancelled`.

A task without a due date is allowed, but it must remain visible in an unscheduled work view.

### events

Fields: `id`, `firm_id`, optional `matter_id`, `event_type`, `title`, `starts_at`, `ends_at`, `all_day`, `timezone`, `location`, `source_type`, `source_document_id`, `verification_status`, `verified_by`, `verified_at`, `created_by`, timestamps.

Event types include hearing, appointment, meeting, filing_deadline, follow_up and other. Verification status must distinguish unverified, verified and disputed/cancelled states.

### documents and document_versions

Document metadata: `id`, `firm_id`, optional `matter_id`, `original_name`, `object_key`, `mime_type`, `size_bytes`, `classification`, `review_status`, `uploaded_by`, timestamps.

Version/artifact metadata: `id`, `document_id`, `version_number`, `artifact_type`, `object_key`, `derived_from_version_id`, `created_by`, timestamps.

Never replace an original source file with OCR text or an edited draft.

### work_items

Fields: `id`, `firm_id`, optional `matter_id`, `source_type`, `source_reference`, `title`, `description`, `status`, `priority`, `assigned_to`, `received_at`, `triaged_at`, `triaged_by`, `created_by`, timestamps.

Examples: new client request, incoming email, court notice, client instruction, incoming document, unassigned item or approval request.

### activity_logs

Fields: `id`, `firm_id`, optional `matter_id`, `actor_user_id`, `action`, `entity_type`, `entity_id`, `summary`, safe metadata JSON, `created_at`.

Append-only for ordinary users. Never put full confidential document text, passwords, tokens or unnecessary personal data into metadata.

### physical_files and file_movements (later slice)

Physical file register: firm, matter, reference/barcode, current location and status.

Movement history: file, from/to location, borrowed by, issued by, returned at and condition notes.

### notifications and approvals (later slice)

Notifications track recipient, type, delivery channel, status and timestamps. Approvals track the object/action requiring approval, requested by, reviewed by, decision and timestamps.

## 3. Legacy compatibility

The current repository has `clients`, `cases`, `documents`, `document_chunks` and `case_messages` with user-level ownership.

Migration must be additive and staged:

1. Create firms and memberships.
2. Create one legacy workspace per existing user, unless verified business rules support a different mapping.
3. Add firm ownership columns to legacy records.
4. Backfill ownership deterministically and report rows that cannot be mapped.
5. Create matters from legacy cases while preserving source IDs or recording explicit legacy references.
6. Map legacy `client_id` relationships into matter parties.
7. Map legacy document case references to matter references.
8. Validate row counts and relationships.
9. Switch API reads/writes behind tested compatibility code.
10. Retire old case tables only in a separately reviewed migration after backups and verified usage.

Do not rename or drop existing tables in the first migration.

## 4. Cross-entity invariants

- A matter, client, task, event, document and membership referenced in one operation must belong to the same firm.
- A matter's lead member and assignments must be memberships of that matter's firm.
- A matter party's linked client must belong to that same firm.
- A task assignee must be a member of the same firm and have the required capability.
- A restricted matter requires a valid matter-access decision for every read and write.
- An event date update must record the source, actor and verification change.
- A document download must check the document's firm and matter permissions before generating a signed URL.
- A completed or archived matter remains readable under the applicable retention/access policy; it is not physically deleted by default.
