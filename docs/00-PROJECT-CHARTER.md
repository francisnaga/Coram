# Chambers OS — Project Charter

**Status:** Working baseline, subject to office workflow validation  
**Product class:** Multi-tenant legal practice operations SaaS  
**Initial deployment context:** One small law office in Anambra State, Nigeria  
**Primary users:** Principal lawyer, counsel, clerk, administrator and accounts staff

## 1. Product definition

Chambers OS is a matter-centred operating system for law firms. It coordinates the operational work around a legal matter: people, responsibilities, events, documents, correspondence, approvals and history.

It is not a generic legal chatbot, a replacement for legal research platforms, or a document scanner.

**Product promise:** Important work becomes visible, assigned, traceable and less likely to be forgotten.

## 2. Problem hypothesis

The pilot office currently relies on a mixture of physical files, digital documents, Gmail, legal research tools and manual follow-up. The working hypothesis is that work is delayed or missed because information and responsibilities are distributed across people, files and tools.

This hypothesis must be validated through observation. The product must not be designed around assumptions about how lawyers work.

## 3. Outcomes

The first release should make it possible for an authorised staff member to answer, from one workspace:

1. Which matters are active?
2. Who is responsible for each matter?
3. What work is outstanding, and who owns it?
4. Which court dates, appointments and verified deadlines are approaching?
5. Which documents and correspondence belong to a matter?
6. What happened, who did it and when?

Suggested pilot measures (baseline first; targets set after observation):

- Percentage of active matters with an assigned owner.
- Percentage of open tasks with an owner and due date where applicable.
- Number of overdue tasks and unassigned work items.
- Time taken to locate a matter's current documents and next action.
- Missed or late follow-ups attributable to coordination failures.
- Weekly active use by the intended office staff.

Do not claim productivity improvements until measured against a baseline.

## 4. Product principles

- Matter-first: operational work is organised around a matter, not an isolated AI chat.
- Human accountability: every actionable item has a responsible person and a state.
- Verifiable dates: court dates and legal deadlines retain their source and verification status.
- Human approval: AI suggestions do not silently alter records or communicate externally.
- Least privilege: office membership does not automatically grant access to every matter.
- Preserve originals: uploaded source files are immutable; derived text and drafts are separate records.
- Resilient by design: clearly distinguish saved, queued and synchronised work.
- Configurable, not bespoke: practice-area fields and workflows must be adaptable per firm.
- Low-friction: common office tasks should be faster than the current manual process.
- Evidence before automation: observe a workflow before encoding it.

## 5. MVP scope

### Included in the first pilot slice

- Firm workspace and membership foundation.
- Authentication and server-side authorisation.
- Client register.
- Matter register and matter detail.
- Matter parties and assigned staff.
- Matter activity timeline.
- Task creation, assignment and completion.
- Work Queue for untriaged incoming work.
- Court diary, appointments and deadline records with verification metadata.
- Private document attachments and document metadata.
- Operational dashboard showing actionable work.

### Explicitly deferred

- AI legal advice or autonomous legal decisions.
- Automatic court filing or external submissions.
- Automatic email sending.
- WhatsApp integration (the pilot office does not use it for office work).
- LawPavilion scraping or unofficial integration.
- Full offline database replication.
- Full accounting, trust accounting or payment processing.
- Automated document drafting as a release blocker.
- Multi-jurisdiction rules engine.
- Native mobile application.

Deferred does not mean permanently excluded. It means these features require validated workflows, security review and separate acceptance criteria.

## 6. Users and responsibilities

Initial capability groups:

- Principal: firm oversight, matter access, approvals and configuration.
- Lawyer/counsel: assigned matters, legal work, tasks and events.
- Clerk: permitted matter administration, document handling, diary updates and assigned tasks.
- Administrator: intake, client records, scheduling and office coordination.
- Accounts: finance-related records when that module is introduced.

A person's job title and permissions are not necessarily identical. The permission model must support explicit grants and matter-level restrictions rather than relying only on a role label.

## 7. Operating constraints

- The pilot office has approximately 2–5 staff and 3–5 computers (user-provided estimate).
- Gmail is the current email provider.
- Physical and digital records coexist.
- Connectivity is sometimes unstable.
- LawPavilion remains the current legal research tool.
- Inkto remains a separate transcription/OCR product and may integrate later.
- Real client information must not be used in development, demos or tests without an approved data-handling plan.

## 8. Product boundary

Chambers OS is an administrative and workflow system. It supports legal professionals; it does not replace professional judgement, legal research verification, court rules or lawyer-client responsibilities.

The system must not present AI-generated content as verified law, verified advice, a filed document or an authoritative court date.

## 9. Decision status

| Decision | Current position | Revisit when |
|---|---|---|
| Product model | Multi-tenant SaaS | Pilot feedback challenges it |
| Core object | Matter | Domain workshops reveal a better model |
| Initial customer | Existing Anambra chambers | First pilot validation |
| Frontend | Existing Next.js application | Repository audit identifies a compelling reason to change |
| API | Existing Express service initially | Deployment or maintainability review |
| Database/auth | Existing Supabase/Postgres | Security and operational review |
| AI | Outside core MVP | Deterministic workflows are stable |
| Inkto | Separate product with future integration | Inkto integration discovery |
| WhatsApp | Out of first release | Office adoption changes |

## 10. Definition of a successful pilot

A pilot is successful only when actual staff can use the system for a representative set of matters without maintaining a duplicate shadow register for the same information, and the office can demonstrate that task ownership, next actions, event records and document retrieval are more reliable than the baseline.

A visual demo alone is not a successful pilot.
