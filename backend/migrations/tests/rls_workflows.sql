-- Behaviour tests for roles, RPCs and the fixes in migration 005.
-- Every statement runs as the "authenticated" role, as the API does.
CREATE SCHEMA test;
CREATE TABLE test.ids (k text PRIMARY KEY, v uuid);
GRANT USAGE ON SCHEMA test TO authenticated;
GRANT SELECT, INSERT ON test.ids TO authenticated;
CREATE FUNCTION test.id(p text) RETURNS uuid LANGUAGE sql AS 'SELECT v FROM test.ids WHERE k = p';
CREATE FUNCTION test.become(p uuid) RETURNS void LANGUAGE sql AS 'SELECT set_config(''request.jwt.claim.sub'', p::text, false)';
CREATE FUNCTION test.ok(cond boolean, label text) RETURNS void LANGUAGE plpgsql AS
$$ BEGIN IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', label; END IF; END $$;
CREATE FUNCTION test.denied(q text, label text) RETURNS void LANGUAGE plpgsql AS
$$ BEGIN
  BEGIN EXECUTE q; EXCEPTION WHEN insufficient_privilege OR invalid_parameter_value OR unique_violation THEN RETURN; END;
  RAISE EXCEPTION 'FAILED (was allowed): %', label;
END $$;

INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('a0000000-0000-4000-8000-000000000001', 'principal@one.test', now()),
  ('a0000000-0000-4000-8000-000000000002', 'lawyer@one.test', now()),
  ('a0000000-0000-4000-8000-000000000003', 'clerk@one.test', now()),
  ('a0000000-0000-4000-8000-000000000004', 'outsider@two.test', now()),
  ('a0000000-0000-4000-8000-000000000005', 'unconfirmed@one.test', NULL);

SET ROLE authenticated;
SELECT test.become('a0000000-0000-4000-8000-000000000001');
INSERT INTO test.ids VALUES ('firm', chambers.create_firm_workspace('Workflow Chambers'));

-- Staff join by invitation only, with a confirmed email.
SELECT chambers.invite_firm_member(test.id('firm'), 'Lawyer@One.test', 'lawyer');
SELECT chambers.invite_firm_member(test.id('firm'), 'clerk@one.test', 'clerk');
SELECT chambers.invite_firm_member(test.id('firm'), 'unconfirmed@one.test', 'principal');
SELECT test.become('a0000000-0000-4000-8000-000000000005');
SELECT test.ok((SELECT count(*) FROM chambers.list_my_invitations()) = 0, 'unconfirmed email sees no invitation');
SELECT test.become('a0000000-0000-4000-8000-000000000004');
SELECT test.ok((SELECT count(*) FROM chambers.list_my_invitations()) = 0, 'outsider sees no invitation');
SELECT test.denied(format('SELECT chambers.list_firm_members(%L)', test.id('firm')), 'outsider lists members');
SELECT test.denied(format('SELECT chambers.invite_firm_member(%L, ''x@y.test'', ''clerk'')', test.id('firm')), 'outsider invites');
SELECT test.become('a0000000-0000-4000-8000-000000000002');
SELECT chambers.accept_invitation(id) FROM chambers.list_my_invitations();
SELECT test.become('a0000000-0000-4000-8000-000000000003');
SELECT chambers.accept_invitation(id) FROM chambers.list_my_invitations();

SELECT test.become('a0000000-0000-4000-8000-000000000001');
INSERT INTO test.ids SELECT 'm_' || split_part(email, '@', 1), membership_id FROM chambers.list_firm_members(test.id('firm'));
SELECT test.denied(format('SELECT chambers.update_firm_member(%L, %L, ''lawyer'', NULL)', test.id('firm'), test.id('m_principal')), 'demote last principal');

-- Client creation with RETURNING (this failed for every role before 005).
DO $$
DECLARE v uuid;
BEGIN
  INSERT INTO chambers.clients (firm_id, user_id, name)
  VALUES (test.id('firm'), 'a0000000-0000-4000-8000-000000000001', 'Ada Client') RETURNING id INTO v;
  INSERT INTO test.ids VALUES ('client', v);
END $$;

INSERT INTO test.ids SELECT 'type', id FROM chambers.matter_types WHERE firm_id = test.id('firm') AND slug = 'litigation';
INSERT INTO test.ids VALUES ('a', chambers.create_matter(test.id('firm'), 'Restricted matter', test.id('type'), p_client_id => test.id('client')));
INSERT INTO test.ids VALUES ('b', chambers.create_matter(test.id('firm'), 'Shared matter', test.id('type')));

SELECT test.become('a0000000-0000-4000-8000-000000000003');
SELECT test.ok((SELECT count(*) FROM chambers.matters) = 0, 'unassigned clerk sees no matters');
SELECT test.ok((SELECT count(*) FROM chambers.clients) = 0, 'unassigned clerk sees no clients');

