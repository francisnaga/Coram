# UX and Workflow Baseline

**Status:** Working product design baseline. Validate with actual office staff before finalising navigation and interaction details.

## 1. Primary user outcome

Help each staff member know what needs action, what is due, what belongs to which matter and who is responsible.

The product should optimise for completing office work, not for showing off a long list of features.

## 2. UX principles

- Action-first dashboard: lead with today's work, overdue items and upcoming events.
- Matter as the navigation anchor: users should be able to reach related tasks, documents, events and history from a matter.
- Dense but readable: law-office records often need tables and structured detail; avoid turning every row into a decorative card.
- Predictable actions: consistent create, assign, edit, archive and approval patterns.
- Clear responsibility: display owner, status, priority and due date together.
- Date provenance: visibly distinguish an unverified date from a lawyer-verified date.
- Safe defaults: archive rather than delete; confirm irreversible actions.
- Progressive disclosure: show essentials first and secondary metadata when needed.
- Responsive: usable on desktop and tablet; mobile should support quick review and task updates.
- Low-bandwidth tolerance: fast initial views, minimal unnecessary animation, recoverable drafts and clear sync status.
- Accessibility: semantic controls, keyboard navigation, visible focus, sufficient contrast, labelled inputs and meaningful error messages.

## 3. Initial information architecture

Primary workspace navigation:

1. Overview
2. Work Queue
3. Matters
4. Clients
5. Diary
6. Tasks
7. Documents (may initially be a matter-filtered view)
8. Settings (principal/administrator only)

Keep AI tools out of the primary navigation until their actual workflows are validated. A contextual assistant can later appear inside a matter or document view.

## 4. Primary workflows

### Workflow A — New client and matter

1. Staff searches for an existing client.
2. Staff creates a client only if no suitable match exists.
3. Staff records the initial request/intake.
4. Staff selects a matter type.
5. Staff records title, parties, responsible lawyer and initial status.
6. System generates a unique firm matter reference.
7. Staff adds first tasks and events as instructed.
8. The system records the creation and assignment history.

Acceptance criteria:
- Duplicate client warning before creating a likely duplicate.
- A matter cannot be created without an authorised firm context.
- Matter reference is generated atomically and unique.
- Related records cannot be attached across firms.
- Staff can see the matter only if authorised.

### Workflow B — Incoming work triage

1. Incoming work enters Work Queue (manual entry first).
2. Staff reviews its source and sensitivity.
3. Staff links an existing matter or creates an intake/matter.
4. Staff assigns an owner and priority.
5. Staff converts required actions into tasks/events.
6. Queue item is marked triaged with actor and time.
7. Activity history links the triage to resulting records.

Acceptance criteria:
- Every open queue item has a visible state.
- Assignment and triage are recorded.
- Queue item is not silently discarded.
- Failed saves remain visible and retryable without duplicate records.

### Workflow C — Court notice and diary

1. Staff records the notice and source document.
2. Staff extracts the proposed event date manually in the MVP.
3. Staff records court, matter and location/details.
4. An authorised lawyer verifies the date.
5. Diary shows verified/unverified status and source.
6. Tasks/reminders are created with appropriate ownership.
7. Any later date change records previous value, new value, actor, source and verification.

Acceptance criteria:
- The date is never labelled verified until a named authorised user verifies it.
- Changing a verified event creates an audit record.
- Cancellation does not erase the event history.

### Workflow D — Matter work and documents

1. User opens the matter.
2. User sees summary, parties, lead staff, next events and open tasks.
3. User uploads a document.
4. Original is stored privately and linked to the matter.
5. User classifies the document and optionally adds a note.
6. Extracted text/derived versions remain separate.
7. Document access follows matter permissions.

Acceptance criteria:
- An uploaded original is not overwritten.
- A user from another firm cannot access the document.
- A user without matter permission cannot download a restricted file.
- File processing failure does not create a misleading successful upload state.

## 5. Screen requirements

### Overview

- Today's diary.
- Overdue tasks.
- Due soon.
- Unassigned queue.
- Recently updated matters.
- Quick actions for creating a client, matter or task.

Do not add vanity metrics until they support a real office decision.

### Matter list

- Search by reference, title, client/party.
- Filter by status, type, responsible person and date.
- Sort by updated date, next event or priority.
- Show matter reference, title, client/primary party, type, owner, status and next relevant date.
- Preserve filters when navigating back from a matter.

### Matter detail

Suggested sections/tabs:

- Overview.
- Activity.
- Parties.
- Tasks.
- Diary.
- Documents.
- Correspondence (later).

The matter header must clearly show reference, title, type, status and responsible lawyer.

### Work Queue

- Incoming items grouped by state or priority.
- Source and received time.
- Assignment.
- Matter association.
- Triage action.
- Clear distinction between open, assigned, waiting and triaged.

### Diary

- Agenda/list view as the default operational view.
- Calendar grid as a secondary view.
- Upcoming hearings and verified deadlines should be easy to scan.
- Display source and verification state.
- Do not communicate a deadline as authoritative based solely on extracted text.

## 6. Visual system approach

Do not redesign the whole application before the workflow and information hierarchy are validated.

First inspect existing tokens and components. Preserve working conventions where appropriate, then introduce a coherent system with:

- restrained professional visual language;
- strong typography hierarchy;
- one primary accent;
- neutral surfaces;
- consistent spacing and radii;
- clear status semantics;
- compact, legible tables;
- restrained motion;
- responsive layout rules.

Do not use color alone to communicate status. Avoid heavy glassmorphism, excessive gradients, decorative dashboard cards and oversized marketing-style typography inside operational screens.

## 7. UX validation

Conduct task-based sessions with the principal and at least one staff member.

Observe rather than asking only whether they like the design.

Tasks to test:
- Find an existing matter.
- Register a new client and matter.
- Assign a task to another staff member.
- Record and verify a hearing date.
- Find a document from a matter.
- Identify overdue work.
- Trace who changed an event.

Record time, errors, hesitation, workarounds and missing information. Revise the workflow based on observed failures.
