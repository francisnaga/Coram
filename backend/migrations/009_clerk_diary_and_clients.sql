-- Let the clerk keep the chambers diary and register clients.
-- Widens access: clerks and administrators can READ every diary entry in their firm,
-- including entries on matters they are not assigned to. Editing rules are unchanged.
BEGIN;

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
        -- Clerks and administrators run the chambers diary. Matter files stay restricted.
        fm.role IN ('principal', 'clerk', 'administrator')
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
  IF p_matter_id IS NULL AND v_assignee_id <> v_creator_membership_id AND v_creator_role NOT IN ('principal', 'administrator', 'clerk') THEN
    RAISE EXCEPTION 'Only a principal, administrator or clerk can assign an unlinked diary event to another member' USING ERRCODE = '42501';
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

DROP POLICY IF EXISTS clients_insert_firm_access ON chambers.clients;
CREATE POLICY clients_insert_firm_access ON chambers.clients
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND chambers.is_firm_member(firm_id)
    AND chambers.has_firm_role(firm_id, ARRAY['principal', 'lawyer', 'administrator', 'clerk'])
  );

COMMIT;
