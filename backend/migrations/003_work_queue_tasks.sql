-- Chambers OS: Work Queue and task management
-- Requires migrations 001_firm_foundation.sql and 002_matter_management.sql.
-- Apply only in a disposable staging project until RLS and workflow tests pass.
BEGIN;

DO $preflight$
BEGIN
  IF to_regclass('chambers.firms') IS NULL
     OR to_regclass('chambers.firm_memberships') IS NULL
     OR to_regclass('chambers.matters') IS NULL THEN
    RAISE EXCEPTION 'Apply migrations 001 and 002 before 003_work_queue_tasks.sql.';
  END IF;
END;
$preflight$;

CREATE TABLE chambers.work_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES chambers.firms(id) ON DELETE RESTRICT,
  matter_id uuid,
  source_type text NOT NULL CHECK (source_type IN ('new_client_request', 'court_notice', 'client_instruction', 'incoming_document', 'email', 'approval_request', 'other')),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 3 AND 180),
  description text,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'in_review', 'waiting', 'triaged', 'dismissed')),
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  assigned_to_membership_id uuid,
  created_by_membership_id uuid NOT NULL,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  received_at timestamptz NOT NULL DEFAULT now(),
  triaged_at timestamptz,
  triaged_by_membership_id uuid,
  triage_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, firm_id),
  FOREIGN KEY (matter_id, firm_id) REFERENCES chambers.matters(id, firm_id) ON DELETE RESTRICT,
  FOREIGN KEY (assigned_to_membership_id, firm_id) REFERENCES chambers.firm_memberships(id, firm_id) ON DELETE RESTRICT,
  FOREIGN KEY (created_by_membership_id, firm_id) REFERENCES chambers.firm_memberships(id, firm_id) ON DELETE RESTRICT,
  FOREIGN KEY (triaged_by_membership_id, firm_id) REFERENCES chambers.firm_memberships(id, firm_id) ON DELETE RESTRICT
);

CREATE TABLE chambers.tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES chambers.firms(id) ON DELETE RESTRICT,
  matter_id uuid,
  source_work_item_id uuid,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 3 AND 180),
  description text,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'blocked', 'completed', 'cancelled')),
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  assigned_to_membership_id uuid NOT NULL,
  created_by_membership_id uuid NOT NULL,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  due_at timestamptz,
  completed_at timestamptz,
  completed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, firm_id),
  FOREIGN KEY (matter_id, firm_id) REFERENCES chambers.matters(id, firm_id) ON DELETE RESTRICT,
  FOREIGN KEY (source_work_item_id, firm_id) REFERENCES chambers.work_items(id, firm_id) ON DELETE RESTRICT,
  FOREIGN KEY (assigned_to_membership_id, firm_id) REFERENCES chambers.firm_memberships(id, firm_id) ON DELETE RESTRICT,
  FOREIGN KEY (created_by_membership_id, firm_id) REFERENCES chambers.firm_memberships(id, firm_id) ON DELETE RESTRICT
);

CREATE INDEX work_items_firm_status_received_idx
  ON chambers.work_items (firm_id, status, received_at DESC);
CREATE INDEX work_items_firm_assignee_status_idx
  ON chambers.work_items (firm_id, assigned_to_membership_id, status);
CREATE INDEX work_items_firm_matter_idx
  ON chambers.work_items (firm_id, matter_id);
CREATE INDEX tasks_firm_status_due_idx
  ON chambers.tasks (firm_id, status, due_at);
CREATE INDEX tasks_firm_assignee_status_idx
  ON chambers.tasks (firm_id, assigned_to_membership_id, status);
CREATE INDEX tasks_firm_matter_idx
  ON chambers.tasks (firm_id, matter_id);
CREATE UNIQUE INDEX tasks_source_work_item_unique_idx
  ON chambers.tasks (firm_id, source_work_item_id) WHERE source_work_item_id IS NOT NULL;

CREATE TABLE chambers.work_item_activity (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES chambers.firms(id) ON DELETE RESTRICT,
  work_item_id uuid NOT NULL,
  actor_membership_id uuid,
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  action text NOT NULL CHECK (char_length(btrim(action)) BETWEEN 2 AND 60),
  summary text NOT NULL CHECK (char_length(btrim(summary)) BETWEEN 2 AND 240),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (work_item_id, firm_id) REFERENCES chambers.work_items(id, firm_id) ON DELETE RESTRICT,
  FOREIGN KEY (actor_membership_id, firm_id) REFERENCES chambers.firm_memberships(id, firm_id) ON DELETE RESTRICT
);

