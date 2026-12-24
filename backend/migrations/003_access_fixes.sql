-- Fixes for defects found by running 001 + 002 against PostgreSQL.
-- Requires 001 and 002. Tests: python3 backend/tests/db/test_isolation.py
-- Rollback notes are at the bottom of this file.
BEGIN;

-- 1. Nothing created public.users rows, so a new signup could not add a client.
CREATE OR REPLACE FUNCTION public.ensure_public_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $f$
BEGIN
  INSERT INTO public.users (id, email)
  VALUES (NEW.id, COALESCE(NEW.email, NEW.id::text || '@no-email.invalid'))
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$f$;
DROP TRIGGER IF EXISTS auth_users_ensure_public_user ON auth.users;
CREATE TRIGGER auth_users_ensure_public_user
  AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.ensure_public_user();
INSERT INTO public.users (id, email)
SELECT id, COALESCE(email, id::text || '@no-email.invalid') FROM auth.users
ON CONFLICT DO NOTHING;

-- 2. The API does not send firm_id yet. Fill it only when it is unambiguous.
CREATE OR REPLACE FUNCTION public.default_client_firm()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $f$
BEGIN
  IF NEW.firm_id IS NULL AND (
    SELECT count(*) FROM public.firm_memberships
    WHERE user_id = auth.uid() AND status = 'active') = 1
  THEN
    SELECT firm_id INTO NEW.firm_id FROM public.firm_memberships
    WHERE user_id = auth.uid() AND status = 'active';
  END IF;
  RETURN NEW;
END;
$f$;
DROP TRIGGER IF EXISTS clients_default_firm ON public.clients;
CREATE TRIGGER clients_default_firm
  BEFORE INSERT ON public.clients FOR EACH ROW EXECUTE FUNCTION public.default_client_firm();

-- 3. INSERT ... RETURNING failed for every role: the STABLE helper cannot see the
--    row being inserted. Check the row's own columns first.
-- 4. A revoked member kept access to clients they had entered.
CREATE OR REPLACE FUNCTION public.can_access_client(p_client_id uuid, p_firm_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp SET row_security = off
AS $f$
  SELECT public.is_firm_member(p_firm_id) AND EXISTS (
    SELECT 1 FROM public.clients c
    WHERE c.id = p_client_id AND c.firm_id = p_firm_id
      AND (
        public.has_firm_role(p_firm_id, ARRAY['principal', 'administrator'])
        OR c.user_id = auth.uid()
        OR EXISTS (
          SELECT 1 FROM public.matter_parties mp
          WHERE mp.firm_id = p_firm_id AND mp.client_id = c.id
            AND public.has_matter_access(mp.matter_id, 'read'))
      ));
$f$;
DROP POLICY IF EXISTS clients_select_firm_access ON public.clients;
CREATE POLICY clients_select_firm_access ON public.clients FOR SELECT TO authenticated
  USING (
    (user_id = auth.uid() AND public.is_firm_member(firm_id))
    OR public.has_firm_role(firm_id, ARRAY['principal', 'administrator'])
    OR public.can_access_client(id, firm_id));

-- 5. A lawyer could link any client ID to their own matter and so gain access to it.
CREATE OR REPLACE FUNCTION public.check_party_client_access()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $f$
BEGIN
  IF NEW.client_id IS NOT NULL AND auth.uid() IS NOT NULL
     AND NOT public.can_access_client(NEW.client_id, NEW.firm_id) THEN
    RAISE EXCEPTION 'You do not have access to this client' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$f$;
DROP TRIGGER IF EXISTS matter_parties_check_client ON public.matter_parties;
CREATE TRIGGER matter_parties_check_client
  BEFORE INSERT OR UPDATE ON public.matter_parties
  FOR EACH ROW EXECUTE FUNCTION public.check_party_client_access();

-- 6. Direct table updates skipped the activity log. update_matter() is now the only way.
REVOKE UPDATE ON public.matters FROM anon, authenticated;
REVOKE UPDATE (title, description, matter_type_id, status, priority)
  ON public.matters FROM anon, authenticated;

-- 7. Legacy cases could be tagged with another firm, point at another user's
--    client, or be saved with no firm at all.
CREATE OR REPLACE FUNCTION public.default_case_firm()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $f$
BEGIN
  IF NEW.firm_id IS NULL THEN
    SELECT firm_id INTO NEW.firm_id FROM public.clients WHERE id = NEW.client_id;
  END IF;
  RETURN NEW;
END;
$f$;
DROP TRIGGER IF EXISTS cases_default_firm ON public.cases;
CREATE TRIGGER cases_default_firm
  BEFORE INSERT OR UPDATE ON public.cases FOR EACH ROW EXECUTE FUNCTION public.default_case_firm();
DROP POLICY IF EXISTS cases_firm_boundary ON public.cases;
CREATE POLICY cases_firm_boundary ON public.cases AS RESTRICTIVE FOR ALL TO authenticated
  USING (public.is_firm_member(firm_id))
  WITH CHECK (public.can_access_client(client_id, firm_id));

-- 8. Supabase grants function execution to anon directly, so revoking PUBLIC was not enough.
REVOKE ALL ON FUNCTION public.seed_default_matter_types(uuid) FROM anon, authenticated;

COMMIT;

-- Rollback: drop the triggers and the cases_firm_boundary policy created above, then
-- re-run the definitions of can_access_client, clients_select_firm_access and the
-- matters UPDATE grant from 002. No data is changed except adding missing public.users rows.
