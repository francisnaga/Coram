# Validation and Research Register

**Purpose:** Separate confirmed facts from product assumptions and research tasks.

## 1. Office facts supplied so far

| Item | Current information | Confidence/source |
|---|---|---|
| Staff | Approximately 2–5 | User-provided |
| Computers | Approximately 3–5 | User-provided |
| Email | Gmail | User-provided |
| Records | Physical and digital mix | User-provided |
| Connectivity | Sometimes unstable | User-provided |
| Legal research | LawPavilion, ChatGPT and Claude | User-provided |
| WhatsApp for office operations | Not used | User-provided |
| Practice areas | Litigation, property/land, petitions, agreements/contracts, probate/estate, consultations, corporate/commercial and other | User-provided |

These facts describe the current pilot context, not every firm the SaaS may eventually serve.

## 2. High-priority assumptions to validate

| ID | Assumption | How to validate | Product impact |
|---|---|---|---|
| V-01 | Work is lost or delayed due to unclear ownership/follow-up | Observe a week of intake and task handling; inspect anonymised task/diary records | Work Queue and task model |
| V-02 | One matter often has multiple clients or parties | Review representative anonymised files across practice areas | Matter-party relationships |
| V-03 | Physical files need location and movement tracking | Walk through storage, borrowing and return process | Physical-file module |
| V-04 | Court events are currently recorded in more than one place | Compare diary, file notes, notices and staff process | Diary and source-of-truth rules |
| V-05 | Gmail correspondence needs matter linking | Review inbox workflows with permission and anonymised examples | Gmail integration design |
| V-06 | A principal wants workload overview across staff | Interview principal and staff separately | Dashboard and assignment views |
| V-07 | Some matters require restricted access | Ask about sensitive matter types and current access practice | Matter-level access control |

## 3. Fieldwork checklist

With the office's permission, collect only blank or anonymised examples:

- Blank intake form or the actual questions asked during a new-client conversation.
- Blank/empty matter folder structure.
- One representative anonymised litigation file index (not confidential pleadings unless specifically approved).
- Blank examples of common templates.
- The current diary format, with names and case details removed.
- The current task/follow-up method.
- A walkthrough of a new client request from arrival through assignment and completion.
- A walkthrough of how a physical file is stored, borrowed and returned.
- A walkthrough of how staff know that a hearing date has changed.

Do not upload privileged correspondence, client identities, unredacted court files, account credentials or confidential documents into AI tools for convenience.

## 4. Workflow observation template

For every observed workflow, record:

- Trigger.
- Actor.
- Input.
- Current tool or physical record.
- Steps performed.
- Output.
- Person accountable.
- Approval required.
- Frequency.
- Time taken.
- Common delay or failure.
- Data sensitivity.
- Internet dependency.
- Recovery/manual fallback.
- Evidence source.
- Open questions.

## 5. External research backlog

Research and cite current primary sources where possible:

1. Nigerian data-protection requirements relevant to SaaS controller/processor responsibilities, security, retention, data-subject requests and cross-border processing.
2. Current professional confidentiality and privilege obligations applicable to lawyers.
3. Actual products serving Nigerian legal practices, including feature verification, pricing, positioning and onboarding.
4. Official LawPavilion integration/API/partner availability.
5. Court e-filing, cause-list and other public digital services actually used by the pilot office; check official API/automation permissions.
6. Gmail and Google Calendar API scopes, consent, quotas and verification requirements.
7. Hosting, storage, backup, database and job-provider free-tier limits at the time of deployment.

Do not treat vendor marketing as proof of capability or availability. Separate verified facts from provider claims.

## 6. Evidence standard

Every product decision should be labelled one of:

- **Confirmed:** directly observed or documented.
- **Strong inference:** supported by multiple observations but not directly measured.
- **Assumption:** plausible but unvalidated.
- **Open decision:** multiple valid options remain.

A single pilot office can validate usefulness for that office. It cannot establish product-market fit for the entire Nigerian legal market.
