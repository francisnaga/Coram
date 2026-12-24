# Chambers OS — Project Documentation

Read these documents in order before implementing major schema or workflow changes.

| Document | Purpose |
|---|---|
| [Project Charter](./00-PROJECT-CHARTER.md) | Product scope, users, outcomes and boundaries |
| [Repository Audit](./01-REPOSITORY-AUDIT.md) | Verified initial codebase findings and technical risks |
| [Architecture](./02-ARCHITECTURE.md) | Application boundaries, request lifecycle and technical decisions |
| [Domain Model](./03-DOMAIN-MODEL.md) | Matter-centred entities and invariants |
| [UX and Workflows](./04-UX-AND-WORKFLOWS.md) | Information architecture, screens and office workflows |
| [Security and Privacy](./05-SECURITY-AND-PRIVACY.md) | Threat model and release safeguards |
| [Delivery Plan](./06-DELIVERY-PLAN.md) | Phases, dependencies and exit gates |
| [Validation and Research Register](./07-VALIDATION-AND-RESEARCH-REGISTER.md) | Office assumptions and external research |
| [Quality and Test Strategy](./08-QUALITY-AND-TEST-STRATEGY.md) | Test coverage and release blockers |
| [Implementation Status](./09-IMPLEMENTATION-STATUS.md) | Delivered work, incomplete items and verification status |
| [Permission Matrix](./10-PERMISSION-MATRIX.md) | Proposed roles, matter access and open decisions |
| [Matter Management Specification](./11-MATTER-MANAGEMENT-SPEC.md) | Matter scope, domain rules, acceptance criteria and release gates |
| [Work Queue and Tasks Specification](./12-WORK-QUEUE-TASKS-SPEC.md) | Incoming work triage, task ownership and release gates |

## Current state

- Planning baseline committed on `feat/chambers-os-foundation`.
- No database migration has been executed.
- No production data has been read or changed.
- No UI or backend implementation has been changed in this work package.
- The repository audit is explicitly partial; full route, schema, storage and test inventory is still required.

## Working rule

Every implementation slice must have written acceptance criteria, a data/security review, automated tests and a reproducible verification record. Architecture decisions that change the tenant model, identity, storage or data lifecycle require an ADR before implementation.
