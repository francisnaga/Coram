# Initial Repository Audit

**Repository:** `francisnaga/Legal-Ai-Assistant`  
**Branch:** `feat/chambers-os-foundation`  
**Audit type:** Initial source inspection through connected GitHub access  
**Status:** Partial audit; complete tree-wide review and local test run remain open

This document records only findings verified in files inspected so far. It is not a claim that every route, migration or feature has been reviewed.

## 1. Existing structure observed

- `frontend/`: Next.js 16.1.6, React 19.2.3, TypeScript, Tailwind CSS 4, Supabase SSR client, TanStack Query, Axios, Radix UI and Lucide.
- `backend/`: Express 5.2.1, TypeScript, Supabase JS client, OpenAI SDK, PDF/DOCX parsing dependencies, Multer and Zod.
- Supabase/PostgreSQL schemas are stored in `backend/schema.sql` and `backend/schema.v2.sql`.
- Existing API routes cover upload, chat, clients and cases.
- The frontend has sign-in/sign-up UI and a marketing-style home page.
- Existing document Q&A uses embeddings and a case-scoped vector search function.

## 2. Reusable assets

- Next.js/React application and existing UI component primitives.
- Supabase authentication integration.
- Express API and token-validation middleware.
- Client and case CRUD patterns (after authorisation refactor).
- PDF/DOCX extraction and document chunking.
- Existing RAG pipeline, after privacy, tenancy and reliability review.
- Existing TypeScript, Tailwind and component tooling.

## 3. Verified high-priority risks

### R-01 — Service-role database client is used for ordinary API operations

File: `backend/src/config/supabase.ts`

The backend initialises a global Supabase client with `SUPABASE_SERVICE_ROLE_KEY`. The service role bypasses normal RLS enforcement. Current controllers perform some manual `user_id` filters, but there is no firm-membership or matter-level authorisation layer.

**Risk:** a missing or incorrect filter in any backend route can expose or mutate records outside the intended access boundary.

**Required action:** introduce a central authorisation context and policy checks. Prefer a per-request user-scoped Supabase client carrying the verified JWT for ordinary queries. If privileged service-role operations remain necessary, isolate them behind narrow server-only functions with explicit firm and resource checks. Never expose the service key to the browser.

### R-02 — The data model is user-owned, not firm-owned

Files: `backend/schema.sql`, `backend/schema.v2.sql`, client/case controllers.

Existing records use `user_id` as the ownership boundary. Cases have a single `client_id`; there are no firms, memberships, matter assignments, multiple matter parties or matter-level restrictions in the inspected schema.

**Risk:** the current model cannot safely support a firm with several staff members or a multi-tenant SaaS.

**Required action:** introduce firm and membership entities, then migrate legacy records without deleting or silently reassigning data.

### R-03 — Uploaded file persistence appears broken or incomplete

File: `backend/src/controllers/uploadController.ts`

The inspected controller stores `file.path` as `documents.file_url`, then calls `fs.unlinkSync(file.path)` after processing. No durable object-storage upload is visible in that controller.

**Risk:** the database can retain a path to a temporary file that has already been deleted. This must be traced through the Multer configuration and deployment before relying on existing document storage.

**Required action:** use private durable object storage, store an object key rather than a local temporary path, and validate download permissions.

### R-04 — Sensitive content is written to application logs

Files: `backend/src/controllers/chatController.ts`, `backend/src/services/openaiService.ts`.

The chat controller logs the user message in a request log. The OpenAI service logs the first 50 characters of text sent for embedding.

**Risk:** confidential or privileged content may be copied into hosting logs and third-party observability systems.

**Required action:** remove content-bearing logs; log opaque request/document IDs, operation status, timings and safe error codes instead.

### R-05 — Authentication is not authorisation

File: `backend/src/middleware/auth.ts`

The middleware validates the Supabase access token and attaches a user ID. It does not load a firm membership, resolve the active firm, check a role/capability or enforce matter-level access.

**Risk:** any authenticated user who can guess or obtain a resource ID may rely on downstream filters that are inconsistent across routes.

**Required action:** add a mandatory firm context and resource-policy layer for every firm-owned route.

### R-06 — The RAG path calls paid AI services

Files: `backend/src/controllers/uploadController.ts`, `backend/src/services/openaiService.ts`.

The upload path generates an embedding for each chunk through the OpenAI service. The chat path also requires embedding and chat-completion API calls.

