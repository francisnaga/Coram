-- Coram (Chambers schema): Security, RBAC, audit integrity, and performance hardening.
-- Apply after migrations 001–004 on a disposable staging database first.
BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Enforce active firm status on core membership/role helper functions
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION chambers.is_firm_member(p_firm_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = chambers, pg_temp
SET row_security = off
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM chambers.firm_memberships fm
    JOIN chambers.firms f ON f.id = fm.firm_id
    WHERE fm.firm_id = p_firm_id
      AND fm.user_id = auth.uid()
      AND fm.status = 'active'
      AND f.status = 'active'
  );
$function$;

CREATE OR REPLACE FUNCTION chambers.is_firm_principal(p_firm_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = chambers, pg_temp
SET row_security = off
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM chambers.firm_memberships fm
    JOIN chambers.firms f ON f.id = fm.firm_id
    WHERE fm.firm_id = p_firm_id
      AND fm.user_id = auth.uid()
      AND fm.status = 'active'
      AND fm.role = 'principal'
      AND f.status = 'active'
  );
$function$;

CREATE OR REPLACE FUNCTION chambers.has_firm_role(p_firm_id uuid, p_roles text[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = chambers, pg_temp
SET row_security = off
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM chambers.firm_memberships fm
    JOIN chambers.firms f ON f.id = fm.firm_id
    WHERE fm.firm_id = p_firm_id
      AND fm.user_id = auth.uid()
      AND fm.status = 'active'
      AND fm.role = ANY(p_roles)
      AND f.status = 'active'
  );
$function$;

-- ---------------------------------------------------------------------------
-- 2. Validate firm timezone and add updated_at triggers on firms & clients
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION chambers.validate_and_touch_firm()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = chambers, pg_temp
SET row_security = off
AS $function$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = NEW.timezone) THEN
    RAISE EXCEPTION 'Timezone must be a valid IANA timezone name' USING ERRCODE = '22023';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS firms_validate_and_touch ON chambers.firms;
CREATE TRIGGER firms_validate_and_touch
  BEFORE INSERT OR UPDATE ON chambers.firms
  FOR EACH ROW EXECUTE FUNCTION chambers.validate_and_touch_firm();

CREATE OR REPLACE FUNCTION chambers.set_client_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS clients_set_updated_at ON chambers.clients;
CREATE TRIGGER clients_set_updated_at
  BEFORE UPDATE ON chambers.clients
  FOR EACH ROW EXECUTE FUNCTION chambers.set_client_updated_at();

-- ---------------------------------------------------------------------------
-- 3. Fix matter reference lpad truncation at >= 100,000 matters
-- ---------------------------------------------------------------------------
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
  v_seq text;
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

  v_seq := CASE
    WHEN v_next < 100000 THEN lpad(v_next::text, 5, '0')
    ELSE v_next::text
  END;

  NEW.reference := 'MAT-' || v_year::text || '-' || v_seq;
  RETURN NEW;
END;
$function$;

-- ---------------------------------------------------------------------------
-- 4. Revoke direct UPDATE on chambers.matters so all changes hit update_matter()
--    and write immutable matter_activity entries
-- ---------------------------------------------------------------------------
REVOKE UPDATE ON chambers.matters FROM anon, authenticated;
DROP POLICY IF EXISTS matters_update_managers ON chambers.matters;

-- ---------------------------------------------------------------------------
-- 5. Preserve original completed_by when editing an already-completed task
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION chambers.set_task_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  NEW.updated_at := now();
  IF NEW.status = 'completed' THEN
    NEW.completed_at := COALESCE(OLD.completed_at, NEW.completed_at, now());
    NEW.completed_by := COALESCE(OLD.completed_by, auth.uid());
  ELSE
    NEW.completed_at := NULL;
    NEW.completed_by := NULL;
  END IF;
  RETURN NEW;
END;
$function$;

-- ---------------------------------------------------------------------------
-- 6. Fix RBAC (allow lawyers with matter access to assign matter-linked work),
--    reopening triage metadata, FOR UPDATE lock in create_task, and active firm checks
-- ---------------------------------------------------------------------------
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
  SELECT fm.id, fm.role INTO v_creator_membership_id, v_creator_role
  FROM chambers.firm_memberships fm
  JOIN chambers.firms f ON f.id = fm.firm_id
  WHERE fm.firm_id = p_firm_id AND fm.user_id = v_user_id AND fm.status = 'active' AND f.status = 'active';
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
  IF v_assignee_id <> v_creator_membership_id AND p_matter_id IS NULL AND v_creator_role NOT IN ('principal', 'administrator') THEN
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
  v_existing_assignee_id uuid;
  v_new_matter_id uuid;
  v_assignee_id uuid;
  v_assignee_role text;
  v_actor_role text;
  v_previous_status text;
  v_new_status text;
