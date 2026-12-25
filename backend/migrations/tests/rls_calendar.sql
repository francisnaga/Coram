-- A member must not be able to read the diary through a feed in someone else's name.
CREATE SCHEMA test;
CREATE FUNCTION test.become(p uuid) RETURNS void LANGUAGE sql AS 'SELECT set_config(''request.jwt.claim.sub'', p::text, false)';
GRANT USAGE ON SCHEMA test TO authenticated;
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('c0000000-0000-4000-8000-000000000001', 'principal@feed.test', now()),
  ('c0000000-0000-4000-8000-000000000002', 'clerk@feed.test', now());

SET ROLE authenticated;
SELECT test.become('c0000000-0000-4000-8000-000000000001');
SELECT chambers.create_firm_workspace('Feed Chambers') AS firm \gset
SELECT chambers.invite_firm_member(:'firm', 'clerk@feed.test', 'clerk');
SELECT chambers.create_diary_event(:'firm', 'meeting', 'Partners only', p_starts_at => now());
SELECT test.become('c0000000-0000-4000-8000-000000000002');
SELECT chambers.accept_invitation(id) FROM chambers.list_my_invitations();
RESET ROLE;
SELECT id AS principal FROM chambers.firm_memberships WHERE firm_id = :'firm' AND role = 'principal' \gset
SELECT id AS clerk FROM chambers.firm_memberships WHERE firm_id = :'firm' AND role = 'clerk' \gset

SET ROLE authenticated;
SELECT set_config('test.firm', :'firm', false), set_config('test.principal', :'principal', false);
DO $$ BEGIN
  BEGIN
    INSERT INTO chambers.calendar_feeds (firm_id, membership_id, user_id, token)
    VALUES (current_setting('test.firm')::uuid, current_setting('test.principal')::uuid, auth.uid(), repeat('p', 48));
    RAISE EXCEPTION 'FAILED: clerk created a feed for the principal';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
INSERT INTO chambers.calendar_feeds (firm_id, membership_id, user_id, token)
VALUES (:'firm', :'clerk', 'c0000000-0000-4000-8000-000000000002', repeat('c', 48));
DO $$ BEGIN
  BEGIN
    UPDATE chambers.calendar_feeds SET membership_id = current_setting('test.principal')::uuid;
    RAISE EXCEPTION 'FAILED: clerk moved a feed to the principal';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  IF (SELECT count(*) FROM chambers.get_calendar_feed_events(repeat('c', 48))) <> 0 THEN
    RAISE EXCEPTION 'FAILED: clerk feed shows partner events';
  END IF;
END $$;
RESET ROLE;
-- A signed-out calendar app can read a feed by its token.
SET ROLE anon;
SELECT count(*) FROM chambers.get_calendar_feed_events(repeat('c', 48));
RESET ROLE;
DROP SCHEMA test CASCADE;