**Risk:** the existing AI flow cannot be assumed to run at zero cost; failures can also block document processing.

**Required action:** decouple ordinary matter operations from AI. Put AI behind a provider interface, quotas, explicit user actions and failure handling. No AI key should be required for the core MVP.

## 4. Additional issues to investigate

- Complete inventory of routes, pages, components and SQL files.
- Existing Multer disk-storage path, file-size limit, file-type verification and cleanup on failure.
- Whether storage buckets exist and how their policies are configured.
- Whether there are untracked schema changes or migrations outside the inspected SQL files.
- Signup policy, email confirmation, firm provisioning and account invitation flow.
- CORS origin configuration and production deployment topology.
- Validation coverage for every request body, path parameter and query parameter.
- Error-handling and rate-limiting behaviour.
- Deletion semantics and cascade paths for clients, cases, documents and chunks.
- Whether activity logging exists anywhere outside the inspected paths.
- Current page routes: conventional `/dashboard`, `/cases` and `/clients` file paths were not found at the expected locations; the actual App Router tree must be enumerated.
- Current tests, lint, typecheck and build status. Package scripts inspected do not show an automated test script in the frontend or backend package manifests.

## 5. Immediate engineering controls

1. Do not use production client records during development.
2. Do not run existing destructive SQL against a live database.
3. Do not extend the service-role pattern into new routes.
4. Do not claim the current upload pipeline is durable until storage is verified.
5. Keep the current RAG implementation isolated while core operations are redesigned.
6. Add tests for firm isolation before enabling a second firm.
7. Create forward-only, reviewable migrations and a tested data-backfill plan.

## 6. Audit completion gate

Before the first production migration, complete a tree-wide review of all SQL, routes, controllers, middleware, frontend pages, environment-variable references and storage configuration. Record the current branch commit and run the existing build/type checks in a local checkout.

## 7. Newly confirmed findings from expanded inspection

### R-07 — Actual credentials are committed in a public repository

Files: root .gitignore, backend/.env.

The repository is public. The root .gitignore only ignored node_modules and config.bat, and a tracked backend environment file contains an apparent Supabase elevated API credential and OpenAI API key.

**Risk:** unauthorised access, data exposure, API abuse and unexpected charges.

**Action taken:** draft security PR #1 removes the tracked file from the current branch and expands root ignore rules. This does not erase Git history or revoke the credentials.

**Required before real deployment:** revoke/rotate the exposed OpenAI key; migrate the Supabase server credential to a new secret key and disable the exposed legacy key after the replacement is deployed; inspect provider usage; consider history cleanup after invalidation. Do not paste replacement keys into chat or Git.

### R-08 — Upload type validation trusts client-supplied MIME metadata

File: backend/src/middleware/upload.ts.

Multer checks the browser-supplied file.mimetype against an allowlist and imposes a 10 MB limit. This is useful filtering but does not prove the file content matches the declared type.

**Action:** add content/signature verification and safe parsing controls before production file handling.

### R-09 — CORS is not restricted to known application origins

File: backend/src/index.ts.

The Express service calls app.use(cors()) without an explicit origin policy.

**Action:** define environment-specific allowed origins and test preflight/credential behaviour. CORS is not an authorisation boundary; API authentication and resource permissions remain mandatory.

### R-10 — Current delete paths can cascade through legal records

Files: backend/schema.sql, backend/schema.v2.sql, client/case controllers and frontend client/case screens.

The inspected foreign keys use cascading deletion from clients to cases and from cases/documents to downstream chunks/messages. The current API exposes hard-delete endpoints and the UI presents delete actions.

**Risk:** a mistaken client or case deletion may remove a connected set of records, including uploaded document metadata and extracted content.

**Action:** the new product should use archive/deactivate workflows for ordinary staff. Any exceptional purge must be a separately authorised, audited, retention-aware operation with safeguards and backups. Existing delete endpoints must not be reused without review.

### R-11 — Chat request validation does not express the controller contract

Files: backend/src/schemas/chatSchema.ts, backend/src/controllers/chatController.ts.

The schema defines message and optional sessionId, while the controller requires caseId. The route applies the schema before the controller.

**Risk:** the validator does not enforce the required case association or match the actual request contract.

**Action:** replace this with a single typed request schema and contract tests before extending chat functionality.

### R-12 — Upload failure handling needs an integrity review

File: backend/src/controllers/uploadController.ts.