BEGIN
  SELECT fm.id, fm.role INTO v_actor_membership_id, v_actor_role
  FROM chambers.firm_memberships fm
  JOIN chambers.firms f ON f.id = fm.firm_id
  WHERE fm.firm_id = p_firm_id AND fm.user_id = v_user_id AND fm.status = 'active' AND f.status = 'active';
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

  SELECT matter_id, status, assigned_to_membership_id
  INTO v_existing_matter_id, v_previous_status, v_existing_assignee_id
  FROM chambers.work_items
  WHERE id = p_work_item_id AND firm_id = p_firm_id
  FOR UPDATE;
  IF v_previous_status IS NULL THEN
    RAISE EXCEPTION 'Work item not found' USING ERRCODE = 'P0002';
  END IF;
  v_new_matter_id := COALESCE(p_matter_id, v_existing_matter_id);
  IF v_new_matter_id IS NOT NULL AND NOT chambers.has_matter_access(v_new_matter_id, 'work') THEN
    RAISE EXCEPTION 'You do not have work access to the selected matter' USING ERRCODE = '42501';
  END IF;

  v_assignee_id := p_assigned_to_membership_id;
  IF v_assignee_id IS NOT NULL THEN
    SELECT role INTO v_assignee_role FROM chambers.firm_memberships
    WHERE id = v_assignee_id AND firm_id = p_firm_id AND status = 'active';
    IF v_assignee_role IS NULL THEN
      RAISE EXCEPTION 'Assignee must be an active member of this firm' USING ERRCODE = '23503';
    END IF;
    IF v_assignee_id <> v_actor_membership_id AND v_new_matter_id IS NULL AND v_actor_role NOT IN ('principal', 'administrator') THEN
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
  ELSIF p_matter_id IS NOT NULL AND v_existing_assignee_id IS NOT NULL THEN
    -- Re-validate existing assignee when linking/changing the matter.
    SELECT role INTO v_assignee_role FROM chambers.firm_memberships
    WHERE id = v_existing_assignee_id AND firm_id = p_firm_id AND status = 'active';
    IF v_assignee_role IS NULL OR (v_assignee_role <> 'principal' AND NOT EXISTS (
      SELECT 1 FROM chambers.matter_assignments ma
      WHERE ma.matter_id = v_new_matter_id
        AND ma.firm_id = p_firm_id
        AND ma.membership_id = v_existing_assignee_id
        AND ma.revoked_at IS NULL
    )) THEN
      RAISE EXCEPTION 'Assignee must have active access to the linked matter' USING ERRCODE = '42501';
    END IF;
  END IF;

  UPDATE chambers.work_items SET
    matter_id = v_new_matter_id,
    status = COALESCE(p_status, status),
    priority = COALESCE(p_priority, priority),
    assigned_to_membership_id = COALESCE(v_assignee_id, assigned_to_membership_id),
    triage_note = COALESCE(NULLIF(btrim(p_triage_note), ''), triage_note),
    triaged_at = CASE
      WHEN p_status IN ('triaged', 'dismissed') THEN COALESCE(triaged_at, now())
      WHEN p_status IN ('new', 'in_review', 'waiting') THEN NULL
      ELSE triaged_at
    END,
    triaged_by_membership_id = CASE
      WHEN p_status IN ('triaged', 'dismissed') THEN v_actor_membership_id
      WHEN p_status IN ('new', 'in_review', 'waiting') THEN NULL
      ELSE triaged_by_membership_id
    END
  WHERE id = p_work_item_id AND firm_id = p_firm_id
  RETURNING status INTO v_new_status;

  INSERT INTO chambers.work_item_activity (
    firm_id, work_item_id, actor_membership_id, actor_user_id, action, summary, metadata
  ) VALUES (
    p_firm_id, p_work_item_id, v_actor_membership_id, v_user_id, 'work_item.updated',
    'Work item updated', jsonb_build_object('previous_status', v_previous_status, 'new_status', v_new_status)
  );
  RETURN p_work_item_id;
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
BEGIN
  SELECT fm.id, fm.role INTO v_creator_membership_id, v_creator_role
  FROM chambers.firm_memberships fm
  JOIN chambers.firms f ON f.id = fm.firm_id
  WHERE fm.firm_id = p_firm_id AND fm.user_id = v_user_id AND fm.status = 'active' AND f.status = 'active';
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

  -- Lock source work item before reading matter_id to avoid double-conversion races.
  IF p_source_work_item_id IS NOT NULL THEN
    SELECT COALESCE(v_matter_id, wi.matter_id) INTO v_matter_id
    FROM chambers.work_items wi
    WHERE wi.id = p_source_work_item_id AND wi.firm_id = p_firm_id
      AND wi.status NOT IN ('triaged', 'dismissed')
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Work item is unavailable or already triaged' USING ERRCODE = '23505';
    END IF;
    IF v_matter_id IS NOT NULL AND NOT chambers.has_matter_access(v_matter_id, 'work') THEN
      RAISE EXCEPTION 'You do not have work access to the source matter' USING ERRCODE = '42501';
    END IF;
  END IF;

  v_assignee_id := COALESCE(p_assigned_to_membership_id, v_creator_membership_id);
  SELECT role INTO v_assignee_role FROM chambers.firm_memberships
  WHERE id = v_assignee_id AND firm_id = p_firm_id AND status = 'active';
  IF v_assignee_role IS NULL THEN
    RAISE EXCEPTION 'Assignee must be an active member of this firm' USING ERRCODE = '23503';
  END IF;
  IF v_assignee_id <> v_creator_membership_id AND v_matter_id IS NULL AND v_creator_role NOT IN ('principal', 'administrator') THEN
    RAISE EXCEPTION 'Only a principal or administrator can assign an unlinked task to another member' USING ERRCODE = '42501';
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
  SELECT fm.id, fm.role INTO v_actor_membership_id, v_actor_role
  FROM chambers.firm_memberships fm
  JOIN chambers.firms f ON f.id = fm.firm_id
  WHERE fm.firm_id = p_firm_id AND fm.user_id = v_user_id AND fm.status = 'active' AND f.status = 'active';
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
  FROM chambers.tasks WHERE id = p_task_id AND firm_id = p_firm_id FOR UPDATE;
  IF v_previous_status IS NULL THEN
    RAISE EXCEPTION 'Task not found' USING ERRCODE = 'P0002';
  END IF;

  IF p_assigned_to_membership_id IS NOT NULL THEN
    SELECT role INTO v_assignee_role FROM chambers.firm_memberships
    WHERE id = p_assigned_to_membership_id AND firm_id = p_firm_id AND status = 'active';
    IF v_assignee_role IS NULL THEN
      RAISE EXCEPTION 'Assignee must be an active member of this firm' USING ERRCODE = '23503';
    END IF;
    IF p_assigned_to_membership_id <> v_actor_membership_id AND v_matter_id IS NULL AND v_actor_role NOT IN ('principal', 'administrator') THEN
      RAISE EXCEPTION 'Only a principal or administrator can reassign an unlinked task' USING ERRCODE = '42501';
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
    due_at = COALESCE(p_due_at, due_at),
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
  SELECT fm.id, fm.role, f.timezone INTO v_creator_membership_id, v_creator_role, v_firm_timezone
  FROM chambers.firm_memberships fm
  JOIN chambers.firms f ON f.id = fm.firm_id
  WHERE fm.firm_id = p_firm_id AND fm.user_id = v_user_id AND fm.status = 'active' AND f.status = 'active';
  IF v_user_id IS NULL OR v_creator_membership_id IS NULL THEN
    RAISE EXCEPTION 'An active firm membership is required' USING ERRCODE = '42501';
  END IF;
  IF coalesce(p_event_type, '') NOT IN ('hearing', 'filing_deadline', 'appointment', 'meeting', 'follow_up', 'other') THEN
    RAISE EXCEPTION 'Invalid diary event type' USING ERRCODE = '22023';
  END IF;
  IF char_length(btrim(coalesce(p_title, ''))) NOT BETWEEN 3 AND 180 THEN
    RAISE EXCEPTION 'Event title must be between 3 and 180 characters' USING ERRCODE = '22023';
  END IF;
  IF p_starts_at IS NULL THEN
    RAISE EXCEPTION 'Event start time is required' USING ERRCODE = '22023';
  END IF;
  IF p_ends_at IS NOT NULL AND p_ends_at < p_starts_at THEN
    RAISE EXCEPTION 'Event end must not be before the start' USING ERRCODE = '22023';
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
  IF v_assignee_id <> v_creator_membership_id AND p_matter_id IS NULL AND v_creator_role NOT IN ('principal', 'administrator') THEN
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

