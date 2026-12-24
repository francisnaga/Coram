-- Chambers OS: isolated firm, membership and client foundation.
-- This schema is deliberately separate from the existing WhatsApp AI Desk and Orvane schemas.
-- No existing auth users or public-schema records are migrated into Chambers OS.
BEGIN;

CREATE SCHEMA IF NOT EXISTS chambers;
GRANT USAGE ON SCHEMA chambers TO authenticated, service_role;

CREATE TABLE chambers.firms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 120),
  slug text NOT NULL UNIQUE,
  timezone text NOT NULL DEFAULT 'Africa/Lagos',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'archived')),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE chambers.firm_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES chambers.firms(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('principal', 'lawyer', 'clerk', 'administrator', 'accounts')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('invited', 'active', 'suspended', 'revoked')),
  joined_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (firm_id, user_id),
  UNIQUE (id, firm_id)
);

CREATE INDEX firm_memberships_user_status_idx
  ON chambers.firm_memberships (user_id, status);
CREATE INDEX firm_memberships_firm_status_idx
  ON chambers.firm_memberships (firm_id, status);

-- Chambers OS owns its client records in this schema; it does not alter legacy public.clients.
CREATE TABLE chambers.clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES chambers.firms(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 180),
  contact_info text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, firm_id)
);

CREATE INDEX clients_firm_created_idx
  ON chambers.clients (firm_id, created_at DESC);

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
    WHERE fm.firm_id = p_firm_id
      AND fm.user_id = auth.uid()
      AND fm.status = 'active'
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
    WHERE fm.firm_id = p_firm_id
      AND fm.user_id = auth.uid()
      AND fm.status = 'active'
      AND fm.role = 'principal'
  );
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

REVOKE ALL ON FUNCTION chambers.is_firm_member(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION chambers.is_firm_principal(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION chambers.create_firm_workspace(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION chambers.is_firm_member(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION chambers.is_firm_principal(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION chambers.create_firm_workspace(text) TO authenticated;

ALTER TABLE chambers.firms ENABLE ROW LEVEL SECURITY;
ALTER TABLE chambers.firm_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE chambers.clients ENABLE ROW LEVEL SECURITY;

CREATE POLICY firms_select_active_member
  ON chambers.firms FOR SELECT TO authenticated
  USING (chambers.is_firm_member(id));

CREATE POLICY firms_update_principal
  ON chambers.firms FOR UPDATE TO authenticated
  USING (chambers.is_firm_principal(id))
  WITH CHECK (chambers.is_firm_principal(id));

CREATE POLICY firm_memberships_select_firm_members
  ON chambers.firm_memberships FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR chambers.is_firm_member(firm_id));

GRANT SELECT ON chambers.firms TO authenticated;
GRANT UPDATE (name, timezone) ON chambers.firms TO authenticated;
GRANT SELECT ON chambers.firm_memberships TO authenticated;

COMMIT;
