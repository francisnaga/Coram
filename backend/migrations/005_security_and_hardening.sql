-- Chambers OS / Coram: security and correctness hardening.
-- Requires migrations 001-004. Fixes are applied here so earlier migrations stay as released.
-- Apply to a disposable staging project first.
BEGIN;

DO $preflight$
BEGIN
  IF to_regclass('chambers.diary_events') IS NULL THEN
    RAISE EXCEPTION 'Apply migrations 001-004 before 005_security_and_hardening.sql.';
  END IF;
END;
$preflight$;

-- Functions from 001-004 redefined with fixes:
--  * only UNLINKED work is restricted to principal/administrator assignment
--  * verification resets when a title or location changes; audit log records stored values
--  * completed_by is not overwritten; reopened queue items lose triage metadata
--  * moving work off a matter needs manage access
--  * matter references no longer truncate at 100,000; firm creation is capped

CREATE OR REPLACE FUNCTION chambers.create_work_item(
  p_firm_id uuid,
  p_source_type text,
  p_title text,
  p_description text DEFAULT NULL,
  p_priority text DEFAULT 'normal',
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
  v_work_item_id uuid;
BEGIN
  SELECT id, role INTO v_creator_membership_id, v_creator_role
  FROM chambers.firm_memberships
  WHERE firm_id = p_firm_id AND user_id = v_user_id AND status = 'active';
  IF v_user_id IS NULL OR v_creator_membership_id IS NULL THEN
    RAISE EXCEPTION 'An active firm membership is required' USING ERRCODE = '42501';
  END IF;
  IF char_length(btrim(coalesce(p_title, ''))) NOT BETWEEN 3 AND 180 THEN
    RAISE EXCEPTION 'Work item title must be between 3 and 180 characters' USING ERRCODE = '22023';
  END IF;
  IF coalesce(p_priority, 'normal') NOT IN ('low', 'normal', 'high', 'urgent') THEN
    RAISE EXCEPTION 'Invalid work item priority' USING ERRCODE = '22023';
  END IF;
  IF coalesce(p_source_type, '') NOT IN ('new_client_request', 'court_notice', 'client_instruction', 'incoming_document', 'email', 'approval_request', 'other') THEN
    RAISE EXCEPTION 'Invalid work item source type' USING ERRCODE = '22023';
  END IF;
  IF p_matter_id IS NOT NULL AND NOT chambers.has_matter_access(p_matter_id, 'work') THEN
    RAISE EXCEPTION 'You do not have work access to the selected matter' USING ERRCODE = '42501';
  END IF;

  v_assignee_id := COALESCE(p_assigned_to_membership_id, v_creator_membership_id);
  SELECT role INTO v_assignee_role FROM chambers.firm_memberships
  WHERE id = v_assignee_id AND firm_id = p_firm_id AND status = 'active';
  IF v_assignee_role IS NULL THEN
    RAISE EXCEPTION 'Assignee must be an active member of this firm' USING ERRCODE = '23503';
  END IF;
  IF p_matter_id IS NULL AND v_assignee_id <> v_creator_membership_id AND v_creator_role NOT IN ('principal', 'administrator') THEN
    RAISE EXCEPTION 'Only a principal or administrator can assign unlinked work to another member' USING ERRCODE = '42501';
  END IF;
  IF p_matter_id IS NOT NULL AND v_assignee_role <> 'principal' AND NOT EXISTS (
    SELECT 1 FROM chambers.matter_assignments ma
    WHERE ma.matter_id = p_matter_id
      AND ma.firm_id = p_firm_id
      AND ma.membership_id = v_assignee_id
      AND ma.revoked_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Assignee must have active access to the linked matter' USING ERRCODE = '42501';
  END IF;

  INSERT INTO chambers.work_items (
    firm_id, matter_id, source_type, title, description, priority,
    assigned_to_membership_id, created_by_membership_id, created_by
  ) VALUES (
    p_firm_id, p_matter_id, p_source_type, btrim(p_title),
    NULLIF(btrim(coalesce(p_description, '')), ''), coalesce(p_priority, 'normal'),
    v_assignee_id, v_creator_membership_id, v_user_id
  ) RETURNING id INTO v_work_item_id;

  INSERT INTO chambers.work_item_activity (
    firm_id, work_item_id, actor_membership_id, actor_user_id, action, summary
  ) VALUES (p_firm_id, v_work_item_id, v_creator_membership_id, v_user_id, 'work_item.created', 'Work item captured');
  RETURN v_work_item_id;
END;
$function$;

CREATE OR REPLACE FUNCTION chambers.create_task(
  p_firm_id uuid,
  p_title text,
  p_description text DEFAULT NULL,
  p_priority text DEFAULT 'normal',
  p_matter_id uuid DEFAULT NULL,
  p_due_at timestamptz DEFAULT NULL,
  p_assigned_to_membership_id uuid DEFAULT NULL,
  p_source_work_item_id uuid DEFAULT NULL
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
  v_task_id uuid;
  v_matter_id uuid := p_matter_id;
  v_source_matter_id uuid;
BEGIN
  SELECT id, role INTO v_creator_membership_id, v_creator_role
  FROM chambers.firm_memberships
  WHERE firm_id = p_firm_id AND user_id = v_user_id AND status = 'active';
  IF v_user_id IS NULL OR v_creator_membership_id IS NULL THEN
    RAISE EXCEPTION 'An active firm membership is required' USING ERRCODE = '42501';
  END IF;
  IF char_length(btrim(coalesce(p_title, ''))) NOT BETWEEN 3 AND 180 THEN
    RAISE EXCEPTION 'Task title must be between 3 and 180 characters' USING ERRCODE = '22023';
  END IF;
  IF coalesce(p_priority, 'normal') NOT IN ('low', 'normal', 'high', 'urgent') THEN
    RAISE EXCEPTION 'Invalid task priority' USING ERRCODE = '22023';
  END IF;
  IF v_matter_id IS NOT NULL AND NOT chambers.has_matter_access(v_matter_id, 'work') THEN
    RAISE EXCEPTION 'You do not have work access to the selected matter' USING ERRCODE = '42501';
  END IF;
  IF p_source_work_item_id IS NOT NULL AND NOT chambers.can_update_work_item(p_source_work_item_id) THEN
    RAISE EXCEPTION 'You are not authorised to convert this work item to a task' USING ERRCODE = '42501';
  END IF;

  IF p_source_work_item_id IS NOT NULL THEN
    -- Lock the queue item so two concurrent conversions cannot both succeed.
    SELECT wi.matter_id INTO v_source_matter_id FROM chambers.work_items wi
    WHERE wi.id = p_source_work_item_id AND wi.firm_id = p_firm_id FOR UPDATE;
    IF v_source_matter_id IS NOT NULL AND p_matter_id IS NOT NULL AND p_matter_id <> v_source_matter_id THEN
      RAISE EXCEPTION 'The task must stay on the matter of its work item' USING ERRCODE = '22023';
    END IF;
  END IF;

  v_assignee_id := COALESCE(p_assigned_to_membership_id, v_creator_membership_id);
  SELECT role INTO v_assignee_role FROM chambers.firm_memberships
  WHERE id = v_assignee_id AND firm_id = p_firm_id AND status = 'active';
  IF v_assignee_role IS NULL THEN
    RAISE EXCEPTION 'Assignee must be an active member of this firm' USING ERRCODE = '23503';
  END IF;
  IF COALESCE(v_matter_id, v_source_matter_id) IS NULL AND v_assignee_id <> v_creator_membership_id AND v_creator_role NOT IN ('principal', 'administrator') THEN
    RAISE EXCEPTION 'Only a principal or administrator can assign a task to another member' USING ERRCODE = '42501';
  END IF;
  IF v_matter_id IS NOT NULL AND v_assignee_role <> 'principal' AND NOT EXISTS (
    SELECT 1 FROM chambers.matter_assignments ma
    WHERE ma.matter_id = v_matter_id
      AND ma.firm_id = p_firm_id
      AND ma.membership_id = v_assignee_id
      AND ma.revoked_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Assignee must have active access to the linked matter' USING ERRCODE = '42501';
  END IF;

  IF p_source_work_item_id IS NOT NULL THEN
    SELECT COALESCE(v_matter_id, wi.matter_id) INTO v_matter_id
    FROM chambers.work_items wi
    WHERE wi.id = p_source_work_item_id AND wi.firm_id = p_firm_id
      AND wi.status NOT IN ('triaged', 'dismissed');
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Work item is unavailable or already triaged' USING ERRCODE = '23505';
    END IF;
    IF v_matter_id IS NOT NULL AND NOT chambers.has_matter_access(v_matter_id, 'work') THEN
      RAISE EXCEPTION 'You do not have work access to the source matter' USING ERRCODE = '42501';
    END IF;
    IF v_matter_id IS NOT NULL AND v_assignee_role <> 'principal' AND NOT EXISTS (
      SELECT 1 FROM chambers.matter_assignments ma
      WHERE ma.matter_id = v_matter_id AND ma.firm_id = p_firm_id
        AND ma.membership_id = v_assignee_id AND ma.revoked_at IS NULL
    ) THEN
      RAISE EXCEPTION 'Assignee must have active access to the source matter' USING ERRCODE = '42501';
    END IF;
  END IF;

  INSERT INTO chambers.tasks (
    firm_id, matter_id, source_work_item_id, title, description, priority,
    assigned_to_membership_id, created_by_membership_id, created_by, due_at
  ) VALUES (
    p_firm_id, v_matter_id, p_source_work_item_id, btrim(p_title),
    NULLIF(btrim(coalesce(p_description, '')), ''), coalesce(p_priority, 'normal'),
    v_assignee_id, v_creator_membership_id, v_user_id, p_due_at
  ) RETURNING id INTO v_task_id;

  INSERT INTO chambers.task_activity (
    firm_id, task_id, actor_membership_id, actor_user_id, action, summary
  ) VALUES (p_firm_id, v_task_id, v_creator_membership_id, v_user_id, 'task.created', 'Task created');

  IF p_source_work_item_id IS NOT NULL THEN
    UPDATE chambers.work_items SET
      status = 'triaged',
      matter_id = v_matter_id,
      triaged_at = COALESCE(triaged_at, now()),
      triaged_by_membership_id = v_creator_membership_id,
      triage_note = COALESCE(triage_note, 'Converted to a task')
    WHERE id = p_source_work_item_id AND firm_id = p_firm_id;
    INSERT INTO chambers.work_item_activity (
      firm_id, work_item_id, actor_membership_id, actor_user_id, action, summary, metadata
    ) VALUES (
      p_firm_id, p_source_work_item_id, v_creator_membership_id, v_user_id,
      'work_item.converted_to_task', 'Work item converted to a task', jsonb_build_object('task_id', v_task_id)
    );
  END IF;
  RETURN v_task_id;
END;
$function$;

CREATE OR REPLACE FUNCTION chambers.update_task(
  p_firm_id uuid,
  p_task_id uuid,
  p_status text DEFAULT NULL,
  p_title text DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_priority text DEFAULT NULL,
  p_due_at timestamptz DEFAULT NULL,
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
  v_actor_membership_id uuid;
  v_matter_id uuid;
  v_previous_status text;
  v_new_status text;
  v_assignee_role text;
  v_actor_role text;
BEGIN
  SELECT id, role INTO v_actor_membership_id, v_actor_role FROM chambers.firm_memberships
  WHERE firm_id = p_firm_id AND user_id = v_user_id AND status = 'active';
  IF v_actor_membership_id IS NULL OR NOT chambers.can_update_task(p_task_id) THEN
    RAISE EXCEPTION 'You are not authorised to update this task' USING ERRCODE = '42501';
  END IF;
  IF p_status IS NOT NULL AND p_status NOT IN ('open', 'in_progress', 'blocked', 'completed', 'cancelled') THEN
    RAISE EXCEPTION 'Invalid task status' USING ERRCODE = '22023';
  END IF;
  IF p_priority IS NOT NULL AND p_priority NOT IN ('low', 'normal', 'high', 'urgent') THEN
    RAISE EXCEPTION 'Invalid task priority' USING ERRCODE = '22023';
  END IF;
  IF p_title IS NOT NULL AND char_length(btrim(p_title)) NOT BETWEEN 3 AND 180 THEN
    RAISE EXCEPTION 'Task title must be between 3 and 180 characters' USING ERRCODE = '22023';
  END IF;
  SELECT matter_id, status INTO v_matter_id, v_previous_status
  FROM chambers.tasks WHERE id = p_task_id AND firm_id = p_firm_id;
  IF v_previous_status IS NULL THEN
    RAISE EXCEPTION 'Task not found' USING ERRCODE = 'P0002';
  END IF;

  IF p_assigned_to_membership_id IS NOT NULL THEN
    SELECT role INTO v_assignee_role FROM chambers.firm_memberships
    WHERE id = p_assigned_to_membership_id AND firm_id = p_firm_id AND status = 'active';
    IF v_assignee_role IS NULL THEN
      RAISE EXCEPTION 'Assignee must be an active member of this firm' USING ERRCODE = '23503';
    END IF;
    IF v_matter_id IS NULL AND p_assigned_to_membership_id <> v_actor_membership_id AND v_actor_role NOT IN ('principal', 'administrator') THEN
      RAISE EXCEPTION 'Only a principal or administrator can reassign a task' USING ERRCODE = '42501';
    END IF;
    IF v_matter_id IS NOT NULL AND v_assignee_role <> 'principal' AND NOT EXISTS (
      SELECT 1 FROM chambers.matter_assignments ma
      WHERE ma.matter_id = v_matter_id AND ma.firm_id = p_firm_id
        AND ma.membership_id = p_assigned_to_membership_id AND ma.revoked_at IS NULL
    ) THEN
      RAISE EXCEPTION 'Assignee must have active access to the linked matter' USING ERRCODE = '42501';
    END IF;
  END IF;

  UPDATE chambers.tasks SET
    title = COALESCE(btrim(p_title), title),
    description = CASE WHEN p_description IS NULL THEN description ELSE NULLIF(btrim(p_description), '') END,
    status = COALESCE(p_status, status),
    priority = COALESCE(p_priority, priority),
    due_at = CASE WHEN p_due_at = '-infinity' THEN NULL ELSE COALESCE(p_due_at, due_at) END,
    assigned_to_membership_id = COALESCE(p_assigned_to_membership_id, assigned_to_membership_id)
  WHERE id = p_task_id AND firm_id = p_firm_id
  RETURNING status INTO v_new_status;

  INSERT INTO chambers.task_activity (
    firm_id, task_id, actor_membership_id, actor_user_id, action, summary, metadata
  ) VALUES (
    p_firm_id, p_task_id, v_actor_membership_id, v_user_id, 'task.updated',
    'Task updated', jsonb_build_object('previous_status', v_previous_status, 'new_status', v_new_status)
  );
  RETURN p_task_id;
END;
$function$;

CREATE OR REPLACE FUNCTION chambers.update_work_item(
  p_firm_id uuid,
  p_work_item_id uuid,
  p_status text DEFAULT NULL,
  p_priority text DEFAULT NULL,
  p_matter_id uuid DEFAULT NULL,
  p_assigned_to_membership_id uuid DEFAULT NULL,
  p_triage_note text DEFAULT NULL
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
  v_existing_matter_id uuid;
  v_new_matter_id uuid;
  v_assignee_id uuid;
  v_assignee_role text;
  v_actor_role text;
  v_previous_status text;
  v_new_status text;
BEGIN
  SELECT id, role INTO v_actor_membership_id, v_actor_role FROM chambers.firm_memberships
  WHERE firm_id = p_firm_id AND user_id = v_user_id AND status = 'active';
  IF v_actor_membership_id IS NULL OR NOT chambers.can_update_work_item(p_work_item_id) THEN
    RAISE EXCEPTION 'You are not authorised to update this work item' USING ERRCODE = '42501';
  END IF;
  IF p_status IS NOT NULL AND p_status NOT IN ('new', 'in_review', 'waiting', 'triaged', 'dismissed') THEN
    RAISE EXCEPTION 'Invalid work item status' USING ERRCODE = '22023';
  END IF;
  IF p_priority IS NOT NULL AND p_priority NOT IN ('low', 'normal', 'high', 'urgent') THEN
    RAISE EXCEPTION 'Invalid work item priority' USING ERRCODE = '22023';
  END IF;
  IF p_status = 'dismissed' AND char_length(btrim(coalesce(p_triage_note, ''))) < 3 THEN
    RAISE EXCEPTION 'A short note is required when dismissing a work item' USING ERRCODE = '22023';
  END IF;

  SELECT matter_id, status INTO v_existing_matter_id, v_previous_status
  FROM chambers.work_items WHERE id = p_work_item_id AND firm_id = p_firm_id;
  IF v_previous_status IS NULL THEN
    RAISE EXCEPTION 'Work item not found' USING ERRCODE = 'P0002';
  END IF;
  v_new_matter_id := COALESCE(p_matter_id, v_existing_matter_id);
  IF v_new_matter_id IS NOT NULL AND NOT chambers.has_matter_access(v_new_matter_id, 'work') THEN
    RAISE EXCEPTION 'You do not have work access to the selected matter' USING ERRCODE = '42501';
  END IF;

  IF v_existing_matter_id IS NOT NULL AND v_new_matter_id IS DISTINCT FROM v_existing_matter_id
     AND NOT chambers.has_matter_access(v_existing_matter_id, 'manage') THEN
    RAISE EXCEPTION 'Manage access is required to move work off a matter' USING ERRCODE = '42501';
  END IF;

  v_assignee_id := p_assigned_to_membership_id;
  -- Moving an item must not leave it assigned to someone without access to the new matter.
  IF v_assignee_id IS NULL AND v_new_matter_id IS DISTINCT FROM v_existing_matter_id THEN
    IF EXISTS (
      SELECT 1 FROM chambers.work_items wi
      JOIN chambers.firm_memberships fm ON fm.id = wi.assigned_to_membership_id
      WHERE wi.id = p_work_item_id AND fm.role <> 'principal' AND NOT EXISTS (
        SELECT 1 FROM chambers.matter_assignments ma
        WHERE ma.matter_id = v_new_matter_id AND ma.membership_id = fm.id AND ma.revoked_at IS NULL)
    ) THEN
      v_assignee_id := v_actor_membership_id;
    END IF;
  END IF;
  IF v_assignee_id IS NOT NULL THEN
    SELECT role INTO v_assignee_role FROM chambers.firm_memberships
    WHERE id = v_assignee_id AND firm_id = p_firm_id AND status = 'active';
    IF v_assignee_role IS NULL THEN
      RAISE EXCEPTION 'Assignee must be an active member of this firm' USING ERRCODE = '23503';
    END IF;
    IF v_new_matter_id IS NULL AND v_assignee_id <> v_actor_membership_id AND v_actor_role NOT IN ('principal', 'administrator') THEN
      RAISE EXCEPTION 'Only a principal or administrator can reassign unlinked work' USING ERRCODE = '42501';
    END IF;
    IF v_new_matter_id IS NOT NULL AND v_assignee_role <> 'principal' AND NOT EXISTS (
      SELECT 1 FROM chambers.matter_assignments ma
      WHERE ma.matter_id = v_new_matter_id
        AND ma.firm_id = p_firm_id
        AND ma.membership_id = v_assignee_id
        AND ma.revoked_at IS NULL
    ) THEN
      RAISE EXCEPTION 'Assignee must have active access to the linked matter' USING ERRCODE = '42501';
    END IF;
  END IF;

  UPDATE chambers.work_items SET
    matter_id = v_new_matter_id,
    status = COALESCE(p_status, status),
    priority = COALESCE(p_priority, priority),
    assigned_to_membership_id = COALESCE(v_assignee_id, assigned_to_membership_id),
    triage_note = COALESCE(NULLIF(btrim(p_triage_note), ''), triage_note),
    triaged_at = CASE WHEN p_status IN ('triaged', 'dismissed') THEN COALESCE(triaged_at, now())
                      WHEN p_status IS NOT NULL THEN NULL ELSE triaged_at END,
    triaged_by_membership_id = CASE WHEN p_status IN ('triaged', 'dismissed') THEN v_actor_membership_id
                      WHEN p_status IS NOT NULL THEN NULL ELSE triaged_by_membership_id END
  WHERE id = p_work_item_id AND firm_id = p_firm_id
  RETURNING status INTO v_new_status;

  INSERT INTO chambers.work_item_activity (
    firm_id, work_item_id, actor_membership_id, actor_user_id, action, summary, metadata
  ) VALUES (
    p_firm_id, p_work_item_id, v_actor_membership_id, v_user_id, 'work_item.updated',
    'Work item updated', jsonb_build_object('previous_status', v_previous_status, 'new_status', v_new_status,
      'previous_matter_id', v_existing_matter_id, 'new_matter_id', v_new_matter_id)
  );
  RETURN p_work_item_id;
END;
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
  IF p_matter_id IS NULL AND v_assignee_id <> v_creator_membership_id AND v_creator_role NOT IN ('principal', 'administrator') THEN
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
  v_new_end := CASE WHEN p_ends_at = '-infinity' THEN NULL ELSE coalesce(p_ends_at, v_event.ends_at) END;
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
    OR coalesce(nullif(btrim(p_title), ''), v_event.title) IS DISTINCT FROM v_event.title
    OR (p_location IS NOT NULL AND nullif(btrim(p_location), '') IS DISTINCT FROM v_event.location)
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
      'new_source_note', CASE WHEN p_source_note IS NULL THEN v_event.source_note ELSE nullif(btrim(p_source_note), '') END,
      'previous_source_reference', v_event.source_reference,
      'new_source_reference', CASE WHEN p_source_reference IS NULL THEN v_event.source_reference ELSE nullif(btrim(p_source_reference), '') END,
      'previous_title', v_event.title,
      'new_title', coalesce(nullif(btrim(p_title), ''), v_event.title),
      'previous_location', v_event.location,
      'new_location', CASE WHEN p_location IS NULL THEN v_event.location ELSE nullif(btrim(p_location), '') END,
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

CREATE OR REPLACE FUNCTION chambers.assign_matter_reference()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = chambers, pg_temp
SET row_security = off
AS $function$
DECLARE
  v_timezone text;
  v_year integer;
  v_next bigint;
BEGIN
  IF NEW.reference IS NOT NULL AND NEW.reference <> '' THEN
    RETURN NEW;
  END IF;

  SELECT timezone INTO v_timezone FROM chambers.firms WHERE id = NEW.firm_id;
  IF v_timezone IS NULL THEN
    RAISE EXCEPTION 'Firm not found for matter reference generation' USING ERRCODE = '23503';
  END IF;

  v_year := EXTRACT(YEAR FROM (now() AT TIME ZONE v_timezone))::integer;
  INSERT INTO chambers.matter_reference_counters (firm_id, reference_year, last_value)
  VALUES (NEW.firm_id, v_year, 1)
  ON CONFLICT (firm_id, reference_year)
  DO UPDATE SET last_value = chambers.matter_reference_counters.last_value + 1
  RETURNING last_value INTO v_next;

  NEW.reference := 'MAT-' || v_year::text || '-' || lpad(v_next::text, greatest(5, length(v_next::text)), '0');
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION chambers.set_task_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  NEW.updated_at := now();
  IF NEW.status = 'completed' THEN
    IF OLD.status <> 'completed' THEN
      NEW.completed_at := now();
      NEW.completed_by := auth.uid();
    ELSE
      NEW.completed_at := OLD.completed_at;
      NEW.completed_by := OLD.completed_by;
    END IF;
  ELSE
    NEW.completed_at := NULL;
    NEW.completed_by := NULL;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION chambers.create_firm_workspace(p_name text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = chambers, pg_temp
SET row_security = off
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_name text := btrim(coalesce(p_name, ''));
  v_slug_base text;
  v_firm_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;

  IF char_length(v_name) < 2 OR char_length(v_name) > 120 THEN
    RAISE EXCEPTION 'Firm name must be between 2 and 120 characters' USING ERRCODE = '22023';
  END IF;

  -- Serialise per user so the cap cannot be raced.
  PERFORM pg_advisory_xact_lock(hashtext(v_user_id::text));
  IF (SELECT count(*) FROM chambers.firms WHERE created_by = v_user_id AND status <> 'archived') >= 3 THEN
    RAISE EXCEPTION 'You have reached the limit of 3 firm workspaces' USING ERRCODE = '22023';
  END IF;

  v_slug_base := lower(regexp_replace(v_name, '[^a-zA-Z0-9]+', '-', 'g'));
  v_slug_base := trim(both '-' from v_slug_base);
  IF v_slug_base = '' THEN v_slug_base := 'firm'; END IF;

  INSERT INTO chambers.firms (name, slug, timezone, created_by)
  VALUES (
    v_name,
    v_slug_base || '-' || left(replace(gen_random_uuid()::text, '-', ''), 10),
    'Africa/Lagos',
    v_user_id
  )
  RETURNING id INTO v_firm_id;

  INSERT INTO chambers.firm_memberships (firm_id, user_id, role, status, joined_at)
  VALUES (v_firm_id, v_user_id, 'principal', 'active', now());

  RETURN v_firm_id;
END;
$function$;

-- ---------------------------------------------------------------------------
-- Clients: INSERT ... RETURNING failed for every role, because the STABLE helper
-- could not see the row being inserted. Check the row's own columns first.
-- ---------------------------------------------------------------------------
ALTER TABLE chambers.clients ADD COLUMN IF NOT EXISTS archived_at timestamptz;
GRANT UPDATE (archived_at) ON chambers.clients TO authenticated;

DROP POLICY IF EXISTS clients_select_firm_access ON chambers.clients;
CREATE POLICY clients_select_firm_access ON chambers.clients FOR SELECT TO authenticated
  USING (
    (user_id = auth.uid() AND chambers.is_firm_member(firm_id))
    OR chambers.has_firm_role(firm_id, ARRAY['principal', 'administrator'])
    OR chambers.can_access_client(id, firm_id)
  );

CREATE INDEX IF NOT EXISTS matter_parties_firm_client_idx
  ON chambers.matter_parties (firm_id, client_id) WHERE client_id IS NOT NULL;
DROP INDEX IF EXISTS chambers.matters_firm_reference_idx;

-- Matter changes go through update_matter(), which writes the audit log.
REVOKE UPDATE ON chambers.matters FROM anon, authenticated;
REVOKE UPDATE (title, description, matter_type_id, status, priority) ON chambers.matters FROM anon, authenticated;
DROP POLICY IF EXISTS matters_update_managers ON chambers.matters;

-- ---------------------------------------------------------------------------
-- Timestamps and timezone validation
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION chambers.touch_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = chambers, pg_temp
AS $function$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$function$;

CREATE TRIGGER firms_touch_updated_at BEFORE UPDATE ON chambers.firms
  FOR EACH ROW EXECUTE FUNCTION chambers.touch_updated_at();
CREATE TRIGGER clients_touch_updated_at BEFORE UPDATE ON chambers.clients
  FOR EACH ROW EXECUTE FUNCTION chambers.touch_updated_at();

CREATE OR REPLACE FUNCTION chambers.validate_firm_timezone()
RETURNS trigger LANGUAGE plpgsql SET search_path = chambers, pg_temp
AS $function$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = NEW.timezone) THEN
    RAISE EXCEPTION 'Invalid firm timezone' USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER firms_validate_timezone BEFORE INSERT OR UPDATE OF timezone ON chambers.firms
  FOR EACH ROW EXECUTE FUNCTION chambers.validate_firm_timezone();

-- ---------------------------------------------------------------------------
-- Suspended or archived firms: no reads of firm records and no writes
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION chambers.firm_is_active(p_firm_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = chambers, pg_temp SET row_security = off
AS $function$
  SELECT EXISTS (SELECT 1 FROM chambers.firms f WHERE f.id = p_firm_id AND f.status = 'active');
$function$;

CREATE OR REPLACE FUNCTION chambers.block_inactive_firm_write()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = chambers, pg_temp SET row_security = off
AS $function$
BEGIN
  IF NOT chambers.firm_is_active(NEW.firm_id) THEN
    RAISE EXCEPTION 'This firm workspace is not active' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$;

-- ---------------------------------------------------------------------------
-- Firm members, invitations and matter access
-- ---------------------------------------------------------------------------
CREATE TABLE chambers.firm_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES chambers.firms(id) ON DELETE RESTRICT,
  email text NOT NULL CHECK (email = lower(btrim(email)) AND email LIKE '%_@_%'),
  role text NOT NULL CHECK (role IN ('principal', 'lawyer', 'clerk', 'administrator', 'accounts')),
  invited_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '14 days',
  UNIQUE (firm_id, email)
);
ALTER TABLE chambers.firm_invitations ENABLE ROW LEVEL SECURITY;
CREATE POLICY firm_invitations_select_principal ON chambers.firm_invitations
  FOR SELECT TO authenticated USING (chambers.is_firm_principal(firm_id));
REVOKE ALL ON chambers.firm_invitations FROM anon, authenticated;
GRANT SELECT ON chambers.firm_invitations TO authenticated;

DO $guards$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'clients', 'matter_types', 'matters', 'matter_assignments', 'matter_parties', 'matter_activity',
    'work_items', 'work_item_activity', 'tasks', 'task_activity', 'diary_events', 'diary_event_activity',
    'firm_invitations'
  ] LOOP
    EXECUTE format('CREATE POLICY %I ON chambers.%I AS RESTRICTIVE FOR ALL TO authenticated USING (chambers.firm_is_active(firm_id))', t || '_firm_active', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE ON chambers.%I FOR EACH ROW EXECUTE FUNCTION chambers.block_inactive_firm_write()', t || '_block_inactive_firm', t);
  END LOOP;
END;
$guards$;

CREATE OR REPLACE FUNCTION chambers.list_firm_members(p_firm_id uuid)
RETURNS TABLE (membership_id uuid, role text, status text, email text, display_name text, joined_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = chambers, pg_temp SET row_security = off
AS $function$
BEGIN
  IF NOT chambers.is_firm_member(p_firm_id) OR NOT chambers.firm_is_active(p_firm_id) THEN
    RAISE EXCEPTION 'You do not have access to this firm' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT fm.id, fm.role, fm.status, u.email::text,
      coalesce(nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''), split_part(u.email::text, '@', 1)),
      fm.joined_at
    FROM chambers.firm_memberships fm JOIN auth.users u ON u.id = fm.user_id
    WHERE fm.firm_id = p_firm_id
    ORDER BY fm.created_at;
END;
$function$;

CREATE OR REPLACE FUNCTION chambers.invite_firm_member(p_firm_id uuid, p_email text, p_role text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER
SET search_path = chambers, pg_temp SET row_security = off
AS $function$
DECLARE
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_id uuid;
BEGIN
  IF NOT chambers.is_firm_principal(p_firm_id) OR NOT chambers.firm_is_active(p_firm_id) THEN
    RAISE EXCEPTION 'Only a principal can invite staff' USING ERRCODE = '42501';
  END IF;
  IF v_email NOT LIKE '%_@_%' OR p_role NOT IN ('principal', 'lawyer', 'clerk', 'administrator', 'accounts') THEN
    RAISE EXCEPTION 'A valid email address and role are required' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM chambers.firm_memberships fm JOIN auth.users u ON u.id = fm.user_id
             WHERE fm.firm_id = p_firm_id AND lower(u.email::text) = v_email AND fm.status = 'active') THEN
    RAISE EXCEPTION 'That person is already a member of this firm' USING ERRCODE = '22023';
  END IF;
  INSERT INTO chambers.firm_invitations (firm_id, email, role, invited_by)
  VALUES (p_firm_id, v_email, p_role, auth.uid())
  ON CONFLICT (firm_id, email) DO UPDATE
    SET role = excluded.role, invited_by = excluded.invited_by, expires_at = now() + interval '14 days'
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION chambers.cancel_invitation(p_firm_id uuid, p_invitation_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = chambers, pg_temp SET row_security = off
AS $function$
BEGIN
  IF NOT chambers.is_firm_principal(p_firm_id) THEN
    RAISE EXCEPTION 'Only a principal can cancel invitations' USING ERRCODE = '42501';
  END IF;
  DELETE FROM chambers.firm_invitations WHERE id = p_invitation_id AND firm_id = p_firm_id;
END;
$function$;

-- An invitation is only honoured for a CONFIRMED email address.
CREATE OR REPLACE FUNCTION chambers.list_my_invitations()
RETURNS TABLE (id uuid, firm_name text, role text, expires_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = chambers, pg_temp SET row_security = off
AS $function$
  SELECT i.id, f.name, i.role, i.expires_at
  FROM chambers.firm_invitations i
  JOIN chambers.firms f ON f.id = i.firm_id AND f.status = 'active'
  JOIN auth.users u ON u.id = auth.uid() AND u.email_confirmed_at IS NOT NULL AND lower(u.email::text) = i.email
  WHERE i.expires_at > now();
$function$;

CREATE OR REPLACE FUNCTION chambers.accept_invitation(p_invitation_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER
SET search_path = chambers, pg_temp SET row_security = off
AS $function$
DECLARE
  v_invite chambers.firm_invitations%ROWTYPE;
BEGIN
  SELECT i.* INTO v_invite FROM chambers.firm_invitations i
  JOIN auth.users u ON u.id = auth.uid() AND u.email_confirmed_at IS NOT NULL AND lower(u.email::text) = i.email
  WHERE i.id = p_invitation_id AND i.expires_at > now()
  FOR UPDATE OF i;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This invitation is not available' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM chambers.firm_memberships
             WHERE firm_id = v_invite.firm_id AND user_id = auth.uid() AND status = 'active') THEN
    RAISE EXCEPTION 'You are already a member of this firm' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM chambers.firm_memberships
                 WHERE firm_id = v_invite.firm_id AND user_id = v_invite.invited_by
                   AND role = 'principal' AND status = 'active') THEN
    RAISE EXCEPTION 'This invitation is not available' USING ERRCODE = '22023';
  END IF;
  -- A returning member starts again: earlier matter access is not restored.
  UPDATE chambers.matter_assignments ma SET revoked_at = now(), revoked_by = v_invite.invited_by
  FROM chambers.firm_memberships fm
  WHERE ma.membership_id = fm.id AND fm.firm_id = v_invite.firm_id
    AND fm.user_id = auth.uid() AND ma.revoked_at IS NULL;
  INSERT INTO chambers.firm_memberships (firm_id, user_id, role, status, joined_at)
  VALUES (v_invite.firm_id, auth.uid(), v_invite.role, 'active', now())
  ON CONFLICT (firm_id, user_id) DO UPDATE SET role = excluded.role, status = 'active', joined_at = now();
  DELETE FROM chambers.firm_invitations WHERE id = v_invite.id;
  RETURN v_invite.firm_id;
END;
$function$;

CREATE OR REPLACE FUNCTION chambers.update_firm_member(p_firm_id uuid, p_membership_id uuid, p_role text, p_status text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER
SET search_path = chambers, pg_temp SET row_security = off
AS $function$
DECLARE
  v_member chambers.firm_memberships%ROWTYPE;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(p_firm_id::text));
  IF NOT chambers.is_firm_principal(p_firm_id) OR NOT chambers.firm_is_active(p_firm_id) THEN
    RAISE EXCEPTION 'Only a principal can manage staff' USING ERRCODE = '42501';
  END IF;
  IF (p_role IS NOT NULL AND p_role NOT IN ('principal', 'lawyer', 'clerk', 'administrator', 'accounts'))
     OR (p_status IS NOT NULL AND p_status NOT IN ('active', 'suspended', 'revoked')) THEN
    RAISE EXCEPTION 'Invalid role or status' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_member FROM chambers.firm_memberships WHERE id = p_membership_id AND firm_id = p_firm_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Member not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_member.role = 'principal' AND v_member.status = 'active'
     AND (coalesce(p_role, 'principal') <> 'principal' OR coalesce(p_status, 'active') <> 'active')
     AND (SELECT count(*) FROM chambers.firm_memberships WHERE firm_id = p_firm_id AND role = 'principal' AND status = 'active') <= 1 THEN
    RAISE EXCEPTION 'A firm must keep at least one active principal' USING ERRCODE = '22023';
  END IF;
  UPDATE chambers.firm_memberships SET role = coalesce(p_role, role), status = coalesce(p_status, status)
  WHERE id = p_membership_id;
  IF p_status = 'revoked' THEN
    UPDATE chambers.matter_assignments SET revoked_at = now(), revoked_by = auth.uid()
    WHERE firm_id = p_firm_id AND membership_id = p_membership_id AND revoked_at IS NULL;
  END IF;
  -- Drop invitations to this person, and any they issued if they are no longer an active principal.
  DELETE FROM chambers.firm_invitations i
  USING chambers.firm_memberships fm
  LEFT JOIN auth.users u ON u.id = fm.user_id
  WHERE fm.id = p_membership_id AND i.firm_id = p_firm_id AND (
    i.email = lower(u.email)
    OR (i.invited_by = fm.user_id AND (fm.role <> 'principal' OR fm.status <> 'active'))
  );
  RETURN p_membership_id;
END;
$function$;

CREATE OR REPLACE FUNCTION chambers.set_matter_access(p_firm_id uuid, p_matter_id uuid, p_membership_id uuid, p_access_level text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = chambers, pg_temp SET row_security = off
AS $function$
DECLARE
  v_actor uuid;
  v_role text;
  v_lead uuid;
BEGIN
  SELECT id INTO v_actor FROM chambers.firm_memberships
  WHERE firm_id = p_firm_id AND user_id = auth.uid() AND status = 'active';
  SELECT lead_membership_id INTO v_lead FROM chambers.matters WHERE id = p_matter_id AND firm_id = p_firm_id;
  IF v_actor IS NULL OR v_lead IS NULL OR NOT chambers.has_matter_access(p_matter_id, 'manage') THEN
    RAISE EXCEPTION 'You are not authorised to manage access to this matter' USING ERRCODE = '42501';
  END IF;
  SELECT role INTO v_role FROM chambers.firm_memberships
  WHERE id = p_membership_id AND firm_id = p_firm_id AND status = 'active';
  IF v_role IS NULL THEN
    RAISE EXCEPTION 'Choose an active member of this firm' USING ERRCODE = '22023';
  END IF;

  IF p_access_level IS NULL THEN
    IF p_membership_id = v_lead THEN
      RAISE EXCEPTION 'The lead lawyer cannot be removed from the matter' USING ERRCODE = '22023';
    END IF;
    UPDATE chambers.matter_assignments SET revoked_at = now(), revoked_by = auth.uid()
    WHERE matter_id = p_matter_id AND membership_id = p_membership_id AND revoked_at IS NULL;
  ELSE
    IF p_access_level NOT IN ('read', 'work', 'manage') THEN
      RAISE EXCEPTION 'Invalid access level' USING ERRCODE = '22023';
    END IF;
    IF p_membership_id = v_lead AND p_access_level <> 'manage' THEN
      RAISE EXCEPTION 'The lead lawyer keeps manage access' USING ERRCODE = '22023';
    END IF;
    INSERT INTO chambers.matter_assignments (firm_id, matter_id, membership_id, assignment_role, access_level, assigned_by)
    VALUES (p_firm_id, p_matter_id, p_membership_id,
      CASE v_role WHEN 'lawyer' THEN 'lawyer' WHEN 'principal' THEN 'lawyer' WHEN 'clerk' THEN 'clerk'
                  WHEN 'administrator' THEN 'administrator' ELSE 'observer' END,
      p_access_level, auth.uid())
    ON CONFLICT (matter_id, membership_id) DO UPDATE
      SET access_level = excluded.access_level, assigned_by = excluded.assigned_by, assigned_at = now(),
          revoked_at = NULL, revoked_by = NULL, revocation_reason = NULL;
  END IF;

  INSERT INTO chambers.matter_activity (firm_id, matter_id, actor_membership_id, actor_user_id, action, summary, metadata)
  VALUES (p_firm_id, p_matter_id, v_actor, auth.uid(), 'matter.access_changed',
    CASE WHEN p_access_level IS NULL THEN 'Staff access removed' ELSE 'Staff access updated' END,
    jsonb_build_object('membership_id', p_membership_id, 'access_level', p_access_level));
END;
$function$;

-- ---------------------------------------------------------------------------
-- Function privileges (Supabase also grants anon directly, so revoke it by name)
-- ---------------------------------------------------------------------------
DO $grants$
DECLARE r record;
BEGIN
  FOR r IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
           WHERE n.nspname = 'chambers' LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', r.sig);
  END LOOP;
END;
$grants$;
REVOKE ALL ON FUNCTION chambers.seed_default_matter_types(uuid) FROM authenticated;
GRANT EXECUTE ON FUNCTION chambers.firm_is_active(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION chambers.list_firm_members(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION chambers.invite_firm_member(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION chambers.cancel_invitation(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION chambers.list_my_invitations() TO authenticated;
GRANT EXECUTE ON FUNCTION chambers.accept_invitation(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION chambers.update_firm_member(uuid, uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION chambers.set_matter_access(uuid, uuid, uuid, text) TO authenticated;

COMMIT;