-- ---------------------------------------------------------------------------
-- 7. Fix diary audit log reporting stale source_note/source_reference on clear
-- ---------------------------------------------------------------------------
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
  v_new_source_note text;
  v_new_source_reference text;
  v_new_verification text;
  v_reset_verification boolean := false;
BEGIN
  SELECT fm.id INTO v_actor_membership_id
  FROM chambers.firm_memberships fm
  JOIN chambers.firms f ON f.id = fm.firm_id
  WHERE fm.firm_id = p_firm_id AND fm.user_id = v_user_id AND fm.status = 'active' AND f.status = 'active';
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

  v_new_source_reference := CASE WHEN p_source_reference IS NULL THEN v_event.source_reference ELSE nullif(btrim(p_source_reference), '') END;
  v_new_source_note := CASE WHEN p_source_note IS NULL THEN v_event.source_note ELSE nullif(btrim(p_source_note), '') END;

  IF v_event.event_type IN ('hearing', 'filing_deadline') AND char_length(coalesce(v_new_source_note, '')) < 3 THEN
    RAISE EXCEPTION 'A source note is required for hearings and filing deadlines' USING ERRCODE = '22023';
  END IF;

  v_reset_verification := v_event.verification_status IN ('verified', 'disputed') AND (
    v_new_start IS DISTINCT FROM v_event.starts_at
    OR v_new_end IS DISTINCT FROM v_event.ends_at
    OR coalesce(p_all_day, v_event.all_day) IS DISTINCT FROM v_event.all_day
    OR v_new_source_note IS DISTINCT FROM v_event.source_note
    OR v_new_source_reference IS DISTINCT FROM v_event.source_reference
  );
  v_new_verification := CASE WHEN v_reset_verification THEN 'unverified' ELSE v_event.verification_status END;

  UPDATE chambers.diary_events SET
    title = coalesce(nullif(btrim(p_title), ''), title),
    description = CASE WHEN p_description IS NULL THEN description ELSE nullif(btrim(p_description), '') END,
    starts_at = v_new_start,
    ends_at = v_new_end,
    all_day = coalesce(p_all_day, all_day),
    location = CASE WHEN p_location IS NULL THEN location ELSE nullif(btrim(p_location), '') END,
    source_reference = v_new_source_reference,
    source_note = v_new_source_note,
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
      'new_source_note', v_new_source_note,
      'previous_source_reference', v_event.source_reference,
      'new_source_reference', v_new_source_reference,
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