The current handler inserts a document record, then generates embeddings and inserts chunks. Failure partway through can leave partial database state; cleanup occurs only on the success path.

**Action:** implement durable upload state transitions, compensation/cleanup, retries and idempotency as part of the document-storage redesign.

## 8. Security remediation status

- Security PR #1: open, draft; removes the committed backend environment file from the current tree and expands root ignore rules.
- Credential rotation: not performed by this repository change; account owner action is required.
- Git history rewrite: not performed.
- Application runtime changes: not performed.
### R-13 — Both npm init helpers contain an unexplained obfuscated payload

Files: frontend/init and backend/init; frontend/package.json and backend/package.json.

The two init files were identical (35,122 bytes). Each begins with a small readable helper that creates a .tmp directory, followed by a large obfuscated block with encoded string data and non-descriptive function names. The only repository references to these helpers were the node init pre-commands in frontend/backend npm scripts; .tmp had no other repository references.

No attempt was made to execute or dynamically evaluate the obfuscated block. A superficial static scan did not establish its purpose or prove malicious behaviour.

**Risk:** normal development/build/start commands executed code whose purpose and provenance were not documented or reviewable.

**Action taken:** security PR #1 removes both helpers and removes the node init pre-command from npm scripts. The visible .tmp setup was not used elsewhere in the repository.

**Validation still required:** run clean installs, lint/type checks and production builds in CI after the security PR is merged. Review repository history and the origin of the obfuscated code.
## 9. Additional frontend workflow observations

The App Router pages inspected under `frontend/src/app/(dashboard)/dashboard/` reveal further product and safety gaps:

- The current dashboard displays placeholder values for document and AI metrics; it is not yet an operational work dashboard.
- Client and case screens expose hard-delete actions. Edit icons are present but do not implement edit flows.
- Cases are displayed as cards and are linked to exactly one client; there is no multi-party matter model.
- The documents page reads the `documents` table directly from the browser and uses `file_url` as a direct link. This depends on the legacy RLS/storage model and must be replaced with an authorised API and private object-storage download flow.
- The documents page has an inert delete control.
- The upload UI can display a success state after the current temporary-file/AI processing path, although durable file storage is not established by the inspected controller.
- The chat screen is framed as a generic case chat, rather than a contextual document/matter workflow.
- The sidebar is hidden below the desktop breakpoint and the inspected header does not provide a replacement mobile navigation control.
- Several pages lack explicit server-error, empty, permission-denied and unsaved-state handling.

**Product implication:** do not simply add more links to the current sidebar or add more dashboard cards. Rework the information architecture around Overview, Work Queue, Matters, Clients, Diary and Tasks, with contextual document and correspondence views inside each matter.
## 10. Follow-up findings and remediation in the foundation branch

### R-14 — Legacy destructive deletion is unsafe for legal matter records

The old client and case tables use cascading foreign keys into connected matters, documents and extracted content. The foundation branch now disables the legacy client and case DELETE controllers with HTTP 409 and removes the corresponding hard-delete controls from the existing UI. The eventual replacement is a firm-configurable archive/retention workflow. This is a transition safeguard, not the final archive implementation.

### R-15 — Legacy read/write routes previously used the global elevated client

The original client and case controllers used the backend's global service-role client and depended on manual user_id filters. The foundation branch moves those controllers to request-scoped Supabase clients carrying the authenticated user's JWT, so existing RLS policies apply. Case creation also verifies the linked client belongs to the caller's existing records.

Upload and chat routes still use legacy elevated-client operations and require a separate redesign. They must not be treated as firm-safe or used with confidential multi-user firm data.

### R-16 — Current CORS configuration was permissive

The original API used unrestricted cors(). The foundation branch now reads a comma-separated CORS_ALLOWED_ORIGINS allowlist and rejects unknown browser origins. CORS is not a security boundary; authentication, RLS and resource-level authorisation remain mandatory.

### R-17 — Direct browser document URLs are not an acceptable download boundary

The current document page read metadata directly from Supabase and exposed file_url as a clickable URL. The foundation branch disables the old direct link and displays a warning until private durable storage, server-side access checks and signed download URLs exist. The old upload pipeline remains unsuitable for confidential client files.

### R-18 — Existing UI hardcoded metrics and used weak record typing

The old dashboard showed placeholder document/AI counts and the API helper used any for client/case inputs and responses. The foundation branch removes fake metrics and adds initial shared TypeScript API contracts. This is an initial cleanup, not yet a complete generated database type system.