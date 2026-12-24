# Court Diary and Event Verification — Specification

**Release slice:** 3 of the Chambers OS operational product
**Status:** Proposed baseline; validate event types, verification authority and diary habits with the chambers.

## Objective

Provide one firm diary for hearings, legal deadlines, appointments, meetings and follow-ups. Preserve the source of every event and distinguish recording a date from verifying that date.

## Event types

- Hearing
- Filing deadline
- Appointment
- Meeting
- Follow-up
- Other

## Event fields

- Firm and optional matter.
- Title, description and location.
- Start and optional end time.
- All-day indicator.
- Firm timezone captured on the event.
- Event source type, optional reference and source note.
- Assigned staff member and creator.
- Event status: scheduled, completed or cancelled.
- Verification state: not required, unverified, verified or disputed.
- Verifier, verification timestamp and verification note when verified.

## Verification rules

- Hearings and filing deadlines require verification.
- They are created as unverified; creation never makes a legal date verified.
- A source note is required when recording a hearing or filing deadline.
- Only an active principal or lawyer may verify or dispute a legal date.
- The event must be within the verifier's matter work-access boundary (or be an unlinked event created/assigned to that user, subject to role rules).
- Verification records the responsible member, timestamp, and note.
- If a verified event's date/time, event type or source is changed, the verification state resets to unverified and the old/new values are recorded in activity history.
- A disputed date remains visible and must not be displayed as verified.
- Cancellation changes event status; it does not erase the event or its history.

## Access model

- Principal: all firm diary events.
- Non-principal members: matter-linked events only when they have matter access; unlinked events only when they created or were assigned the event. Administrators can also see unlinked office appointments.
- A matter-linked event inherits the matter access boundary; creator or assignee status does not bypass matter access.
- Only principal/administrator can assign an unlinked event to another staff member in this release.
- For matter-linked events, an assignee must be an active member with an active matter assignment (or principal).
- A clerk may record an apparent hearing date if assigned and authorised, but cannot verify it.

## MVP screens

- Agenda list grouped by date.
- Filters for event type, verification state and status.
- Create event form with optional matter and source note.
- Hearing/deadline verification action for principals/lawyers.
- Dispute action requiring a note.
- Cancel/complete actions with history retained.
- Visible warning states for unverified or disputed dates.

## Excluded

- Automatic statutory deadline calculation.
- Court portal scraping or cause-list automation.
- Google Calendar sync.
- Email or WhatsApp ingestion.
- Push/email/SMS reminders and escalations.
- AI date extraction.
- Full month/week calendar grid.
- Document upload/source-document attachment until private durable storage is implemented. Store source references and notes only in this slice.

## Acceptance criteria

- Every hearing/deadline starts unverified and cannot be created as verified by a browser payload.
- A clerk can record but cannot verify a legal date.
- A principal/lawyer can verify only with a source note and an explicit verification note.
- An update to a verified date resets verification and preserves before/after activity.
- A disputed date is never labelled verified.
- Cross-firm and unassigned matter access is denied by PostgreSQL RLS.
- All event changes and verification transitions are append-only in event activity.
- Time display respects the event's stored firm timezone; all-day events display as dates, not midnight clock times.
- Cancellation and completion preserve the record.

## Release gates

- Apply only after migrations 001–003 in a disposable staging Supabase project.
- Test principal, lawyer, clerk, administrator, assigned and unassigned members across two firms.
- Verify all date reset, verify, dispute and cancellation transitions.
- Do not introduce deadline automation or reminder jobs until legal workflow and escalation rules are confirmed.