SELECT test.become('a0000000-0000-4000-8000-000000000001');
SELECT chambers.set_matter_access(test.id('firm'), test.id('a'), test.id('m_lawyer'), 'work');
SELECT chambers.set_matter_access(test.id('firm'), test.id('b'), test.id('m_lawyer'), 'manage');
SELECT chambers.set_matter_access(test.id('firm'), test.id('b'), test.id('m_clerk'), 'work');
SELECT test.denied(format('SELECT chambers.set_matter_access(%L, %L, %L, NULL)', test.id('firm'), test.id('a'), test.id('m_principal')), 'remove lead');
SELECT test.denied('UPDATE chambers.matters SET title = ''Silently renamed''', 'direct matter update');

-- A lawyer may assign matter-linked work to a colleague on that matter.
SELECT test.become('a0000000-0000-4000-8000-000000000002');
INSERT INTO test.ids VALUES ('task', chambers.create_task(test.id('firm'), 'Draft motion', p_matter_id => test.id('b'), p_assigned_to_membership_id => test.id('m_clerk')));
SELECT test.denied(format('SELECT chambers.create_task(%L, ''Unlinked for another'', p_assigned_to_membership_id => %L)', test.id('firm'), test.id('m_clerk')), 'lawyer assigns unlinked work');

-- Handing a diary entry to someone else (migration 010).
SELECT test.become('a0000000-0000-4000-8000-000000000001');
INSERT INTO test.ids VALUES ('hand_b', chambers.create_diary_event(test.id('firm'), 'meeting', 'Shared matter conference', p_starts_at => now() + interval '3 days', p_matter_id => test.id('b')));
INSERT INTO test.ids VALUES ('hand_a', chambers.create_diary_event(test.id('firm'), 'meeting', 'Restricted conference', p_starts_at => now() + interval '3 days', p_matter_id => test.id('a')));
INSERT INTO test.ids VALUES ('hand_none', chambers.create_diary_event(test.id('firm'), 'meeting', 'Office conference', p_starts_at => now() + interval '3 days'));
SELECT chambers.assign_diary_event(test.id('firm'), test.id('hand_b'), test.id('m_lawyer'));
SELECT test.ok((SELECT assigned_to_membership_id = test.id('m_lawyer') FROM chambers.diary_events WHERE id = test.id('hand_b')), 'principal hands over an entry');
SELECT test.ok((SELECT count(*) = 1 FROM chambers.diary_event_activity WHERE event_id = test.id('hand_b') AND action = 'diary_event.reassigned'), 'the handover is on record');
SELECT test.denied(format('SELECT chambers.assign_diary_event(%L, %L, %L)', test.id('firm'), test.id('hand_a'), test.id('m_clerk')), 'hand to someone not on the matter');
SELECT test.become('a0000000-0000-4000-8000-000000000002');
SELECT chambers.assign_diary_event(test.id('firm'), test.id('hand_b'), test.id('m_clerk'));
SELECT test.denied(format('SELECT chambers.assign_diary_event(%L, %L, %L)', test.id('firm'), test.id('hand_none'), test.id('m_lawyer')), 'lawyer takes an office entry that is not theirs');
SELECT test.become('a0000000-0000-4000-8000-000000000004');
SELECT test.denied(format('SELECT chambers.assign_diary_event(%L, %L, %L)', test.id('firm'), test.id('hand_b'), test.id('m_lawyer')), 'outsider hands over an entry');
SELECT test.become('a0000000-0000-4000-8000-000000000002');

-- Moving work off a matter needs manage access.
INSERT INTO test.ids VALUES ('wi', chambers.create_work_item(test.id('firm'), 'other', 'Item on restricted matter', p_matter_id => test.id('a')));
SELECT test.denied(format('SELECT chambers.update_work_item(%L, %L, p_matter_id => %L)', test.id('firm'), test.id('wi'), test.id('b')), 'move item without manage');

-- Reopening clears triage metadata.
SELECT chambers.update_work_item(test.id('firm'), test.id('wi'), p_status => 'triaged');
SELECT chambers.update_work_item(test.id('firm'), test.id('wi'), p_status => 'new');
SELECT test.ok((SELECT triaged_at IS NULL AND triaged_by_membership_id IS NULL FROM chambers.work_items WHERE id = test.id('wi')), 'reopen clears triage');

-- completed_by survives later edits.
SELECT test.become('a0000000-0000-4000-8000-000000000003');
SELECT chambers.update_task(test.id('firm'), test.id('task'), 'completed');
SELECT test.become('a0000000-0000-4000-8000-000000000001');
SELECT chambers.update_task(test.id('firm'), test.id('task'), p_priority => 'high');
SELECT test.ok((SELECT completed_by = 'a0000000-0000-4000-8000-000000000003' FROM chambers.tasks WHERE id = test.id('task')), 'completed_by preserved');

