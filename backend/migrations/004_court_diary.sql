-- Chambers OS: court diary and event verification
-- Requires migrations 001_firm_foundation.sql, 002_matter_management.sql and 003_work_queue_tasks.sql.
-- Apply only to a disposable staging project until access and date-verification tests pass.
BEGIN;

DO $preflight$
BEGIN
  IF to_regclass('chambers.firms') IS NULL
     OR to_regclass('chambers.firm_memberships') IS NULL
     OR to_regclass('chambers.matters') IS NULL THEN
    RAISE EXCEPTION 'Apply migrations 001 and 002 before 004_court_diary.sql.';
  END IF;
END;
$preflight$;

CREATE TABLE chambers.diary_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES chambers.firms(id) ON DELETE RESTRICT,
  matter_id uuid,
  event_type text NOT NULL CHECK (event_type IN ('hearing', 'filing_deadline', 'appointment', 'meeting', 'follow_up', 'other')),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 3 AND 180),
  description text,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz,
  all_day boolean NOT NULL DEFAULT false,
  timezone text NOT NULL DEFAULT 'Africa/Lagos',
  location text,
  source_type text NOT NULL DEFAULT 'manual' CHECK (source_type IN ('court_notice', 'court_portal', 'email', 'client_instruction', 'manual', 'other')),
  source_reference text,
  source_note text,
  status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'completed', 'cancelled')),
  verification_status text NOT NULL DEFAULT 'not_required' CHECK (verification_status IN ('not_required', 'unverified', 'verified', 'disputed')),
  assigned_to_membership_id uuid NOT NULL,
  created_by_membership_id uuid NOT NULL,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  verified_by_membership_id uuid,
  verified_at timestamptz,
  verification_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, firm_id),
  FOREIGN KEY (matter_id, firm_id) REFERENCES chambers.matters(id, firm_id) ON DELETE RESTRICT,
  FOREIGN KEY (assigned_to_membership_id, firm_id) REFERENCES chambers.firm_memberships(id, firm_id) ON DELETE RESTRICT,
  FOREIGN KEY (created_by_membership_id, firm_id) REFERENCES chambers.firm_memberships(id, firm_id) ON DELETE RESTRICT,
  FOREIGN KEY (verified_by_membership_id, firm_id) REFERENCES chambers.firm_memberships(id, firm_id) ON DELETE RESTRICT,
  CHECK (ends_at IS NULL OR ends_at >= starts_at),
  CHECK (
    (event_type IN ('hearing', 'filing_deadline') AND verification_status IN ('unverified', 'verified', 'disputed'))
    OR
    (event_type NOT IN ('hearing', 'filing_deadline') AND verification_status = 'not_required')
  ),
  CHECK (
    (verification_status = 'verified' AND verified_by_membership_id IS NOT NULL AND verified_at IS NOT NULL AND char_length(btrim(coalesce(verification_note, ''))) >= 3)
    OR
    (verification_status <> 'verified' AND verified_by_membership_id IS NULL AND verified_at IS NULL)
  ),
  CHECK (verification_status <> 'disputed' OR char_length(btrim(coalesce(verification_note, ''))) >= 3)
);

CREATE TABLE chambers.diary_event_activity (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES chambers.firms(id) ON DELETE RESTRICT,
  event_id uuid NOT NULL,
  actor_membership_id uuid,
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  action text NOT NULL CHECK (char_length(btrim(action)) BETWEEN 2 AND 60),
  summary text NOT NULL CHECK (char_length(btrim(summary)) BETWEEN 2 AND 240),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (event_id, firm_id) REFERENCES chambers.diary_events(id, firm_id) ON DELETE RESTRICT,
  FOREIGN KEY (actor_membership_id, firm_id) REFERENCES chambers.firm_memberships(id, firm_id) ON DELETE RESTRICT
);

CREATE INDEX diary_events_firm_starts_idx
  ON chambers.diary_events (firm_id, starts_at);
CREATE INDEX diary_events_firm_type_status_idx
  ON chambers.diary_events (firm_id, event_type, status);
CREATE INDEX diary_events_firm_verification_idx
  ON chambers.diary_events (firm_id, verification_status, starts_at);