CREATE TABLE chambers.task_activity (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES chambers.firms(id) ON DELETE RESTRICT,
  task_id uuid NOT NULL,
  actor_membership_id uuid,
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  action text NOT NULL CHECK (char_length(btrim(action)) BETWEEN 2 AND 60),
  summary text NOT NULL CHECK (char_length(btrim(summary)) BETWEEN 2 AND 240),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (task_id, firm_id) REFERENCES chambers.tasks(id, firm_id) ON DELETE RESTRICT,
  FOREIGN KEY (actor_membership_id, firm_id) REFERENCES chambers.firm_memberships(id, firm_id) ON DELETE RESTRICT
);

CREATE INDEX work_item_activity_item_created_idx
  ON chambers.work_item_activity (firm_id, work_item_id, created_at DESC);
CREATE INDEX task_activity_item_created_idx
  ON chambers.task_activity (firm_id, task_id, created_at DESC);

CREATE OR REPLACE FUNCTION chambers.has_work_item_access(p_work_item_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = chambers, pg_temp
SET row_security = off
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM chambers.work_items wi
    JOIN chambers.firm_memberships fm
      ON fm.firm_id = wi.firm_id
     AND fm.user_id = auth.uid()
     AND fm.status = 'active'
    WHERE wi.id = p_work_item_id
      AND (
        fm.role = 'principal'
        OR (
          wi.matter_id IS NULL
          AND (
            fm.role = 'administrator'
            OR wi.created_by_membership_id = fm.id
            OR wi.assigned_to_membership_id = fm.id
          )
        )
        OR (wi.matter_id IS NOT NULL AND chambers.has_matter_access(wi.matter_id, 'read'))
      )
  );
$function$;

CREATE OR REPLACE FUNCTION chambers.can_update_work_item(p_work_item_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = chambers, pg_temp
SET row_security = off
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM chambers.work_items wi
    JOIN chambers.firm_memberships fm
      ON fm.firm_id = wi.firm_id
     AND fm.user_id = auth.uid()
     AND fm.status = 'active'
    WHERE wi.id = p_work_item_id
      AND (
        fm.role = 'principal'
        OR (
          wi.matter_id IS NULL
          AND (
            fm.role = 'administrator'
            OR wi.created_by_membership_id = fm.id
            OR wi.assigned_to_membership_id = fm.id
          )
        )
        OR (wi.matter_id IS NOT NULL AND chambers.has_matter_access(wi.matter_id, 'work'))
      )
  );
$function$;

CREATE OR REPLACE FUNCTION chambers.has_task_access(p_task_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = chambers, pg_temp
SET row_security = off
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM chambers.tasks t
    JOIN chambers.firm_memberships fm
      ON fm.firm_id = t.firm_id
     AND fm.user_id = auth.uid()
     AND fm.status = 'active'
    WHERE t.id = p_task_id
      AND (
        fm.role = 'principal'
        OR (
          t.matter_id IS NULL
          AND (
            fm.role = 'administrator'
            OR t.created_by_membership_id = fm.id
            OR t.assigned_to_membership_id = fm.id
          )
        )
        OR (t.matter_id IS NOT NULL AND chambers.has_matter_access(t.matter_id, 'read'))
      )
  );
$function$;

CREATE OR REPLACE FUNCTION chambers.can_update_task(p_task_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = chambers, pg_temp
SET row_security = off
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM chambers.tasks t
    JOIN chambers.firm_memberships fm
      ON fm.firm_id = t.firm_id
     AND fm.user_id = auth.uid()
     AND fm.status = 'active'
    WHERE t.id = p_task_id
      AND (
        fm.role = 'principal'
        OR (
          t.matter_id IS NULL
          AND (
            fm.role = 'administrator'
            OR t.created_by_membership_id = fm.id
            OR t.assigned_to_membership_id = fm.id
          )
        )
        OR (t.matter_id IS NOT NULL AND chambers.has_matter_access(t.matter_id, 'work'))
      )
  );
$function$;

CREATE OR REPLACE FUNCTION chambers.set_work_item_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  NEW.updated_at := now();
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
    NEW.completed_at := COALESCE(NEW.completed_at, now());
    NEW.completed_by := auth.uid();
  ELSE
    NEW.completed_at := NULL;
    NEW.completed_by := NULL;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER work_items_set_updated_at
  BEFORE UPDATE ON chambers.work_items
  FOR EACH ROW EXECUTE FUNCTION chambers.set_work_item_updated_at();
