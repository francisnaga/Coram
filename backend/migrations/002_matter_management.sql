-- Chambers OS: firm-scoped matter management
-- Requires 001_firm_foundation.sql.
-- Apply only to a disposable staging Supabase project before any production rollout.
BEGIN;

DO $preflight$
BEGIN
  IF to_regclass('chambers.firms') IS NULL
     OR to_regclass('chambers.firm_memberships') IS NULL
     OR to_regclass('chambers.clients') IS NULL THEN
    RAISE EXCEPTION 'Apply 001_firm_foundation.sql before 002_matter_management.sql.';
  END IF;
  IF EXISTS (SELECT 1 FROM chambers.clients WHERE firm_id IS NULL) THEN
    RAISE EXCEPTION 'Cannot enable matter management while legacy clients have no firm_id.';
  END IF;
END;
$preflight$;

DO $constraints$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='chambers.clients'::regclass AND conname='clients_id_firm_id_unique') THEN
    ALTER TABLE chambers.clients ADD CONSTRAINT clients_id_firm_id_unique UNIQUE (id, firm_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='chambers.firm_memberships'::regclass AND conname='firm_memberships_id_firm_id_unique') THEN
    ALTER TABLE chambers.firm_memberships ADD CONSTRAINT firm_memberships_id_firm_id_unique UNIQUE (id, firm_id);
  END IF;
END;
$constraints$;

CREATE TABLE chambers.matter_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES chambers.firms(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 80),
  slug text NOT NULL CHECK (slug ~ '^[a-z0-9_]+$'),
  description text,
  is_system boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 100,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (firm_id, slug),
  UNIQUE (id, firm_id)
);

CREATE TABLE chambers.matter_reference_counters (
  firm_id uuid NOT NULL REFERENCES chambers.firms(id) ON DELETE RESTRICT,
  reference_year integer NOT NULL CHECK (reference_year BETWEEN 2000 AND 9999),
  last_value bigint NOT NULL DEFAULT 0 CHECK (last_value >= 0),
  PRIMARY KEY (firm_id, reference_year)
);

CREATE TABLE chambers.matters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES chambers.firms(id) ON DELETE RESTRICT,
  reference text NOT NULL,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 3 AND 180),
  matter_type_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'on_hold', 'completed', 'archived')),
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  description text,
  opened_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  lead_membership_id uuid NOT NULL,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (firm_id, reference),
  UNIQUE (id, firm_id),
  FOREIGN KEY (matter_type_id, firm_id) REFERENCES chambers.matter_types(id, firm_id) ON DELETE RESTRICT,
  FOREIGN KEY (lead_membership_id, firm_id) REFERENCES chambers.firm_memberships(id, firm_id) ON DELETE RESTRICT
);

CREATE TABLE chambers.matter_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES chambers.firms(id) ON DELETE RESTRICT,
  matter_id uuid NOT NULL,
  membership_id uuid NOT NULL,
  assignment_role text NOT NULL CHECK (assignment_role IN ('lead', 'lawyer', 'clerk', 'administrator', 'observer')),
  access_level text NOT NULL DEFAULT 'work' CHECK (access_level IN ('read', 'work', 'manage')),
  assigned_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  revoked_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  revocation_reason text,
  UNIQUE (matter_id, membership_id),
  FOREIGN KEY (matter_id, firm_id) REFERENCES chambers.matters(id, firm_id) ON DELETE RESTRICT,
  FOREIGN KEY (membership_id, firm_id) REFERENCES chambers.firm_memberships(id, firm_id) ON DELETE RESTRICT
);

CREATE INDEX matter_assignments_membership_active_idx
  ON chambers.matter_assignments (membership_id, firm_id, matter_id) WHERE revoked_at IS NULL;

