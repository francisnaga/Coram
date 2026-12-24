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