CREATE TRIGGER tasks_set_updated_at
  BEFORE UPDATE ON chambers.tasks
  FOR EACH ROW EXECUTE FUNCTION chambers.set_task_updated_at();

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
  IF v_assignee_id <> v_creator_membership_id AND v_creator_role NOT IN ('principal', 'administrator') THEN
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

  v_assignee_id := p_assigned_to_membership_id;
  IF v_assignee_id IS NOT NULL THEN
    SELECT role INTO v_assignee_role FROM chambers.firm_memberships
    WHERE id = v_assignee_id AND firm_id = p_firm_id AND status = 'active';
    IF v_assignee_role IS NULL THEN
      RAISE EXCEPTION 'Assignee must be an active member of this firm' USING ERRCODE = '23503';
    END IF;
    IF v_assignee_id <> v_actor_membership_id AND v_actor_role NOT IN ('principal', 'administrator') THEN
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
    triaged_at = CASE WHEN p_status IN ('triaged', 'dismissed') THEN COALESCE(triaged_at, now()) ELSE triaged_at END,
    triaged_by_membership_id = CASE WHEN p_status IN ('triaged', 'dismissed') THEN v_actor_membership_id ELSE triaged_by_membership_id END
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

  v_assignee_id := COALESCE(p_assigned_to_membership_id, v_creator_membership_id);
  SELECT role INTO v_assignee_role FROM chambers.firm_memberships
  WHERE id = v_assignee_id AND firm_id = p_firm_id AND status = 'active';
  IF v_assignee_role IS NULL THEN
    RAISE EXCEPTION 'Assignee must be an active member of this firm' USING ERRCODE = '23503';
  END IF;
  IF v_assignee_id <> v_creator_membership_id AND v_creator_role NOT IN ('principal', 'administrator') THEN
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
    IF p_assigned_to_membership_id <> v_actor_membership_id AND v_actor_role NOT IN ('principal', 'administrator') THEN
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

ALTER TABLE chambers.work_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE chambers.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE chambers.work_item_activity ENABLE ROW LEVEL SECURITY;
ALTER TABLE chambers.task_activity ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS work_items_select_accessible ON chambers.work_items;
CREATE POLICY work_items_select_accessible ON chambers.work_items
  FOR SELECT TO authenticated USING (chambers.has_work_item_access(id));
DROP POLICY IF EXISTS work_items_update_authorised ON chambers.work_items;
CREATE POLICY work_items_update_authorised ON chambers.work_items
  FOR UPDATE TO authenticated
  USING (chambers.can_update_work_item(id))
  WITH CHECK (chambers.can_update_work_item(id));

DROP POLICY IF EXISTS tasks_select_accessible ON chambers.tasks;
CREATE POLICY tasks_select_accessible ON chambers.tasks
  FOR SELECT TO authenticated USING (chambers.has_task_access(id));
DROP POLICY IF EXISTS tasks_update_authorised ON chambers.tasks;
CREATE POLICY tasks_update_authorised ON chambers.tasks
  FOR UPDATE TO authenticated
  USING (chambers.can_update_task(id))
  WITH CHECK (chambers.can_update_task(id));

DROP POLICY IF EXISTS work_item_activity_select_accessible ON chambers.work_item_activity;
CREATE POLICY work_item_activity_select_accessible ON chambers.work_item_activity
  FOR SELECT TO authenticated USING (chambers.has_work_item_access(work_item_id));
DROP POLICY IF EXISTS task_activity_select_accessible ON chambers.task_activity;
CREATE POLICY task_activity_select_accessible ON chambers.task_activity
  FOR SELECT TO authenticated USING (chambers.has_task_access(task_id));

REVOKE ALL ON chambers.work_items FROM anon, authenticated;
REVOKE ALL ON chambers.tasks FROM anon, authenticated;
REVOKE ALL ON chambers.work_item_activity FROM anon, authenticated;
REVOKE ALL ON chambers.task_activity FROM anon, authenticated;
GRANT SELECT ON chambers.work_items TO authenticated;
GRANT SELECT ON chambers.tasks TO authenticated;
GRANT SELECT ON chambers.work_item_activity TO authenticated;
GRANT SELECT ON chambers.task_activity TO authenticated;

REVOKE ALL ON FUNCTION chambers.has_work_item_access(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION chambers.can_update_work_item(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION chambers.has_task_access(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION chambers.can_update_task(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION chambers.create_work_item(uuid, text, text, text, text, uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION chambers.update_work_item(uuid, uuid, text, text, uuid, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION chambers.create_task(uuid, text, text, text, uuid, timestamptz, uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION chambers.update_task(uuid, uuid, text, text, text, text, timestamptz, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION chambers.has_work_item_access(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION chambers.can_update_work_item(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION chambers.has_task_access(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION chambers.can_update_task(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION chambers.create_work_item(uuid, text, text, text, text, uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION chambers.update_work_item(uuid, uuid, text, text, uuid, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION chambers.create_task(uuid, text, text, text, uuid, timestamptz, uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION chambers.update_task(uuid, uuid, text, text, text, text, timestamptz, uuid) TO authenticated;


-- Trigger-only SECURITY DEFINER functions are not callable through the Data API.
REVOKE ALL ON FUNCTION chambers.set_work_item_updated_at() FROM PUBLIC;
REVOKE ALL ON FUNCTION chambers.set_task_updated_at() FROM PUBLIC;

COMMIT;
