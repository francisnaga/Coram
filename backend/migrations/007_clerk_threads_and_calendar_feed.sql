-- Coram Phase 2: persistent Clerk chat threads/messages and private calendar subscription feeds.
-- Requires migrations 001 through 006.
BEGIN;

CREATE TABLE IF NOT EXISTS chambers.clerk_threads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES chambers.firms(id) ON DELETE CASCADE,
  membership_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120) DEFAULT 'New chat',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, firm_id),
  FOREIGN KEY (membership_id, firm_id) REFERENCES chambers.firm_memberships(id, firm_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS chambers.clerk_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES chambers.firms(id) ON DELETE CASCADE,
  thread_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'clerk')),
  content text NOT NULL DEFAULT '',
  steps jsonb NOT NULL DEFAULT '[]'::jsonb,
  proposals jsonb NOT NULL DEFAULT '[]'::jsonb,
  follow_ups jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (thread_id, firm_id) REFERENCES chambers.clerk_threads(id, firm_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS chambers.calendar_feeds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES chambers.firms(id) ON DELETE CASCADE,
  membership_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE CHECK (char_length(token) >= 32),
  created_at timestamptz NOT NULL DEFAULT now(),
  rotated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (firm_id, membership_id),
  FOREIGN KEY (membership_id, firm_id) REFERENCES chambers.firm_memberships(id, firm_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS clerk_threads_owner_idx
  ON chambers.clerk_threads (firm_id, user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS clerk_messages_thread_idx
  ON chambers.clerk_messages (thread_id, created_at ASC);
CREATE INDEX IF NOT EXISTS calendar_feeds_token_idx
  ON chambers.calendar_feeds (token);

ALTER TABLE chambers.clerk_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE chambers.clerk_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE chambers.calendar_feeds ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS clerk_threads_owner_select ON chambers.clerk_threads;
CREATE POLICY clerk_threads_owner_select ON chambers.clerk_threads
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() AND chambers.is_firm_member(firm_id));

DROP POLICY IF EXISTS clerk_threads_owner_insert ON chambers.clerk_threads;
CREATE POLICY clerk_threads_owner_insert ON chambers.clerk_threads
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND chambers.is_firm_member(firm_id));

DROP POLICY IF EXISTS clerk_threads_owner_update ON chambers.clerk_threads;
CREATE POLICY clerk_threads_owner_update ON chambers.clerk_threads
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid() AND chambers.is_firm_member(firm_id))
  WITH CHECK (user_id = auth.uid() AND chambers.is_firm_member(firm_id));

DROP POLICY IF EXISTS clerk_threads_owner_delete ON chambers.clerk_threads;
CREATE POLICY clerk_threads_owner_delete ON chambers.clerk_threads
  FOR DELETE TO authenticated
  USING (user_id = auth.uid() AND chambers.is_firm_member(firm_id));

DROP POLICY IF EXISTS clerk_messages_owner_select ON chambers.clerk_messages;
CREATE POLICY clerk_messages_owner_select ON chambers.clerk_messages
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() AND chambers.is_firm_member(firm_id));

DROP POLICY IF EXISTS clerk_messages_owner_insert ON chambers.clerk_messages;
CREATE POLICY clerk_messages_owner_insert ON chambers.clerk_messages
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND chambers.is_firm_member(firm_id));

DROP POLICY IF EXISTS clerk_messages_owner_delete ON chambers.clerk_messages;
CREATE POLICY clerk_messages_owner_delete ON chambers.clerk_messages
  FOR DELETE TO authenticated
  USING (user_id = auth.uid() AND chambers.is_firm_member(firm_id));

DROP POLICY IF EXISTS calendar_feeds_owner_select ON chambers.calendar_feeds;
CREATE POLICY calendar_feeds_owner_select ON chambers.calendar_feeds
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() AND chambers.is_firm_member(firm_id));

DROP POLICY IF EXISTS calendar_feeds_owner_insert ON chambers.calendar_feeds;
CREATE POLICY calendar_feeds_owner_insert ON chambers.calendar_feeds
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND chambers.is_firm_member(firm_id));

DROP POLICY IF EXISTS calendar_feeds_owner_update ON chambers.calendar_feeds;
CREATE POLICY calendar_feeds_owner_update ON chambers.calendar_feeds
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid() AND chambers.is_firm_member(firm_id))
  WITH CHECK (user_id = auth.uid() AND chambers.is_firm_member(firm_id));

DROP POLICY IF EXISTS calendar_feeds_owner_delete ON chambers.calendar_feeds;
CREATE POLICY calendar_feeds_owner_delete ON chambers.calendar_feeds
  FOR DELETE TO authenticated
  USING (user_id = auth.uid() AND chambers.is_firm_member(firm_id));

GRANT SELECT, INSERT, UPDATE, DELETE ON chambers.clerk_threads TO authenticated;
GRANT SELECT, INSERT, DELETE ON chambers.clerk_messages TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON chambers.calendar_feeds TO authenticated;

-- Token-authenticated calendar feed reader (read-only, returns only scheduled events for the feed owner's visible firm/matters).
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
  JOIN chambers.firms f
    ON f.id = cf.firm_id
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

REVOKE ALL ON FUNCTION chambers.get_calendar_feed_events(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION chambers.get_calendar_feed_events(text) TO anon, authenticated;

COMMIT;
