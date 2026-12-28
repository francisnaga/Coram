-- Hand a scheduled diary entry to another member of the firm.
-- Adds one function and changes nothing else. Who may do it follows the existing rules:
-- the caller must be allowed to edit the entry, and the new person must be allowed to hold it.
-- Requires migrations 001 through 009.
BEGIN;

CREATE OR REPLACE FUNCTION chambers.assign_diary_event(
  p_firm_id uuid,
  p_event_id uuid,
  p_assignee_membership_id uuid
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
  v_actor_role text;
  v_assignee_role text;
  v_event chambers.diary_events%ROWTYPE;
BEGIN
  SELECT id, role INTO v_actor_membership_id, v_actor_role FROM chambers.firm_memberships
  WHERE firm_id = p_firm_id AND user_id = v_user_id AND status = 'active';
  IF v_actor_membership_id IS NULL OR NOT chambers.can_update_diary_event(p_event_id) THEN
    RAISE EXCEPTION 'You are not authorised to update this diary event' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_event FROM chambers.diary_events
  WHERE id = p_event_id AND firm_id = p_firm_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Diary event not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_event.assigned_to_membership_id IS NOT DISTINCT FROM p_assignee_membership_id THEN
    RETURN p_event_id;
  END IF;
  IF v_event.status <> 'scheduled' THEN
    RAISE EXCEPTION 'Only a scheduled entry can be handed to someone else' USING ERRCODE = '22023';
  END IF;

  SELECT role INTO v_assignee_role FROM chambers.firm_memberships
  WHERE id = p_assignee_membership_id AND firm_id = p_firm_id AND status = 'active';
  IF v_assignee_role IS NULL THEN
    RAISE EXCEPTION 'Assignee must be an active member of this firm' USING ERRCODE = '23503';
  END IF;
  IF v_event.matter_id IS NULL AND p_assignee_membership_id <> v_actor_membership_id
     AND v_actor_role NOT IN ('principal', 'administrator', 'clerk') THEN
    RAISE EXCEPTION 'Only a principal, administrator or clerk can assign an unlinked diary event to another member' USING ERRCODE = '42501';
  END IF;
  IF v_event.matter_id IS NOT NULL AND v_assignee_role <> 'principal' AND NOT EXISTS (
    SELECT 1 FROM chambers.matter_assignments ma
    WHERE ma.matter_id = v_event.matter_id AND ma.firm_id = p_firm_id
      AND ma.membership_id = p_assignee_membership_id AND ma.revoked_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Assignee must have active access to the linked matter' USING ERRCODE = '42501';
  END IF;

  UPDATE chambers.diary_events SET assigned_to_membership_id = p_assignee_membership_id
  WHERE id = p_event_id AND firm_id = p_firm_id;

  INSERT INTO chambers.diary_event_activity (
    firm_id, event_id, actor_membership_id, actor_user_id, action, summary, metadata
  ) VALUES (
    p_firm_id, p_event_id, v_actor_membership_id, v_user_id, 'diary_event.reassigned',
    'Diary event handed to another member',
    jsonb_build_object('previous_assignee', v_event.assigned_to_membership_id, 'new_assignee', p_assignee_membership_id)
  );
  RETURN p_event_id;
END;
$function$;

REVOKE ALL ON FUNCTION chambers.assign_diary_event(uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION chambers.assign_diary_event(uuid, uuid, uuid) TO authenticated;

COMMIT;
