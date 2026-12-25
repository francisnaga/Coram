-- Fails (instead of just printing rows) when an invariant is broken.
DO $assert$
DECLARE n integer;
BEGIN
  SELECT count(*) INTO n FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace
  WHERE s.nspname = 'chambers' AND c.relkind = 'r' AND NOT c.relrowsecurity;
  IF n > 0 THEN RAISE EXCEPTION '% chambers tables lack RLS', n; END IF;

  SELECT count(*) INTO n FROM information_schema.role_table_grants
  WHERE table_schema = 'chambers' AND grantee = 'anon';
  IF n > 0 THEN RAISE EXCEPTION 'anon holds % table grants', n; END IF;

  SELECT count(*) INTO n FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace
  WHERE s.nspname = 'chambers' AND has_function_privilege('anon', p.oid, 'EXECUTE')
    -- Calendar apps cannot sign in: this one function is protected by a secret token.
    AND p.oid <> 'chambers.get_calendar_feed_events(text)'::regprocedure;
  IF n > 0 THEN RAISE EXCEPTION 'anon can execute % functions', n; END IF;

  SELECT count(*) INTO n FROM chambers.tasks
  WHERE (status = 'completed') <> (completed_at IS NOT NULL);
  IF n > 0 THEN RAISE EXCEPTION '% tasks have wrong completion metadata', n; END IF;

  SELECT count(*) INTO n FROM chambers.diary_events
  WHERE (verification_status = 'verified') <> (verified_at IS NOT NULL);
  IF n > 0 THEN RAISE EXCEPTION '% diary events have wrong verification metadata', n; END IF;
END;
$assert$;
