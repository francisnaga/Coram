-- Chambers OS: firm and membership foundation
-- Additive only. Apply after reviewing docs/01-REPOSITORY-AUDIT.md.
-- This migration does NOT enable cross-member access to legacy business records.
BEGIN;

DO $preflight$
BEGIN
  IF to_regclass('public.users') IS NULL
     OR to_regclass('public.clients') IS NULL
     OR to_regclass('public.cases') IS NULL
     OR to_regclass('public.documents') IS NULL
     OR to_regclass('public.document_chunks') IS NULL
     OR to_regclass('public.chat_sessions') IS NULL
     OR to_regclass('public.chat_messages') IS NULL
     OR to_regclass('public.case_messages') IS NULL THEN
    RAISE EXCEPTION 'Chambers OS migration preflight failed: apply the existing base and dashboard schemas first.';
  END IF;

  -- Stop rather than guessing how to merge records whose legacy owners disagree.
  IF EXISTS (
    SELECT 1 FROM public.cases c
    JOIN public.clients cl ON cl.id = c.client_id
    WHERE c.user_id IS DISTINCT FROM cl.user_id
  ) THEN
    RAISE EXCEPTION 'Chambers OS migration preflight failed: one or more cases and linked clients have different legacy owners.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.documents d
    JOIN public.cases c ON c.id = d.case_id
    WHERE d.case_id IS NOT NULL AND d.user_id IS DISTINCT FROM c.user_id
  ) THEN
    RAISE EXCEPTION 'Chambers OS migration preflight failed: one or more documents and linked cases have different legacy owners.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.document_chunks dc
    JOIN public.documents d ON d.id = dc.document_id
    WHERE dc.user_id IS DISTINCT FROM d.user_id
  ) THEN
    RAISE EXCEPTION 'Chambers OS migration preflight failed: one or more document chunks and parent documents have different legacy owners.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.case_messages cm
    JOIN public.cases c ON c.id = cm.case_id
    WHERE cm.user_id IS DISTINCT FROM c.user_id
  ) THEN
    RAISE EXCEPTION 'Chambers OS migration preflight failed: one or more case messages and parent cases have different legacy owners.';
  END IF;
END;
$preflight$;

CREATE TABLE IF NOT EXISTS public.firms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 120),
  slug text NOT NULL UNIQUE,
  timezone text NOT NULL DEFAULT 'Africa/Lagos',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'archived')),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.firm_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES public.firms(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('principal', 'lawyer', 'clerk', 'administrator', 'accounts')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('invited', 'active', 'suspended', 'revoked')),
  joined_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (firm_id, user_id)
);

CREATE INDEX IF NOT EXISTS firm_memberships_user_status_idx
  ON public.firm_memberships (user_id, status);
CREATE INDEX IF NOT EXISTS firm_memberships_firm_status_idx
  ON public.firm_memberships (firm_id, status);

-- Preserve existing access boundaries by giving each legacy auth user a separate workspace.
INSERT INTO public.firms (name, slug, timezone, created_by)
SELECT
  'Legacy workspace',
  'legacy-' || replace(au.id::text, '-', ''),
  'Africa/Lagos',
  au.id
FROM auth.users au
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.firm_memberships (firm_id, user_id, role, status, joined_at)
SELECT f.id, au.id, 'principal', 'active', now()
FROM auth.users au
JOIN public.firms f
  ON f.slug = 'legacy-' || replace(au.id::text, '-', '')
ON CONFLICT (firm_id, user_id) DO NOTHING;

-- Add nullable tenant references first. Existing API code does not yet send firm_id;
-- the follow-up API migration must complete that transition before these become NOT NULL.
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS firm_id uuid;
ALTER TABLE public.cases ADD COLUMN IF NOT EXISTS firm_id uuid;
ALTER TABLE public.documents ADD COLUMN IF NOT EXISTS firm_id uuid;
ALTER TABLE public.document_chunks ADD COLUMN IF NOT EXISTS firm_id uuid;
ALTER TABLE public.case_messages ADD COLUMN IF NOT EXISTS firm_id uuid;
ALTER TABLE public.chat_sessions ADD COLUMN IF NOT EXISTS firm_id uuid;
ALTER TABLE public.chat_messages ADD COLUMN IF NOT EXISTS firm_id uuid;

UPDATE public.clients t
SET firm_id = fm.firm_id
FROM public.firm_memberships fm
WHERE fm.user_id = t.user_id AND t.firm_id IS NULL;

UPDATE public.cases t
SET firm_id = fm.firm_id
FROM public.firm_memberships fm
WHERE fm.user_id = t.user_id AND t.firm_id IS NULL;

UPDATE public.documents t
SET firm_id = fm.firm_id
FROM public.firm_memberships fm
WHERE fm.user_id = t.user_id AND t.firm_id IS NULL;

UPDATE public.document_chunks t
SET firm_id = fm.firm_id
FROM public.firm_memberships fm
WHERE fm.user_id = t.user_id AND t.firm_id IS NULL;

UPDATE public.case_messages t
SET firm_id = fm.firm_id
FROM public.firm_memberships fm
WHERE fm.user_id = t.user_id AND t.firm_id IS NULL;

UPDATE public.chat_sessions t
SET firm_id = fm.firm_id
FROM public.firm_memberships fm
WHERE fm.user_id = t.user_id AND t.firm_id IS NULL;