CREATE INDEX diary_events_firm_matter_idx
  ON chambers.diary_events (firm_id, matter_id, starts_at);
CREATE INDEX diary_events_firm_assignee_idx
  ON chambers.diary_events (firm_id, assigned_to_membership_id, starts_at);
CREATE INDEX diary_event_activity_event_created_idx
  ON chambers.diary_event_activity (firm_id, event_id, created_at DESC);

CREATE OR REPLACE FUNCTION chambers.has_diary_event_access(p_event_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = chambers, pg_temp
SET row_security = off
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM chambers.diary_events de
    JOIN chambers.firm_memberships fm
      ON fm.firm_id = de.firm_id
     AND fm.user_id = auth.uid()
     AND fm.status = 'active'
    WHERE de.id = p_event_id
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
        OR (de.matter_id IS NOT NULL AND chambers.has_matter_access(de.matter_id, 'read'))
      )
  );
$function$;

CREATE OR REPLACE FUNCTION chambers.can_update_diary_event(p_event_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = chambers, pg_temp
SET row_security = off
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM chambers.diary_events de
    JOIN chambers.firm_memberships fm
      ON fm.firm_id = de.firm_id
     AND fm.user_id = auth.uid()
     AND fm.status = 'active'
    WHERE de.id = p_event_id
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
        OR (de.matter_id IS NOT NULL AND chambers.has_matter_access(de.matter_id, 'work'))
      )
  );
$function$;

CREATE OR REPLACE FUNCTION chambers.set_diary_event_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$function$;

CREATE TRIGGER diary_events_set_updated_at
  BEFORE UPDATE ON chambers.diary_events
  FOR EACH ROW EXECUTE FUNCTION chambers.set_diary_event_updated_at();

