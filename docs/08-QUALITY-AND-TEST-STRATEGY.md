# Engineering Quality and Test Strategy

## 1. Quality principles

- Test business rules, not implementation trivia.
- Test denial paths as seriously as success paths.
- Protect tenant and matter boundaries at database and API levels.
- Never treat a successful UI render as proof of data integrity.
- Every consequential action must be traceable.
- Keep core operations independent of AI provider availability.

## 2. Required test layers

### Unit tests

Test:
- capability/permission evaluation;
- matter state transitions;
- matter-reference formatting and generation rules;
- task status transitions;
- event verification transitions;
- validation schemas;
- work-item triage rules.

### Integration tests

Against an isolated test database/project:
- create firms and memberships;
- create clients and matters;
- link multiple matter parties;
- assign staff;
- create and complete tasks;
- create and verify events;
- upload and retrieve documents;
- append activity records;
- test database functions and transaction boundaries.

### Authorisation tests

Use at least:
- two separate firms;
- principal users in each firm;
- a lawyer;
- a clerk;
- an administrator;
- a restricted matter.

Prove that:
- Firm A cannot list, read, mutate or download Firm B records.
- A member without restricted-matter permission cannot read that matter or its related documents/tasks/events.
- A user cannot assign a task to a non-member.
- A user cannot attach a client from another firm to a matter.
- A revoked membership loses access.
- A forged firm ID or resource ID does not bypass the server policy.

### End-to-end tests

Test workflows:
1. Sign in.
2. Select a firm.
3. Register a client.
4. Create a matter.
5. Assign a lawyer.
6. Create a task.
7. Record a hearing.
8. Verify the hearing.
9. Upload a document.
10. View matter timeline.
11. Confirm a user without access is denied.

### Failure tests

- expired/invalid token;
- revoked membership;
- missing/invalid firm;
- malformed payload;
- duplicate matter reference attempt;
- failed file upload;
- storage unavailable;
- database timeout;
- duplicate retry;
- failed notification;
- browser refresh during unsaved form;
- unstable network while saving.

## 3. Frontend state coverage

For each major route/component, review:
- initial loading;
- loaded with data;
- empty state;
- validation errors;
- server error;
- permission denied;
- no network;
- retrying;
- saved;
- unsaved or sync pending;
- narrow screen and keyboard navigation.

## 4. Accessibility

Minimum checks:
- semantic headings and landmarks;
- labels and descriptions on form controls;
- keyboard-only navigation;
- visible focus indicators;
- appropriate contrast;
- non-colour status indicators;
- accessible dialogs and dropdowns;
- clear error announcements;
- responsive zoom/reflow.

Screenshots alone cannot establish full accessibility compliance.

## 5. CI gates

Add GitHub Actions after confirming the package layout and commands.

Required checks:
- install with lockfile;
- lint;
- TypeScript typecheck;
- unit/integration tests;
- production build;
- migration validation where practical.

Do not mark a gate passing if the command was not run. Report skipped checks and reasons.

## 6. Release blockers

Do not pilot with real client information while any of these remain unresolved:

- cross-tenant access test fails;
- restricted-matter access test fails;
- production file URLs are public or unauthorised;
- service credentials are exposed;
- originals can be overwritten unintentionally;
- backup and restore are untested;
- critical data changes are not auditable;
- the application reports unsaved data as saved;
- a court date can be changed silently without trace or verification.
