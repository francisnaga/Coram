# Implementation status

**Status:** not yet ready for real client data.

## Built

- Firm workspaces, switching, settings, staff invitations, roles and suspension.
- Matter access management, enforced by row-level security.
- Clients (with archive), matters and parties, work queue, tasks and court diary with lawyer verification.
- Express API with validation, rate limiting, safe error responses and pagination.
- Web app for desktop and mobile, light and dark.
- Automated API tests and PostgreSQL role-by-role tests, run in CI.

## Not built

- Private document storage.
- Invitation emails, notifications and calendar integrations.
- Clearing a task due date or a diary end time once set.

## Required before real client data

1. Revoke the OpenAI key and rotate the Supabase service-role key that appear in earlier Git history, and review usage.
2. Apply migrations 001–005 to a staging Supabase project and expose the `chambers` schema.
3. Smoke-test a Vercel Preview: sign-up, confirmation, password reset, workspace, API routes.
4. Set up and test backups and restore.

## Scope of the automated tests

They run against plain PostgreSQL with a stand-in for Supabase Auth. They do not prove the behaviour of a hosted Supabase project.
