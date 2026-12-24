-- Read-only checks for 004_court_diary.sql. Run after migrations 001–004 in staging.

-- 1. Diary and activity tables must have RLS enabled.
SELECT c.relname AS table_name, c.relrowsecurity AS rls_enabled
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'chambers'
  AND c.relname IN ('diary_events', 'diary_event_activity')
ORDER BY c.relname;

-- 2. Hearing and filing deadline events must be linked to a matter and remain verifiable.
SELECT id, event_type, matter_id, verification_status, source_note
FROM chambers.diary_events
WHERE event_type IN ('hearing', 'filing_deadline')
  AND (matter_id IS NULL OR verification_status NOT IN ('unverified', 'verified', 'disputed')
       OR char_length(btrim(coalesce(source_note, ''))) < 3);

-- 3. Non-legal appointments must not be marked as legal-date verified.
SELECT id, event_type, verification_status
FROM chambers.diary_events
WHERE event_type NOT IN ('hearing', 'filing_deadline')
  AND verification_status <> 'not_required';

-- 4. Verified events must have complete verifier metadata; unverified/disputed must not.
SELECT id, verification_status, verified_by_membership_id, verified_at, verification_note
FROM chambers.diary_events
WHERE (verification_status = 'verified' AND
       (verified_by_membership_id IS NULL OR verified_at IS NULL OR char_length(btrim(coalesce(verification_note, ''))) < 3))
   OR (verification_status <> 'verified' AND
       (verified_by_membership_id IS NOT NULL OR verified_at IS NOT NULL))
   OR (verification_status = 'disputed' AND char_length(btrim(coalesce(verification_note, ''))) < 3);

-- 5. Every matter and member reference must stay within the event's firm.
SELECT de.id
FROM chambers.diary_events de
LEFT JOIN chambers.matters m ON m.id = de.matter_id AND m.firm_id = de.firm_id
LEFT JOIN chambers.firm_memberships assigned ON assigned.id = de.assigned_to_membership_id AND assigned.firm_id = de.firm_id
LEFT JOIN chambers.firm_memberships creator ON creator.id = de.created_by_membership_id AND creator.firm_id = de.firm_id
LEFT JOIN chambers.firm_memberships verifier ON verifier.id = de.verified_by_membership_id AND verifier.firm_id = de.firm_id
WHERE (de.matter_id IS NOT NULL AND m.id IS NULL)
   OR assigned.id IS NULL OR creator.id IS NULL
   OR (de.verified_by_membership_id IS NOT NULL AND verifier.id IS NULL);

-- 6. Event start/end values must be ordered.
SELECT id, starts_at, ends_at FROM chambers.diary_events
WHERE ends_at IS NOT NULL AND ends_at < starts_at;

-- Zero rows expected for queries 2–6. Query 1 should list two rows with RLS enabled.