CREATE TABLE chambers.matter_parties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES chambers.firms(id) ON DELETE RESTRICT,
  matter_id uuid NOT NULL,
  client_id uuid,
  party_name text NOT NULL CHECK (char_length(btrim(party_name)) BETWEEN 2 AND 180),
  party_type text NOT NULL DEFAULT 'individual' CHECK (party_type IN ('individual', 'organisation', 'other')),
  relationship_role text NOT NULL CHECK (char_length(btrim(relationship_role)) BETWEEN 2 AND 60),
  is_primary boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (matter_id, firm_id) REFERENCES chambers.matters(id, firm_id) ON DELETE RESTRICT,
  FOREIGN KEY (client_id, firm_id) REFERENCES chambers.clients(id, firm_id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX matter_parties_unique_linked_client_idx
  ON chambers.matter_parties (matter_id, client_id) WHERE client_id IS NOT NULL;
CREATE INDEX matter_parties_matter_created_idx
  ON chambers.matter_parties (firm_id, matter_id, created_at);

CREATE TABLE chambers.matter_activity (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES chambers.firms(id) ON DELETE RESTRICT,
  matter_id uuid NOT NULL,
  actor_membership_id uuid,
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  action text NOT NULL CHECK (char_length(btrim(action)) BETWEEN 2 AND 60),
  summary text NOT NULL CHECK (char_length(btrim(summary)) BETWEEN 2 AND 240),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (matter_id, firm_id) REFERENCES chambers.matters(id, firm_id) ON DELETE RESTRICT,
  FOREIGN KEY (actor_membership_id, firm_id) REFERENCES chambers.firm_memberships(id, firm_id) ON DELETE RESTRICT
);

CREATE INDEX matters_firm_status_updated_idx
  ON chambers.matters (firm_id, status, updated_at DESC);
CREATE INDEX matters_firm_reference_idx
  ON chambers.matters (firm_id, reference);
CREATE INDEX matters_firm_title_search_idx
  ON chambers.matters USING gin (to_tsvector('simple', title || ' ' || reference));
CREATE INDEX matter_activity_matter_created_idx
  ON chambers.matter_activity (firm_id, matter_id, created_at DESC);

-- Seed default practice areas for existing firms and future firm workspaces.
CREATE OR REPLACE FUNCTION chambers.seed_default_matter_types(p_firm_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = chambers, pg_temp
SET row_security = off
AS $function$
  INSERT INTO chambers.matter_types (firm_id, name, slug, description, is_system, sort_order)
  VALUES
    (p_firm_id, 'Litigation', 'litigation', 'Court proceedings and contentious matters.', true, 10),
    (p_firm_id, 'Property and Land', 'property_land', 'Land, property, title and conveyancing matters.', true, 20),
    (p_firm_id, 'Petitions', 'petitions', 'Petitions, complaints and related representations.', true, 30),
    (p_firm_id, 'Agreements and Contracts', 'agreements_contracts', 'Drafting, reviewing and negotiating agreements.', true, 40),
    (p_firm_id, 'Probate and Estate', 'probate_estate', 'Probate, estate administration and succession matters.', true, 50),
    (p_firm_id, 'Consultation', 'consultation', 'Legal consultations and advisory instructions.', true, 60),
    (p_firm_id, 'Corporate and Commercial', 'corporate_commercial', 'Company, commercial and transactional work.', true, 70),
    (p_firm_id, 'Other', 'other', 'Other legal work not covered by the default categories.', true, 999)
  ON CONFLICT (firm_id, slug) DO NOTHING;
$function$;

CREATE OR REPLACE FUNCTION chambers.seed_matter_types_after_firm_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = chambers, pg_temp
SET row_security = off
AS $function$
BEGIN
  PERFORM chambers.seed_default_matter_types(NEW.id);
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS firms_seed_matter_types ON chambers.firms;
CREATE TRIGGER firms_seed_matter_types
  AFTER INSERT ON chambers.firms
  FOR EACH ROW EXECUTE FUNCTION chambers.seed_matter_types_after_firm_insert();

SELECT chambers.seed_default_matter_types(id) FROM chambers.firms WHERE status = 'active';

-- Matter references are issued atomically by PostgreSQL, never by browser code.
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

  NEW.reference := 'MAT-' || v_year::text || '-' || lpad(v_next::text, 5, '0');
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS matters_assign_reference ON chambers.matters;
CREATE TRIGGER matters_assign_reference
  BEFORE INSERT ON chambers.matters
  FOR EACH ROW EXECUTE FUNCTION chambers.assign_matter_reference();

CREATE OR REPLACE FUNCTION chambers.set_matter_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  IF NEW.status IN ('completed', 'archived') THEN
    NEW.closed_at := COALESCE(NEW.closed_at, now());
  ELSE
    NEW.closed_at := NULL;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS matters_set_updated_at ON chambers.matters;
CREATE TRIGGER matters_set_updated_at
  BEFORE UPDATE ON chambers.matters
  FOR EACH ROW EXECUTE FUNCTION chambers.set_matter_updated_at();

CREATE OR REPLACE FUNCTION chambers.has_firm_role(p_firm_id uuid, p_roles text[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = chambers, pg_temp
SET row_security = off
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM chambers.firm_memberships fm
    WHERE fm.firm_id = p_firm_id
      AND fm.user_id = auth.uid()
      AND fm.status = 'active'
      AND fm.role = ANY(p_roles)
  );
$function$;

CREATE OR REPLACE FUNCTION chambers.has_matter_access(p_matter_id uuid, p_min_access text DEFAULT 'read')
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = chambers, pg_temp
SET row_security = off
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM chambers.matters m
    JOIN chambers.firm_memberships fm
      ON fm.firm_id = m.firm_id
     AND fm.user_id = auth.uid()
     AND fm.status = 'active'
    WHERE m.id = p_matter_id
      AND (
        fm.role = 'principal'
        OR EXISTS (
          SELECT 1 FROM chambers.matter_assignments ma
          WHERE ma.matter_id = m.id
            AND ma.firm_id = m.firm_id
            AND ma.membership_id = fm.id
            AND ma.revoked_at IS NULL
            AND CASE p_min_access
              WHEN 'read' THEN ma.access_level IN ('read', 'work', 'manage')
              WHEN 'work' THEN ma.access_level IN ('work', 'manage')
              WHEN 'manage' THEN ma.access_level = 'manage'
              ELSE false
            END
        )
      )
  );
$function$;

CREATE OR REPLACE FUNCTION chambers.can_access_client(p_client_id uuid, p_firm_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = chambers, pg_temp
SET row_security = off
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM chambers.clients c
    WHERE c.id = p_client_id
      AND c.firm_id = p_firm_id
      AND chambers.is_firm_member(p_firm_id)
      AND (
        chambers.has_firm_role(p_firm_id, ARRAY['principal', 'administrator'])
        OR c.user_id = auth.uid()
        OR EXISTS (
          SELECT 1 FROM chambers.matter_parties mp
          WHERE mp.firm_id = p_firm_id
            AND mp.client_id = c.id
            AND chambers.has_matter_access(mp.matter_id, 'read')
        )
      )
  );
$function$;

CREATE OR REPLACE FUNCTION chambers.create_matter(
  p_firm_id uuid,
  p_title text,
  p_matter_type_id uuid,
  p_priority text DEFAULT 'normal',
  p_description text DEFAULT NULL,
  p_client_id uuid DEFAULT NULL,
  p_lead_membership_id uuid DEFAULT NULL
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
  v_lead_membership_id uuid;
  v_lead_role text;
  v_matter_id uuid;
  v_client_name text;
  v_reference text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;
  IF char_length(btrim(coalesce(p_title, ''))) NOT BETWEEN 3 AND 180 THEN
    RAISE EXCEPTION 'Matter title must be between 3 and 180 characters' USING ERRCODE = '22023';
  END IF;
  IF coalesce(p_priority, 'normal') NOT IN ('low', 'normal', 'high', 'urgent') THEN
    RAISE EXCEPTION 'Invalid matter priority' USING ERRCODE = '22023';
  END IF;

  SELECT id, role INTO v_creator_membership_id, v_creator_role
  FROM chambers.firm_memberships
  WHERE firm_id = p_firm_id AND user_id = v_user_id AND status = 'active';
  IF v_creator_membership_id IS NULL OR v_creator_role NOT IN ('principal', 'lawyer') THEN
    RAISE EXCEPTION 'You are not authorised to create a matter in this firm' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM chambers.matter_types mt
    WHERE mt.id = p_matter_type_id AND mt.firm_id = p_firm_id AND mt.is_active
  ) THEN
    RAISE EXCEPTION 'Matter type is not available in this firm' USING ERRCODE = '23503';
  END IF;

  v_lead_membership_id := COALESCE(p_lead_membership_id, v_creator_membership_id);
  SELECT role INTO v_lead_role
  FROM chambers.firm_memberships
  WHERE id = v_lead_membership_id AND firm_id = p_firm_id AND status = 'active';
  IF v_lead_role IS NULL OR v_lead_role NOT IN ('principal', 'lawyer') THEN
    RAISE EXCEPTION 'Lead lawyer must be an active principal or lawyer in this firm' USING ERRCODE = '22023';
  END IF;

  IF p_client_id IS NOT NULL THEN
    SELECT name INTO v_client_name FROM chambers.clients
    WHERE id = p_client_id AND firm_id = p_firm_id;
    IF v_client_name IS NULL OR NOT chambers.can_access_client(p_client_id, p_firm_id) THEN
      RAISE EXCEPTION 'Selected client is unavailable to this user in the active firm' USING ERRCODE = '42501';
    END IF;
  END IF;

  INSERT INTO chambers.matters (
    firm_id, title, matter_type_id, priority, description,
    lead_membership_id, created_by
  ) VALUES (
    p_firm_id, btrim(p_title), p_matter_type_id, coalesce(p_priority, 'normal'),
    NULLIF(btrim(coalesce(p_description, '')), ''), v_lead_membership_id, v_user_id
  ) RETURNING id, reference INTO v_matter_id, v_reference;

  IF v_creator_membership_id = v_lead_membership_id OR v_creator_role = 'lawyer' THEN
    INSERT INTO chambers.matter_assignments (
      firm_id, matter_id, membership_id, assignment_role, access_level, assigned_by
    ) VALUES (
      p_firm_id, v_matter_id, v_creator_membership_id,
      CASE WHEN v_creator_membership_id = v_lead_membership_id THEN 'lead' ELSE 'lawyer' END,
      'manage', v_user_id
    ) ON CONFLICT (matter_id, membership_id) DO NOTHING;
  END IF;

  IF v_lead_membership_id <> v_creator_membership_id THEN
    INSERT INTO chambers.matter_assignments (
      firm_id, matter_id, membership_id, assignment_role, access_level, assigned_by
    ) VALUES (p_firm_id, v_matter_id, v_lead_membership_id, 'lead', 'manage', v_user_id)
    ON CONFLICT (matter_id, membership_id) DO NOTHING;
  END IF;

  IF p_client_id IS NOT NULL THEN
    INSERT INTO chambers.matter_parties (
      firm_id, matter_id, client_id, party_name, party_type, relationship_role, is_primary, created_by
    ) VALUES (p_firm_id, v_matter_id, p_client_id, v_client_name, 'other', 'client', true, v_user_id);
  END IF;

  INSERT INTO chambers.matter_activity (
    firm_id, matter_id, actor_membership_id, actor_user_id, action, summary, metadata
  ) VALUES (
    p_firm_id, v_matter_id, v_creator_membership_id, v_user_id,
    'matter.created', 'Matter created', jsonb_build_object('reference', v_reference)
  );

  RETURN v_matter_id;
END;
$function$;

CREATE OR REPLACE FUNCTION chambers.create_matter_party(
  p_firm_id uuid,
  p_matter_id uuid,
  p_party_name text,
  p_relationship_role text,
  p_party_type text DEFAULT 'individual',
  p_client_id uuid DEFAULT NULL,
  p_is_primary boolean DEFAULT false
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
  v_party_id uuid;
BEGIN
  SELECT id INTO v_membership_id
  FROM chambers.firm_memberships
  WHERE firm_id = p_firm_id AND user_id = v_user_id AND status = 'active';
  IF v_membership_id IS NULL OR NOT chambers.has_matter_access(p_matter_id, 'manage') THEN
    RAISE EXCEPTION 'You are not authorised to add a party to this matter' USING ERRCODE = '42501';
  END IF;
  IF char_length(btrim(coalesce(p_party_name, ''))) NOT BETWEEN 2 AND 180 THEN
    RAISE EXCEPTION 'Party name must be between 2 and 180 characters' USING ERRCODE = '22023';
  END IF;
  IF char_length(btrim(coalesce(p_relationship_role, ''))) NOT BETWEEN 2 AND 60 THEN
    RAISE EXCEPTION 'Party role must be between 2 and 60 characters' USING ERRCODE = '22023';
  END IF;
  IF coalesce(p_party_type, 'individual') NOT IN ('individual', 'organisation', 'other') THEN
    RAISE EXCEPTION 'Invalid party type' USING ERRCODE = '22023';
  END IF;
  IF p_client_id IS NOT NULL AND (
    NOT EXISTS (SELECT 1 FROM chambers.clients c WHERE c.id = p_client_id AND c.firm_id = p_firm_id)
    OR NOT chambers.can_access_client(p_client_id, p_firm_id)
  ) THEN
    RAISE EXCEPTION 'Linked client is unavailable to this user in the active firm' USING ERRCODE = '42501';
  END IF;

  INSERT INTO chambers.matter_parties (
    firm_id, matter_id, client_id, party_name, party_type, relationship_role, is_primary, created_by
  ) VALUES (
    p_firm_id, p_matter_id, p_client_id, btrim(p_party_name), coalesce(p_party_type, 'individual'),
    btrim(p_relationship_role), coalesce(p_is_primary, false), v_user_id
  ) RETURNING id INTO v_party_id;

  INSERT INTO chambers.matter_activity (
    firm_id, matter_id, actor_membership_id, actor_user_id, action, summary
  ) VALUES (p_firm_id, p_matter_id, v_membership_id, v_user_id, 'matter.party_added', 'Matter party added');
  RETURN v_party_id;
END;
$function$;

CREATE OR REPLACE FUNCTION chambers.update_matter(
  p_firm_id uuid,
  p_matter_id uuid,
  p_title text DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_matter_type_id uuid DEFAULT NULL,
  p_status text DEFAULT NULL,
  p_priority text DEFAULT NULL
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
  v_previous_status text;
  v_new_status text;
BEGIN
  SELECT id INTO v_membership_id
  FROM chambers.firm_memberships
  WHERE firm_id = p_firm_id AND user_id = v_user_id AND status = 'active';
  IF v_membership_id IS NULL OR NOT chambers.has_matter_access(p_matter_id, 'manage') THEN
    RAISE EXCEPTION 'You are not authorised to update this matter' USING ERRCODE = '42501';
  END IF;
  IF p_title IS NOT NULL AND char_length(btrim(p_title)) NOT BETWEEN 3 AND 180 THEN
    RAISE EXCEPTION 'Matter title must be between 3 and 180 characters' USING ERRCODE = '22023';
  END IF;
  IF p_priority IS NOT NULL AND p_priority NOT IN ('low', 'normal', 'high', 'urgent') THEN
    RAISE EXCEPTION 'Invalid matter priority' USING ERRCODE = '22023';
  END IF;
  IF p_status IS NOT NULL AND p_status NOT IN ('open', 'on_hold', 'completed', 'archived') THEN
    RAISE EXCEPTION 'Invalid matter status' USING ERRCODE = '22023';
  END IF;
  IF p_matter_type_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM chambers.matter_types mt WHERE mt.id = p_matter_type_id AND mt.firm_id = p_firm_id AND mt.is_active
  ) THEN
    RAISE EXCEPTION 'Matter type is not available in this firm' USING ERRCODE = '23503';
  END IF;

  SELECT status INTO v_previous_status FROM chambers.matters WHERE id = p_matter_id AND firm_id = p_firm_id;
  IF v_previous_status IS NULL THEN
    RAISE EXCEPTION 'Matter not found' USING ERRCODE = 'P0002';
  END IF;

  UPDATE chambers.matters SET
    title = COALESCE(btrim(p_title), title),
    description = CASE WHEN p_description IS NULL THEN description ELSE NULLIF(btrim(p_description), '') END,
    matter_type_id = COALESCE(p_matter_type_id, matter_type_id),
    status = COALESCE(p_status, status),
    priority = COALESCE(p_priority, priority)
  WHERE id = p_matter_id AND firm_id = p_firm_id
  RETURNING status INTO v_new_status;

  INSERT INTO chambers.matter_activity (
    firm_id, matter_id, actor_membership_id, actor_user_id, action, summary, metadata
  ) VALUES (
    p_firm_id, p_matter_id, v_membership_id, v_user_id, 'matter.updated',
    'Matter details updated', jsonb_build_object('previous_status', v_previous_status, 'new_status', v_new_status)
  );
  RETURN p_matter_id;
END;
$function$;

-- Client records are visible only to principals/admins, their creator, or members
-- who can access a matter linked to that client.
DROP POLICY IF EXISTS "Users can manage their own clients" ON chambers.clients;
DROP POLICY IF EXISTS clients_select_firm_access ON chambers.clients;
DROP POLICY IF EXISTS clients_insert_firm_access ON chambers.clients;
DROP POLICY IF EXISTS clients_update_firm_access ON chambers.clients;
CREATE POLICY clients_select_firm_access ON chambers.clients
  FOR SELECT TO authenticated
  USING (chambers.can_access_client(id, firm_id));
CREATE POLICY clients_insert_firm_access ON chambers.clients
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND chambers.is_firm_member(firm_id)
    AND chambers.has_firm_role(firm_id, ARRAY['principal', 'lawyer', 'administrator'])
  );
CREATE POLICY clients_update_firm_access ON chambers.clients
  FOR UPDATE TO authenticated
  USING (
    chambers.can_access_client(id, firm_id)
    AND (user_id = auth.uid() OR chambers.has_firm_role(firm_id, ARRAY['principal', 'administrator']))
  )
  WITH CHECK (
    chambers.is_firm_member(firm_id)
    AND (user_id = auth.uid() OR chambers.has_firm_role(firm_id, ARRAY['principal', 'administrator']))
  );

ALTER TABLE chambers.matter_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE chambers.matter_reference_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE chambers.matters ENABLE ROW LEVEL SECURITY;
ALTER TABLE chambers.matter_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE chambers.matter_parties ENABLE ROW LEVEL SECURITY;
ALTER TABLE chambers.matter_activity ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS matter_types_select_firm_members ON chambers.matter_types;
CREATE POLICY matter_types_select_firm_members ON chambers.matter_types
  FOR SELECT TO authenticated USING (chambers.is_firm_member(firm_id) AND is_active);

DROP POLICY IF EXISTS matters_select_assigned ON chambers.matters;
DROP POLICY IF EXISTS matters_update_managers ON chambers.matters;
CREATE POLICY matters_select_assigned ON chambers.matters
  FOR SELECT TO authenticated USING (chambers.has_matter_access(id, 'read'));
CREATE POLICY matters_update_managers ON chambers.matters
  FOR UPDATE TO authenticated
  USING (chambers.has_matter_access(id, 'manage'))
  WITH CHECK (chambers.has_matter_access(id, 'manage'));

DROP POLICY IF EXISTS matter_assignments_select_accessible ON chambers.matter_assignments;
CREATE POLICY matter_assignments_select_accessible ON chambers.matter_assignments
  FOR SELECT TO authenticated USING (chambers.has_matter_access(matter_id, 'read'));

DROP POLICY IF EXISTS matter_parties_select_accessible ON chambers.matter_parties;
CREATE POLICY matter_parties_select_accessible ON chambers.matter_parties
  FOR SELECT TO authenticated USING (chambers.has_matter_access(matter_id, 'read'));

DROP POLICY IF EXISTS matter_activity_select_accessible ON chambers.matter_activity;
CREATE POLICY matter_activity_select_accessible ON chambers.matter_activity
  FOR SELECT TO authenticated USING (chambers.has_matter_access(matter_id, 'read'));

REVOKE ALL ON chambers.matter_reference_counters FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON chambers.matter_types FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON chambers.matter_assignments FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON chambers.matter_parties FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON chambers.matter_activity FROM anon, authenticated;

GRANT SELECT ON chambers.matter_types TO authenticated;
GRANT SELECT ON chambers.matters TO authenticated;
GRANT UPDATE (title, description, matter_type_id, status, priority) ON chambers.matters TO authenticated;
REVOKE INSERT, DELETE ON chambers.matters FROM anon, authenticated;
GRANT SELECT ON chambers.matter_assignments TO authenticated;
GRANT SELECT ON chambers.matter_parties TO authenticated;
GRANT SELECT ON chambers.matter_activity TO authenticated;
GRANT SELECT, INSERT ON chambers.clients TO authenticated;
GRANT UPDATE (name, contact_info) ON chambers.clients TO authenticated;
REVOKE DELETE ON chambers.clients FROM anon, authenticated;

REVOKE ALL ON FUNCTION chambers.seed_default_matter_types(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION chambers.has_firm_role(uuid, text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION chambers.has_matter_access(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION chambers.can_access_client(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION chambers.create_matter(uuid, text, uuid, text, text, uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION chambers.create_matter_party(uuid, uuid, text, text, text, uuid, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION chambers.update_matter(uuid, uuid, text, text, uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION chambers.has_firm_role(uuid, text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION chambers.has_matter_access(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION chambers.can_access_client(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION chambers.create_matter(uuid, text, uuid, text, text, uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION chambers.create_matter_party(uuid, uuid, text, text, text, uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION chambers.update_matter(uuid, uuid, text, text, uuid, text, text) TO authenticated;


-- Trigger-only SECURITY DEFINER functions are not callable through the Data API.
REVOKE ALL ON FUNCTION chambers.seed_matter_types_after_firm_insert() FROM PUBLIC;
REVOKE ALL ON FUNCTION chambers.assign_matter_reference() FROM PUBLIC;
REVOKE ALL ON FUNCTION chambers.set_matter_updated_at() FROM PUBLIC;

COMMIT;
