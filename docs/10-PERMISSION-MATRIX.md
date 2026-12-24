# Proposed Role and Matter Permission Matrix

**Status:** Proposed conservative baseline. Not implemented as a complete permissions engine. Validate with the principal and staff before migration 002.

## 1. Design principles

1. Firm membership is not automatic access to every legal record.
2. The principal has firm-wide oversight, subject to the firm's professional and confidentiality obligations.
3. Lawyers, clerks and administrators access matters through explicit assignment or a recorded grant.
4. A role is a starting capability set, not a substitute for resource-level authorisation.
5. Access to a matter must also govern its parties, documents, tasks, events, communications and activity history.
6. A staff member's access can be revoked without deleting the matter or its history.
7. Every exceptional grant, revocation, verification and privileged action is auditable.

## 2. Proposed default capabilities

| Capability | Principal | Lawyer | Clerk | Administrator | Accounts |
|---|---|---|---|---|---|
| View firm settings | Yes | No | No | Limited operational settings | No |
| Manage firm members and roles | Yes | No | No | No | No |
| View all matters | Yes | No | No | No | No |
| View assigned/granted matters | Yes | Yes | Yes | Yes, when explicitly granted | No by default |
| Create a matter | Yes | Yes | No | Intake only; lawyer approval required | No |
| Assign lead lawyer / staff | Yes | Proposed: own matters, subject to firm policy | No | No | No |
| Close or archive a matter | Yes | Proposed: request closure | No | No | No |
| View all client records | Yes | No by default | No | Yes, for intake/admin purpose | No by default |
| View client linked to accessible matter | Yes | Yes | Limited fields | Yes where required | No by default |
| Create client record | Yes | Yes | Intake request only | Yes | No |
| Edit client identity/contact data | Yes | Limited to authorised matters | No by default | Yes | No |
| View assigned tasks | Yes | Yes | Yes | Yes for administrative tasks | No |
| Create/assign tasks | Yes | Yes | Assigned tasks only | Administrative tasks | No |
| Complete assigned tasks | Yes | Yes | Yes | Yes | No |
| View firm-wide diary | Yes | No by default | No by default | Administrative appointments | No |
| View diary for accessible matter | Yes | Yes | Yes | When explicitly granted | No |
| Create an unverified diary entry | Yes | Yes | Yes, where assigned | Appointments only | No |
| Verify a legal/court date | Yes | Authorised lawyer only | No | No | No |
| Upload to an accessible matter | Yes | Yes | Yes, if granted | Intake attachments only | No |
| Approve/externalise legal document | Yes / delegated lawyer | Authorised lawyer | No | No | No |
| View matter activity history | Yes | Accessible matters | Accessible matters, subject to data redaction | Intake/admin scope | No |
| Delete legal matter or source document | Not ordinary workflow | No | No | No | No |

Limited means only the fields needed for the function, not the full legal file. Exact field-level redaction is a separate implementation requirement.

## 3. Matter access model

Every matter should have a lead responsible lawyer, zero or more assigned members, optional explicit access grants, an access level for each assignment/grant (read, work or manage), assignment status, grantor and grant time, and revocation actor/reason/time.

Suggested baseline:
- Principal can access all matters in the firm.
- Lead lawyer can manage the matter.
- Assigned lawyer can work on the matter according to the assigned level.
- Clerk can work only on explicitly assigned operational tasks and permitted document/diary actions.
- Administrator sees intake and assigned administrative records, not every legal file.
- Accounts has no matter/document access by default; a future finance module should expose only necessary client/matter references and financial records.

No ordinary user should grant themselves access. A principal or a specifically delegated authorised user must grant or revoke access. Every change is logged.

## 4. Client visibility

Client identity and contact information can itself be confidential. Do not make the entire client directory visible to every firm member by default.

Proposed default:
- Principal: all firm clients.
- Administrator: client directory fields required for intake, appointment and office administration.
- Lawyer: clients linked to matters they can access, plus clients they created where permitted.
- Clerk: minimum client fields needed for assigned matters.
- Accounts: only fields required for billing when a finance module exists.

Client notes and legal instructions should not be stored in a broadly visible client profile. Keep matter-specific instructions inside the matter security boundary.

## 5. Diary and date verification

Separate the ability to record a date from the authority to verify it.
- A clerk may enter an apparent hearing date from a court notice only where assigned.
- The event must retain the source document or a source note.
- The date remains unverified until an authorised lawyer confirms it.
- A lawyer/principal verification records the verifier, time and source reviewed.
- A later date change must retain the old value and audit history.
- AI may propose an extracted date but cannot set verification state.

## 6. Documents and derived content

Document access inherits the parent matter access level, with any stricter document-specific restriction applied.

Classify documents separately:
- source_original
- derived_ocr_or_transcription
- working_draft
- reviewed_draft
- approved_or_executed
- court_filing_or_receipt

The original source must be immutable through normal user operations. Extracted text and drafts are separate artifacts. A user may be allowed to upload a file without being allowed to approve, sign, send or delete it.

## 7. Technical enforcement contract

A role-only frontend condition is never an access-control mechanism.

Every firm-scoped API request must authenticate the user, resolve an active membership in the requested firm, check the capability for the requested action, check target-matter access, check linked entities belong to the same firm, enforce the same or stronger rule in PostgreSQL RLS, and record consequential changes in the audit trail.

Add integration tests with two firms, multiple roles, multiple matters, one restricted matter and one revoked assignment. Test list, detail, mutation, export, search and document download—not only direct reads.

## 8. Open decisions for office validation

The principal and staff must confirm:
- Whether lawyers can see the entire client directory or only clients connected to their matters.
- Whether administrators can see matter titles/parties or only intake records.
- Which clerk actions are permitted on court diary entries.
- Who can assign work to another member.
- Who can verify hearing dates and statutory deadlines.
- Whether certain matter types require principal-only access.
- Whether staff can access a matter after reassignment or departure.
- Whether accounts staff should see any matter data before a finance module exists.

Do not implement broad firm-level read policies until these decisions are confirmed.