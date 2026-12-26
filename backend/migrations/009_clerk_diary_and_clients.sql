-- A clerk keeps the chambers diary and registers clients. Editing and verifying rules are unchanged.
BEGIN;

DROP POLICY diary_events_select_accessible ON chambers.diary_events;
CREATE POLICY diary_events_select_accessible ON chambers.diary_events FOR SELECT TO authenticated
  USING (chambers.has_diary_event_access(id) OR chambers.has_firm_role(firm_id, ARRAY['clerk']));

DROP POLICY clients_insert_firm_access ON chambers.clients;
CREATE POLICY clients_insert_firm_access ON chambers.clients FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND chambers.is_firm_member(firm_id)
    AND chambers.has_firm_role(firm_id, ARRAY['principal', 'lawyer', 'administrator', 'clerk']));

DO $$
DECLARE
  old text := $q$v_creator_role NOT IN ('principal', 'administrator')$q$;
  def text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO STRICT def FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'chambers' AND p.proname = 'create_diary_event';
  IF position(old in def) = 0 THEN RAISE EXCEPTION 'create_diary_event is not the expected version'; END IF;
  EXECUTE replace(def, old, $q$v_creator_role NOT IN ('principal', 'administrator', 'clerk')$q$);
END $$;

COMMIT;
