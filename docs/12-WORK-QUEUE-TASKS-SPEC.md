# Work Queue and Tasks — Implementation Specification

**Release slice:** 2 of the Chambers OS operational product
**Status:** Proposed scope; validate labels and triage steps with office staff.

## Objective

Capture incoming work in a visible queue before it is converted into assigned tasks. Tasks represent concrete actions with an owner, status and due date. The queue records work that has arrived but may not yet be understood, assigned or linked to a matter.

## Work Queue

Initial source types:
- New client request
- Court notice
- Client instruction
- Incoming document
- Email
- Approval request
- Other

Initial statuses:
- New
- In review
- Waiting
- Triaged
- Dismissed

Every item records its received time, creator, current owner if assigned, optional related matter, priority and triage history. Triage must record who processed it and when. Dismissal requires a note.

## Tasks

Initial statuses:
- Open
- In progress
- Blocked
- Completed
- Cancelled

Every task has a title, optional description, priority, creator, optional matter, owner and optional due date. A task without a due date remains visible in an unscheduled view. Completion records actor and time; it does not delete the task.

## Access model

- Principal: firm-wide queue and task oversight.
- Administrator: unlinked office/admin queue items and tasks, plus explicitly assigned records. No automatic access to every matter-linked legal task.
- Lawyer/clerk: records they created, records assigned to them, and records linked to matters they can access.
- A task linked to a matter inherits the matter access boundary.
- An assignee must be an active member of the same firm. For matter-linked tasks, the assignee must also have active access to that matter (or be a firm principal).
- A non-principal member may not assign an unlinked task to another member unless the firm explicitly grants that capability.

## MVP workflows

### Capture incoming work
1. Staff chooses source type and records a short title/description.
2. Staff optionally links a matter if known.
3. Item enters the New queue with received timestamp and creator.
4. The principal/admin or authorised assigned staff reviews and assigns it.

### Triage an item
1. Staff opens the item and reviews source/context.
2. Staff can link or correct the associated matter if authorised.
3. Staff can assign an owner and change priority/status.
4. Staff marks it Triaged or Waiting and records a triage note.
5. Required work becomes one or more Tasks.
6. The queue item remains in history; triage does not delete it.

### Create and complete a task
1. Staff creates a task from the task list or a matter context.
2. Task receives an owner and optional due date.
3. Owner changes status as work progresses.
4. Completion records who completed it and when.
5. Overdue and unscheduled tasks remain visible in the task register.

## Acceptance criteria

- Work items and tasks are firm-scoped and cannot link cross-firm records.
- The principal sees all queue items and tasks in their firm.
- Other staff see only created, assigned or matter-accessible items.
- Non-authorised staff cannot change assignments or triage another user's unlinked item.
- No task or queue item is hard-deleted through the normal API.
- Task completion and work-item triage produce append-only activity history.
- Work Queue filter supports source, status and priority.
- Task filter supports status, owner, due state and matter.
- Empty, loading, error and permission-denied states are explicit.
- No email, court filing or client communication is sent automatically by this slice.

## Excluded

- Court diary, hearing dates and deadline calculations.
- Email ingestion, Calendar, WhatsApp or external notifications.
- Recurring tasks and task dependencies.
- Background reminder jobs and escalation policies.
- AI-based task extraction.
- Bulk task imports and reporting.

## Release gates

- Apply only after migrations 001 and 002 in a disposable staging project.
- Test cross-firm access, assigned/unassigned visibility, assignment revocation and matter-linked access.
- Test task completion and queue triage audit history.
- Do not claim deadline automation until the separate diary/date-verification slice is implemented.