CREATE OR REPLACE FUNCTION chambers.create_diary_event(
  p_firm_id uuid,
  p_event_type text,
  p_title text,
  p_description text DEFAULT NULL,
  p_starts_at timestamptz DEFAULT NULL,
  p_ends_at timestamptz DEFAULT NULL,
  p_all_day boolean DEFAULT false,
  p_timezone text DEFAULT NULL,
  p_location text DEFAULT NULL,
  p_source_type text DEFAULT 'manual',
  p_source_reference text DEFAULT NULL,
  p_source_note text DEFAULT NULL,
  p_matter_id uuid DEFAULT NULL,
  p_assigned_to_membership_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = chambers, pg_temp
SET row_security = off
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_creator_membership_id uuid;
  v_creator_role text;
  v_assignee_id uuid;
  v_assignee_role text;
  v_firm_timezone text;
  v_timezone text;
  v_verification_status text;
  v_event_id uuid;
BEGIN
  SELECT id, role INTO v_creator_membership_id, v_creator_role
  FROM chambers.firm_memberships
  WHERE firm_id = p_firm_id AND user_id = v_user_id AND status = 'active';
  IF v_user_id IS NULL OR v_creator_membership_id IS NULL THEN
    RAISE EXCEPTION 'An active firm membership is required' USING ERRCODE = '42501';
  END IF;
  IF char_length(btrim(coalesce(p_title, ''))) NOT BETWEEN 3 AND 180 THEN
    RAISE EXCEPTION 'Event title must be between 3 and 180 characters' USING ERRCODE = '22023';
  END IF;
  IF p_starts_at IS NULL OR (p_ends_at IS NOT NULL AND p_ends_at < p_starts_at) THEN
    RAISE EXCEPTION 'A valid start time and end time are required' USING ERRCODE = '22023';
  END IF;
  IF coalesce(p_event_type, '') NOT IN ('hearing', 'filing_deadline', 'appointment', 'meeting', 'follow_up', 'other') THEN
    RAISE EXCEPTION 'Invalid diary event type' USING ERRCODE = '22023';
  END IF;
  IF coalesce(p_source_type, '') NOT IN ('court_notice', 'court_portal', 'email', 'client_instruction', 'manual', 'other') THEN
    RAISE EXCEPTION 'Invalid event source type' USING ERRCODE = '22023';
  END IF;
  IF p_event_type IN ('hearing', 'filing_deadline') THEN
    IF p_matter_id IS NULL THEN
      RAISE EXCEPTION 'A hearing or filing deadline must be linked to a matter' USING ERRCODE = '22023';
    END IF;
    IF char_length(btrim(coalesce(p_source_note, ''))) < 3 THEN
      RAISE EXCEPTION 'A source note is required for hearings and filing deadlines' USING ERRCODE = '22023';
    END IF;
    v_verification_status := 'unverified';
  ELSE
    v_verification_status := 'not_required';
  END IF;
  IF p_matter_id IS NOT NULL AND NOT chambers.has_matter_access(p_matter_id, 'work') THEN
    RAISE EXCEPTION 'You do not have work access to the selected matter' USING ERRCODE = '42501';
  END IF;

  SELECT timezone INTO v_firm_timezone FROM chambers.firms WHERE id = p_firm_id;
  v_timezone := coalesce(nullif(btrim(p_timezone), ''), v_firm_timezone, 'Africa/Lagos');
  IF NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = v_timezone) THEN
    RAISE EXCEPTION 'Invalid event timezone' USING ERRCODE = '22023';
  END IF;

  v_assignee_id := coalesce(p_assigned_to_membership_id, v_creator_membership_id);
  SELECT role INTO v_assignee_role FROM chambers.firm_memberships
  WHERE id = v_assignee_id AND firm_id = p_firm_id AND status = 'active';
  IF v_assignee_role IS NULL THEN
    RAISE EXCEPTION 'Assignee must be an active member of this firm' USING ERRCODE = '23503';
  END IF;
  IF v_assignee_id <> v_creator_membership_id AND v_creator_role NOT IN ('principal', 'administrator') THEN
    RAISE EXCEPTION 'Only a principal or administrator can assign an unlinked diary event to another member' USING ERRCODE = '42501';
  END IF;
  IF p_matter_id IS NOT NULL AND v_assignee_role <> 'principal' AND NOT EXISTS (
    SELECT 1 FROM chambers.matter_assignments ma
    WHERE ma.matter_id = p_matter_id AND ma.firm_id = p_firm_id
      AND ma.membership_id = v_assignee_id AND ma.revoked_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Assignee must have active access to the linked matter' USING ERRCODE = '42501';
  END IF;

  INSERT INTO chambers.diary_events (
    firm_id, matter_id, event_type, title, description, starts_at, ends_at, all_day, timezone, location,
    source_type, source_reference, source_note, status, verification_status,
    assigned_to_membership_id, created_by_membership_id, created_by
  ) VALUES (
    p_firm_id, p_matter_id, p_event_type, btrim(p_title),
    nullif(btrim(coalesce(p_description, '')), ''), p_starts_at, p_ends_at, coalesce(p_all_day, false),
    v_timezone, nullif(btrim(coalesce(p_location, '')), ''), p_source_type,
    nullif(btrim(coalesce(p_source_reference, '')), ''), nullif(btrim(coalesce(p_source_note, '')), ''),
    'scheduled', v_verification_status, v_assignee_id, v_creator_membership_id, v_user_id
  ) RETURNING id INTO v_event_id;

  INSERT INTO chambers.diary_event_activity (
    firm_id, event_id, actor_membership_id, actor_user_id, action, summary, metadata
  ) VALUES (
    p_firm_id, v_event_id, v_creator_membership_id, v_user_id, 'diary_event.created',
    'Diary event created', jsonb_build_object('event_type', p_event_type, 'starts_at', p_starts_at, 'verification_status', v_verification_status)
  );
  RETURN v_event_id;
END;
$function$;

CREATE OR REPLACE FUNCTION chambers.update_diary_event(
  p_firm_id uuid,
  p_event_id uuid,
  p_status text DEFAULT NULL,
  p_title text DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_starts_at timestamptz DEFAULT NULL,
  p_ends_at timestamptz DEFAULT NULL,
  p_all_day boolean DEFAULT NULL,
  p_location text DEFAULT NULL,
  p_source_reference text DEFAULT NULL,
  p_source_note text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = chambers, pg_temp
SET row_security = off
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_actor_membership_id uuid;
  v_event chambers.diary_events%ROWTYPE;
  v_new_start timestamptz;
  v_new_end timestamptz;
  v_new_verification text;
  v_reset_verification boolean := false;
BEGIN
  SELECT id INTO v_actor_membership_id FROM chambers.firm_memberships
  WHERE firm_id = p_firm_id AND user_id = v_user_id AND status = 'active';
  IF v_actor_membership_id IS NULL OR NOT chambers.can_update_diary_event(p_event_id) THEN
    RAISE EXCEPTION 'You are not authorised to update this diary event' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_event FROM chambers.diary_events
  WHERE id = p_event_id AND firm_id = p_firm_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Diary event not found' USING ERRCODE = 'P0002';
  END IF;
  IF p_status IS NOT NULL AND p_status NOT IN ('scheduled', 'completed', 'cancelled') THEN
    RAISE EXCEPTION 'Invalid diary event status' USING ERRCODE = '22023';
  END IF;
  IF p_title IS NOT NULL AND char_length(btrim(p_title)) NOT BETWEEN 3 AND 180 THEN
    RAISE EXCEPTION 'Event title must be between 3 and 180 characters' USING ERRCODE = '22023';
  END IF;

  v_new_start := coalesce(p_starts_at, v_event.starts_at);
  v_new_end := coalesce(p_ends_at, v_event.ends_at);
  IF v_new_end IS NOT NULL AND v_new_end < v_new_start THEN
    RAISE EXCEPTION 'Event end must not be before the start' USING ERRCODE = '22023';
  END IF;
  IF v_event.event_type IN ('hearing', 'filing_deadline') AND char_length(btrim(coalesce(p_source_note, v_event.source_note, ''))) < 3 THEN
    RAISE EXCEPTION 'A source note is required for hearings and filing deadlines' USING ERRCODE = '22023';
  END IF;

  v_reset_verification := v_event.verification_status IN ('verified', 'disputed') AND (
    v_new_start IS DISTINCT FROM v_event.starts_at
    OR v_new_end IS DISTINCT FROM v_event.ends_at
    OR coalesce(p_all_day, v_event.all_day) IS DISTINCT FROM v_event.all_day
    OR nullif(btrim(coalesce(p_source_note, v_event.source_note, '')), '') IS DISTINCT FROM v_event.source_note
    OR nullif(btrim(coalesce(p_source_reference, v_event.source_reference, '')), '') IS DISTINCT FROM v_event.source_reference
  );
  v_new_verification := CASE WHEN v_reset_verification THEN 'unverified' ELSE v_event.verification_status END;

  UPDATE chambers.diary_events SET
    title = coalesce(nullif(btrim(p_title), ''), title),
    description = CASE WHEN p_description IS NULL THEN description ELSE nullif(btrim(p_description), '') END,
    starts_at = v_new_start,
    ends_at = v_new_end,
    all_day = coalesce(p_all_day, all_day),
    location = CASE WHEN p_location IS NULL THEN location ELSE nullif(btrim(p_location), '') END,
    source_reference = CASE WHEN p_source_reference IS NULL THEN source_reference ELSE nullif(btrim(p_source_reference), '') END,
    source_note = CASE WHEN p_source_note IS NULL THEN source_note ELSE nullif(btrim(p_source_note), '') END,
    status = coalesce(p_status, status),
    verification_status = v_new_verification,
    verified_by_membership_id = CASE WHEN v_reset_verification THEN NULL ELSE verified_by_membership_id END,
    verified_at = CASE WHEN v_reset_verification THEN NULL ELSE verified_at END,
    verification_note = CASE WHEN v_reset_verification THEN NULL ELSE verification_note END
  WHERE id = p_event_id AND firm_id = p_firm_id;

  INSERT INTO chambers.diary_event_activity (
    firm_id, event_id, actor_membership_id, actor_user_id, action, summary, metadata
  ) VALUES (
    p_firm_id, p_event_id, v_actor_membership_id, v_user_id, 'diary_event.updated',
    CASE WHEN v_reset_verification THEN 'Diary event updated; verification reset' ELSE 'Diary event updated' END,
    jsonb_build_object(
      'previous_starts_at', v_event.starts_at,
      'new_starts_at', v_new_start,
      'previous_ends_at', v_event.ends_at,
      'new_ends_at', v_new_end,
      'previous_all_day', v_event.all_day,
      'new_all_day', coalesce(p_all_day, v_event.all_day),
      'previous_source_note', v_event.source_note,
      'new_source_note', coalesce(nullif(btrim(p_source_note), ''), v_event.source_note),
      'previous_source_reference', v_event.source_reference,
      'new_source_reference', coalesce(nullif(btrim(p_source_reference), ''), v_event.source_reference),
      'previous_status', v_event.status,
      'new_status', coalesce(p_status, v_event.status),
      'previous_verification_status', v_event.verification_status,
      'new_verification_status', v_new_verification,
      'verification_reset', v_reset_verification
    )
  );
  RETURN p_event_id;
END;
$function$;

CREATE OR REPLACE FUNCTION chambers.verify_diary_event(
  p_firm_id uuid,
  p_event_id uuid,
  p_verification_note text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = chambers, pg_temp
SET row_security = off
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_membership_id uuid;
  v_role text;
  v_event chambers.diary_events%ROWTYPE;
BEGIN
  SELECT id, role INTO v_membership_id, v_role FROM chambers.firm_memberships
  WHERE firm_id = p_firm_id AND user_id = v_user_id AND status = 'active';
  IF v_membership_id IS NULL OR v_role NOT IN ('principal', 'lawyer') THEN
    RAISE EXCEPTION 'Only a principal or lawyer can verify a legal date' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_event FROM chambers.diary_events
  WHERE id = p_event_id AND firm_id = p_firm_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Diary event not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_event.event_type NOT IN ('hearing', 'filing_deadline') THEN
    RAISE EXCEPTION 'This event does not require legal date verification' USING ERRCODE = '22023';
  END IF;
  IF v_event.status <> 'scheduled' THEN
    RAISE EXCEPTION 'Only scheduled diary events can be verified' USING ERRCODE = '22023';
  END IF;
  IF char_length(btrim(coalesce(v_event.source_note, ''))) < 3 THEN
    RAISE EXCEPTION 'A source note is required before verification' USING ERRCODE = '22023';
  END IF;
  IF v_event.matter_id IS NOT NULL AND NOT chambers.has_matter_access(v_event.matter_id, 'work') THEN
    RAISE EXCEPTION 'You do not have work access to this matter' USING ERRCODE = '42501';
  END IF;
  IF v_event.matter_id IS NULL AND v_role <> 'principal' AND v_event.created_by_membership_id <> v_membership_id AND v_event.assigned_to_membership_id <> v_membership_id THEN
    RAISE EXCEPTION 'You do not have access to verify this event' USING ERRCODE = '42501';
  END IF;
  IF char_length(btrim(coalesce(p_verification_note, ''))) < 3 THEN
    RAISE EXCEPTION 'A verification note is required' USING ERRCODE = '22023';
  END IF;

  UPDATE chambers.diary_events SET
    verification_status = 'verified',
    verified_by_membership_id = v_membership_id,
    verified_at = now(),
    verification_note = btrim(p_verification_note)
  WHERE id = p_event_id AND firm_id = p_firm_id;

  INSERT INTO chambers.diary_event_activity (
    firm_id, event_id, actor_membership_id, actor_user_id, action, summary, metadata
  ) VALUES (
    p_firm_id, p_event_id, v_membership_id, v_user_id, 'diary_event.verified',
    'Legal date verified', jsonb_build_object('verification_note', btrim(p_verification_note), 'source_type', v_event.source_type)
  );
  RETURN p_event_id;
END;
$function$;

CREATE OR REPLACE FUNCTION chambers.dispute_diary_event(
  p_firm_id uuid,
  p_event_id uuid,
  p_dispute_note text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = chambers, pg_temp
SET row_security = off
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_membership_id uuid;
  v_role text;
  v_event chambers.diary_events%ROWTYPE;
BEGIN
  SELECT id, role INTO v_membership_id, v_role FROM chambers.firm_memberships
  WHERE firm_id = p_firm_id AND user_id = v_user_id AND status = 'active';
  IF v_membership_id IS NULL OR v_role NOT IN ('principal', 'lawyer') THEN
    RAISE EXCEPTION 'Only a principal or lawyer can dispute a legal date' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_event FROM chambers.diary_events
  WHERE id = p_event_id AND firm_id = p_firm_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Diary event not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_event.event_type NOT IN ('hearing', 'filing_deadline') THEN
    RAISE EXCEPTION 'This event does not require legal date verification' USING ERRCODE = '22023';
  END IF;
  IF v_event.status <> 'scheduled' THEN
    RAISE EXCEPTION 'Only scheduled diary events can be disputed' USING ERRCODE = '22023';
  END IF;
  IF v_event.matter_id IS NOT NULL AND NOT chambers.has_matter_access(v_event.matter_id, 'work') THEN
    RAISE EXCEPTION 'You do not have work access to this matter' USING ERRCODE = '42501';
  END IF;
  IF v_event.matter_id IS NULL AND v_role <> 'principal' AND v_event.created_by_membership_id <> v_membership_id AND v_event.assigned_to_membership_id <> v_membership_id THEN
    RAISE EXCEPTION 'You do not have access to dispute this event' USING ERRCODE = '42501';
  END IF;
  IF char_length(btrim(coalesce(p_dispute_note, ''))) < 3 THEN
    RAISE EXCEPTION 'A dispute note is required' USING ERRCODE = '22023';
  END IF;

  UPDATE chambers.diary_events SET
    verification_status = 'disputed',
    verified_by_membership_id = NULL,
    verified_at = NULL,
    verification_note = btrim(p_dispute_note)
  WHERE id = p_event_id AND firm_id = p_firm_id;

  INSERT INTO chambers.diary_event_activity (
    firm_id, event_id, actor_membership_id, actor_user_id, action, summary, metadata
  ) VALUES (
    p_firm_id, p_event_id, v_membership_id, v_user_id, 'diary_event.disputed',
    'Legal date flagged as disputed', jsonb_build_object('dispute_note', btrim(p_dispute_note))
  );
  RETURN p_event_id;
END;
$function$;

ALTER TABLE chambers.diary_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE chambers.diary_event_activity ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS diary_events_select_accessible ON chambers.diary_events;
CREATE POLICY diary_events_select_accessible ON chambers.diary_events
  FOR SELECT TO authenticated USING (chambers.has_diary_event_access(id));
DROP POLICY IF EXISTS diary_event_activity_select_accessible ON chambers.diary_event_activity;
CREATE POLICY diary_event_activity_select_accessible ON chambers.diary_event_activity
  FOR SELECT TO authenticated USING (chambers.has_diary_event_access(event_id));

REVOKE ALL ON chambers.diary_events FROM anon, authenticated;
REVOKE ALL ON chambers.diary_event_activity FROM anon, authenticated;
GRANT SELECT ON chambers.diary_events TO authenticated;
GRANT SELECT ON chambers.diary_event_activity TO authenticated;

REVOKE ALL ON FUNCTION chambers.has_diary_event_access(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION chambers.can_update_diary_event(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION chambers.create_diary_event(uuid, text, text, text, timestamptz, timestamptz, boolean, text, text, text, text, text, uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION chambers.update_diary_event(uuid, uuid, text, text, text, timestamptz, timestamptz, boolean, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION chambers.verify_diary_event(uuid, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION chambers.dispute_diary_event(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION chambers.has_diary_event_access(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION chambers.can_update_diary_event(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION chambers.create_diary_event(uuid, text, text, text, timestamptz, timestamptz, boolean, text, text, text, text, text, uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION chambers.update_diary_event(uuid, uuid, text, text, text, timestamptz, timestamptz, boolean, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION chambers.verify_diary_event(uuid, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION chambers.dispute_diary_event(uuid, uuid, text) TO authenticated;


-- Trigger-only SECURITY DEFINER functions are not callable through the Data API.
REVOKE ALL ON FUNCTION chambers.set_diary_event_updated_at() FROM PUBLIC;

COMMIT;