-- Verification resets on court or title change.
INSERT INTO test.ids VALUES ('ev', chambers.create_diary_event(test.id('firm'), 'hearing', 'Motion hearing', p_starts_at => now() + interval '7 days', p_location => 'Court 1', p_source_note => 'Cause list', p_matter_id => test.id('a')));
SELECT test.become('a0000000-0000-4000-8000-000000000003');
SELECT test.denied(format('SELECT chambers.verify_diary_event(%L, %L, ''seen'')', test.id('firm'), test.id('ev')), 'clerk verifies');
-- 009: the clerk keeps the diary and registers clients, without opening matter files.
SELECT test.ok((SELECT count(*) FROM chambers.diary_events WHERE id = test.id('ev')) = 1, 'clerk sees whole diary');
SELECT test.ok((SELECT count(*) FROM chambers.matters WHERE id = test.id('a')) = 0, 'clerk still cannot open the matter');
SELECT test.denied(format('SELECT chambers.update_diary_event(%L, %L, p_location => ''Moved'')', test.id('firm'), test.id('ev')), 'clerk edits restricted entry');
SELECT chambers.create_diary_event(test.id('firm'), 'appointment', 'Client visit', p_starts_at => now() + interval '2 days', p_assigned_to_membership_id => test.id('m_principal'));
INSERT INTO chambers.clients (firm_id, user_id, name) VALUES (test.id('firm'), 'a0000000-0000-4000-8000-000000000003', 'Walk-in Client');
SELECT test.become('a0000000-0000-4000-8000-000000000001');
SELECT chambers.verify_diary_event(test.id('firm'), test.id('ev'), 'Checked');
SELECT chambers.update_diary_event(test.id('firm'), test.id('ev'), p_location => 'Court 9');
SELECT test.ok((SELECT verification_status = 'unverified' FROM chambers.diary_events WHERE id = test.id('ev')), 'court change resets');
SELECT chambers.verify_diary_event(test.id('firm'), test.id('ev'), 'Checked again');
SELECT chambers.update_diary_event(test.id('firm'), test.id('ev'), p_title => 'Different suit');
SELECT test.ok((SELECT verification_status = 'unverified' FROM chambers.diary_events WHERE id = test.id('ev')), 'title change resets');

-- Revoked staff lose access.
SELECT chambers.update_firm_member(test.id('firm'), test.id('m_clerk'), NULL, 'revoked');
SELECT test.become('a0000000-0000-4000-8000-000000000003');
SELECT test.ok((SELECT count(*) FROM chambers.matters) = 0 AND (SELECT count(*) FROM chambers.tasks) = 0, 'revoked member sees nothing');

-- A returning member does not get earlier matter access back.
SELECT test.become('a0000000-0000-4000-8000-000000000001');
SELECT chambers.invite_firm_member(test.id('firm'), 'clerk@one.test', 'accounts');
SELECT test.become('a0000000-0000-4000-8000-000000000003');
SELECT chambers.accept_invitation(id) FROM chambers.list_my_invitations();
SELECT test.ok((SELECT count(*) FROM chambers.matters) = 0, 're-invited member starts without matter access');

-- A due date can be cleared.
SELECT test.become('a0000000-0000-4000-8000-000000000001');
SELECT chambers.update_task(test.id('firm'), test.id('task'), p_due_at => now());
SELECT chambers.update_task(test.id('firm'), test.id('task'), p_due_at => '-infinity');
SELECT test.ok((SELECT due_at IS NULL FROM chambers.tasks WHERE id = test.id('task')), 'due date cleared');

-- A removed principal's invitations die with the role.
SELECT chambers.update_firm_member(test.id('firm'), test.id('m_lawyer'), 'principal', NULL);
SELECT test.become('a0000000-0000-4000-8000-000000000002');
SELECT chambers.invite_firm_member(test.id('firm'), 'outsider@two.test', 'principal');
SELECT test.become('a0000000-0000-4000-8000-000000000001');
SELECT chambers.update_firm_member(test.id('firm'), test.id('m_lawyer'), 'lawyer', NULL);
SELECT test.become('a0000000-0000-4000-8000-000000000004');
SELECT test.ok((SELECT count(*) FROM chambers.list_my_invitations()) = 0, 'invitation from demoted principal removed');

-- Workspace cap.
SELECT test.become('a0000000-0000-4000-8000-000000000004');
SELECT chambers.create_firm_workspace('Two A');
SELECT chambers.create_firm_workspace('Two B');
SELECT chambers.create_firm_workspace('Two C');
SELECT test.denied('SELECT chambers.create_firm_workspace(''Two D'')', 'fourth workspace');
SELECT test.ok((SELECT count(*) FROM chambers.matters) = 0 AND (SELECT count(*) FROM chambers.clients) = 0, 'other firm isolated');

-- Suspended firm: no reads, no writes.
RESET ROLE;
UPDATE chambers.firms SET status = 'suspended' WHERE id = test.id('firm');
SET ROLE authenticated;
SELECT test.become('a0000000-0000-4000-8000-000000000001');
SELECT test.ok((SELECT count(*) FROM chambers.matters) = 0 AND (SELECT count(*) FROM chambers.clients) = 0, 'suspended firm hidden');
SELECT test.denied(format('SELECT chambers.create_task(%L, ''Should fail'')', test.id('firm')), 'write to suspended firm');
RESET ROLE;
SET ROLE anon;
DO $$ BEGIN
  BEGIN PERFORM 1 FROM chambers.firms; RAISE EXCEPTION 'FAILED: anon read';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

RESET ROLE;
DROP SCHEMA test CASCADE;
