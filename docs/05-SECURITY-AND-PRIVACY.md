# Security and Privacy Baseline

**Status:** Engineering requirements, not a legal-compliance certificate.  
**Data sensitivity:** Potentially highly confidential legal and personal information.

## 1. Security objectives

- Prevent cross-firm data access.
- Prevent access to matters outside a user's authorisation.
- Protect documents at rest and in transit.
- Avoid leaking confidential content into logs, analytics or AI providers.
- Preserve integrity and traceability of important records.
- Recover from accidental deletion, service failure and compromised credentials.
- Make data processing and retention decisions explicit.

## 2. Threat model

| Threat | Example | Required control |
|---|---|---|
| Cross-tenant access | A user changes a firm or matter ID in a request | Server-side membership checks, RLS, composite firm constraints and isolation tests |
| Excessive staff access | A clerk opens a restricted matter | Matter-level authorisation and least privilege |
| Privileged key exposure | Service-role key is exposed to frontend or logs | Server-only secret storage, key rotation and secret scanning |
| Document exposure | Guessable public file URL | Private bucket, access check, short-lived signed URL |
| Malicious upload | Executable disguised as a PDF | Size/type validation, file signature checks, malware scanning strategy and safe processing |
| Prompt/data leakage | Matter document sent to an AI provider without permission | Explicit AI action, data minimisation, provider review, no training/retention assumptions |
| Log leakage | Full client instructions written to logs | Redacted structured logs |
| Account compromise | Shared office computer left signed in | Session controls, MFA, logout, device procedure and access revocation |
| Data loss | Temporary upload disappears or database is deleted | Durable object storage, database backups, file backups and restore tests |
| Silent deadline corruption | Extracted date overwrites verified hearing date | Human verification, source capture, audit history and change alerts |

## 3. Authentication and authorisation

- Validate every API token.
- Resolve active firm membership for every tenant-scoped request.
- Enforce capabilities server-side.
- Enforce matter-level restrictions for restricted records.
- Re-check authorisation for downloads, exports and background jobs.
- Do not trust user IDs, firm IDs, role labels or ownership claims from request bodies.
- Review invitation, user removal and membership revocation flows.
- Add MFA before handling production client records where the identity provider supports it.

## 4. Database controls

- Enable RLS on all firm-owned tables.
- Use policies that verify the caller's membership in the same firm.
- Add composite foreign keys or equivalent constraints where practical to prevent cross-firm relationships.
- Make audit records append-only for normal users.
- Ensure storage policies enforce firm and matter access.
- Test both allowed and denied operations under real authenticated user JWTs.
- Do not treat a successful service-role query as evidence that RLS is correct.

## 5. File controls

- Private buckets only.
- Use generated object keys; do not derive storage paths solely from user filenames.
- Validate file size and file type using both metadata and content/signature checks.
- Store checksums and metadata.
- Preserve originals immutably.
- Use signed URLs with short expiries after a fresh authorisation check.
- Define retention and deletion procedures with the firm before implementation.
- Do not cache sensitive files on shared office devices by default.

## 6. AI and external processors

Before sending any document, email or client instruction to an AI provider:

1. Identify the data category.
2. Confirm the firm has authorised the workflow.
3. Review provider terms, retention, training, location and subprocessor conditions.
4. Minimise the submitted content.
5. Keep a record of the action and provider/model version.
6. Mark outputs as drafts or suggestions.
7. Require human review before external communication or record-changing action.

AI availability must never be a dependency for core matter, task or diary operations.

## 7. Auditability

Record at least:

- actor;
- firm;
- action;
- affected entity;
- timestamp;
- previous/new values for consequential changes where safe;
- source and verification state for dates;
- approval decision where relevant.

Do not log entire legal documents, credentials, access tokens or client instructions.

## 8. Operational safeguards

- Separate development, preview and production environments.
- Use synthetic test data.
- Restrict production database and storage access.
- Rotate credentials when exposure is suspected.
- Use independent backups for database and file storage.
- Test restoration, not only backup creation.
- Monitor service health, error rate, storage and job failures.
- Define an incident response and access-revocation procedure.

## 9. Legal and professional review

Before pilot data is loaded, obtain a qualified review of the product's obligations under applicable Nigerian data-protection law, professional confidentiality and privilege rules, records retention, processor contracts, cross-border processing and breach response.

This document does not establish legal compliance. Specific statutory provisions and current regulatory guidance must be verified from authoritative sources and reviewed by qualified counsel.