UPDATE public.chat_messages cm
SET firm_id = cs.firm_id
FROM public.chat_sessions cs
WHERE cs.id = cm.session_id AND cm.firm_id IS NULL;

DO $backfill_check$
BEGIN
  IF EXISTS (SELECT 1 FROM public.clients WHERE firm_id IS NULL)
     OR EXISTS (SELECT 1 FROM public.cases WHERE firm_id IS NULL)
     OR EXISTS (SELECT 1 FROM public.documents WHERE firm_id IS NULL)
     OR EXISTS (SELECT 1 FROM public.document_chunks WHERE firm_id IS NULL)
     OR EXISTS (SELECT 1 FROM public.case_messages WHERE firm_id IS NULL)
     OR EXISTS (SELECT 1 FROM public.chat_sessions WHERE firm_id IS NULL)
     OR EXISTS (SELECT 1 FROM public.chat_messages WHERE firm_id IS NULL) THEN
    RAISE EXCEPTION 'Chambers OS migration stopped: one or more legacy rows could not be assigned to a firm. Inspect missing auth users or orphaned relationships; do not guess.';
  END IF;
END;
$backfill_check$;

DO $foreign_keys$
DECLARE
  item record;
BEGIN
  FOR item IN
    SELECT * FROM (VALUES
      ('clients', 'clients_firm_id_fkey'),
      ('cases', 'cases_firm_id_fkey'),
      ('documents', 'documents_firm_id_fkey'),
      ('document_chunks', 'document_chunks_firm_id_fkey'),
      ('case_messages', 'case_messages_firm_id_fkey'),
      ('chat_sessions', 'chat_sessions_firm_id_fkey'),
      ('chat_messages', 'chat_messages_firm_id_fkey')
    ) AS t(table_name, constraint_name)
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conrelid = to_regclass('public.' || item.table_name)
        AND conname = item.constraint_name
    ) THEN
      EXECUTE format(
        'ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (firm_id) REFERENCES public.firms(id) ON DELETE RESTRICT',
        item.table_name, item.constraint_name
      );
    END IF;
  END LOOP;
END;
$foreign_keys$;

CREATE INDEX IF NOT EXISTS clients_firm_created_idx
  ON public.clients (firm_id, created_at DESC);
CREATE INDEX IF NOT EXISTS cases_firm_status_created_idx
  ON public.cases (firm_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS documents_firm_case_idx
  ON public.documents (firm_id, case_id);
CREATE INDEX IF NOT EXISTS document_chunks_firm_document_idx
  ON public.document_chunks (firm_id, document_id);
CREATE INDEX IF NOT EXISTS case_messages_firm_case_created_idx
  ON public.case_messages (firm_id, case_id, created_at);
CREATE INDEX IF NOT EXISTS chat_sessions_firm_user_idx
  ON public.chat_sessions (firm_id, user_id);
CREATE INDEX IF NOT EXISTS chat_messages_firm_session_idx
  ON public.chat_messages (firm_id, session_id);

-- Security-definer helpers prevent recursive membership-table RLS evaluation.
CREATE OR REPLACE FUNCTION public.is_firm_member(p_firm_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
SET row_security = off
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.firm_memberships fm
    WHERE fm.firm_id = p_firm_id
      AND fm.user_id = auth.uid()
      AND fm.status = 'active'
  );
$function$;

CREATE OR REPLACE FUNCTION public.is_firm_principal(p_firm_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
SET row_security = off
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.firm_memberships fm
    WHERE fm.firm_id = p_firm_id
      AND fm.user_id = auth.uid()
      AND fm.status = 'active'
      AND fm.role = 'principal'
  );
$function$;

CREATE OR REPLACE FUNCTION public.create_firm_workspace(p_name text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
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

  INSERT INTO public.firms (name, slug, timezone, created_by)
  VALUES (v_name, v_slug_base || '-' || left(replace(gen_random_uuid()::text, '-', ''), 10), 'Africa/Lagos', v_user_id)
  RETURNING id INTO v_firm_id;

  INSERT INTO public.firm_memberships (firm_id, user_id, role, status, joined_at)
  VALUES (v_firm_id, v_user_id, 'principal', 'active', now());

  RETURN v_firm_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.is_firm_member(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_firm_principal(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_firm_workspace(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_firm_member(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_firm_principal(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_firm_workspace(text) TO authenticated;

ALTER TABLE public.firms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.firm_memberships ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS firms_select_active_member ON public.firms;
CREATE POLICY firms_select_active_member
  ON public.firms FOR SELECT TO authenticated
  USING (public.is_firm_member(id));

DROP POLICY IF EXISTS firms_update_principal ON public.firms;
CREATE POLICY firms_update_principal
  ON public.firms FOR UPDATE TO authenticated
  USING (public.is_firm_principal(id))
  WITH CHECK (public.is_firm_principal(id));

DROP POLICY IF EXISTS firm_memberships_select_firm_members ON public.firm_memberships;
CREATE POLICY firm_memberships_select_firm_members
  ON public.firm_memberships FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_firm_member(firm_id));

GRANT SELECT ON public.firms TO authenticated;
GRANT UPDATE (name, timezone) ON public.firms TO authenticated;
GRANT SELECT ON public.firm_memberships TO authenticated;

COMMIT;