-- ---------------------------------------------------------------------------
-- 8. Staff directory helper (active firm members only, minimal safe fields)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION chambers.get_firm_member_profiles(p_firm_id uuid)
RETURNS TABLE (
  id uuid,
  firm_id uuid,
  user_id uuid,
  role text,
  status text,
  joined_at timestamptz,
  email text,
  full_name text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = chambers, pg_temp
SET row_security = off
AS $function$
BEGIN
  IF NOT chambers.is_firm_member(p_firm_id) THEN
    RAISE EXCEPTION 'You do not have access to this firm' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    fm.id,
    fm.firm_id,
    fm.user_id,
    fm.role,
    fm.status,
    fm.joined_at,
    NULL::text AS email,
    NULL::text AS full_name
  FROM chambers.firm_memberships fm
  WHERE fm.firm_id = p_firm_id
  ORDER BY fm.created_at ASC;
END;
$function$;

-- ---------------------------------------------------------------------------
-- 9. Performance indexes (add missing client lookup index, drop redundant index)
-- ---------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS matter_parties_firm_client_idx
  ON chambers.matter_parties (firm_id, client_id)
  WHERE client_id IS NOT NULL;

DROP INDEX IF EXISTS chambers.matters_firm_reference_idx;

-- ---------------------------------------------------------------------------
-- 10. Explicit function execution permissions
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION chambers.is_firm_member(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION chambers.is_firm_principal(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION chambers.has_firm_role(uuid, text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION chambers.validate_and_touch_firm() FROM PUBLIC;
REVOKE ALL ON FUNCTION chambers.set_client_updated_at() FROM PUBLIC;
REVOKE ALL ON FUNCTION chambers.assign_matter_reference() FROM PUBLIC;
REVOKE ALL ON FUNCTION chambers.set_task_updated_at() FROM PUBLIC;
REVOKE ALL ON FUNCTION chambers.create_work_item(uuid, text, text, text, text, uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION chambers.update_work_item(uuid, uuid, text, text, uuid, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION chambers.create_task(uuid, text, text, text, uuid, timestamptz, uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION chambers.update_task(uuid, uuid, text, text, text, text, timestamptz, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION chambers.create_diary_event(uuid, text, text, text, timestamptz, timestamptz, boolean, text, text, text, text, text, uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION chambers.update_diary_event(uuid, uuid, text, text, text, timestamptz, timestamptz, boolean, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION chambers.get_firm_member_profiles(uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION chambers.is_firm_member(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION chambers.is_firm_principal(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION chambers.has_firm_role(uuid, text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION chambers.create_work_item(uuid, text, text, text, text, uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION chambers.update_work_item(uuid, uuid, text, text, uuid, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION chambers.create_task(uuid, text, text, text, uuid, timestamptz, uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION chambers.update_task(uuid, uuid, text, text, text, text, timestamptz, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION chambers.create_diary_event(uuid, text, text, text, timestamptz, timestamptz, boolean, text, text, text, text, text, uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION chambers.update_diary_event(uuid, uuid, text, text, text, timestamptz, timestamptz, boolean, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION chambers.get_firm_member_profiles(uuid) TO authenticated;

COMMIT;
