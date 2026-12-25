-- A calendar feed shows what its membership can see, so it must belong to the caller.
-- Under 007 any member could create a feed for another member (for example the principal)
-- and read diary events they have no access to. Requires 001 through 007.
BEGIN;

-- Remove any feed whose creator is not the member it speaks for.
DELETE FROM chambers.calendar_feeds cf
USING chambers.firm_memberships fm
WHERE fm.id = cf.membership_id AND fm.user_id <> cf.user_id;

DROP POLICY IF EXISTS calendar_feeds_owner_insert ON chambers.calendar_feeds;
CREATE POLICY calendar_feeds_owner_insert ON chambers.calendar_feeds
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM chambers.firm_memberships fm
      WHERE fm.id = calendar_feeds.membership_id AND fm.firm_id = calendar_feeds.firm_id
        AND fm.user_id = auth.uid() AND fm.status = 'active'
    )
    AND chambers.firm_is_active(firm_id)
  );

DROP POLICY IF EXISTS calendar_feeds_owner_update ON chambers.calendar_feeds;
CREATE POLICY calendar_feeds_owner_update ON chambers.calendar_feeds
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid() AND chambers.is_firm_member(firm_id))
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM chambers.firm_memberships fm
      WHERE fm.id = calendar_feeds.membership_id AND fm.firm_id = calendar_feeds.firm_id
        AND fm.user_id = auth.uid() AND fm.status = 'active'
    )
    AND chambers.firm_is_active(firm_id)
  );

CREATE OR REPLACE FUNCTION chambers.get_calendar_feed_events(p_token text)
RETURNS TABLE (
  id uuid,
  title text,
  event_type text,
  description text,
  starts_at timestamptz,
  ends_at timestamptz,
  all_day boolean,
  timezone text,
  location text,
  source_note text,
  matter_reference text,
  firm_name text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = chambers, pg_temp
SET row_security = off
AS $function$
  SELECT
    de.id,
    de.title,
    de.event_type,
    de.description,
    de.starts_at,
    de.ends_at,
    de.all_day,
    de.timezone,
    de.location,
    de.source_note,
    m.reference AS matter_reference,
    f.name AS firm_name
  FROM chambers.calendar_feeds cf
  JOIN chambers.firm_memberships fm
    ON fm.id = cf.membership_id
   AND fm.firm_id = cf.firm_id
   AND fm.status = 'active'
   AND fm.user_id = cf.user_id
  JOIN chambers.firms f
    ON f.id = cf.firm_id
   AND f.status = 'active'
  JOIN chambers.diary_events de
    ON de.firm_id = cf.firm_id
   AND de.status = 'scheduled'
  LEFT JOIN chambers.matters m
    ON m.id = de.matter_id
   AND m.firm_id = de.firm_id
  WHERE cf.token = p_token
    AND char_length(coalesce(p_token, '')) >= 32
    AND (
      fm.role = 'principal'
      OR (
        de.matter_id IS NULL
        AND (
          fm.role = 'administrator'
          OR de.created_by_membership_id = fm.id
          OR de.assigned_to_membership_id = fm.id
        )
      )
      OR (
        de.matter_id IS NOT NULL
        AND EXISTS (
          SELECT 1
          FROM chambers.matter_assignments ma
          WHERE ma.matter_id = de.matter_id
            AND ma.firm_id = de.firm_id
            AND ma.membership_id = fm.id
            AND ma.revoked_at IS NULL
        )
      )
    )
  ORDER BY de.starts_at ASC
  LIMIT 500;
$function$;

-- Calendar apps call the feed signed out. Schema usage lets anon reach the one
-- function it may execute (see tests/assert_invariants.sql); it holds no table grants.
GRANT USAGE ON SCHEMA chambers TO anon;

COMMIT;
