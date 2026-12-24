-- Integration smoke test. Run after applying migrations 001-004 to an empty test database.
-- The CI harness supplies Supabase-compatible roles and auth.uid().

INSERT INTO auth.users (id) VALUES
  ('11111111-1111-4111-8111-111111111111'),
  ('22222222-2222-4222-8222-222222222222');

INSERT INTO chambers.firms (id, name, slug, created_by) VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Firm One', 'firm-one', '11111111-1111-4111-8111-111111111111'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Firm Two', 'firm-two', '22222222-2222-4222-8222-222222222222');

INSERT INTO chambers.firm_memberships (firm_id, user_id, role, status, joined_at) VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'principal', 'active', now()),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'principal', 'active', now());

INSERT INTO chambers.clients (id, firm_id, user_id, name) VALUES
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'Client One'),
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'Client Two');

BEGIN;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111';

DO $test$
DECLARE
  firm_count integer;
  client_count integer;
  matter_type_count integer;
BEGIN
  SELECT count(*) INTO firm_count FROM chambers.firms;
  IF firm_count <> 1 THEN
    RAISE EXCEPTION 'Firm isolation failed for user one: expected 1 firm, got %', firm_count;
  END IF;

  SELECT count(*) INTO client_count FROM chambers.clients;
  IF client_count <> 1 THEN
    RAISE EXCEPTION 'Client isolation failed for user one: expected 1 client, got %', client_count;
  END IF;

  SELECT count(*) INTO matter_type_count FROM chambers.matter_types;
  IF matter_type_count <> 8 THEN
    RAISE EXCEPTION 'Matter type visibility failed for user one: expected 8 defaults, got %', matter_type_count;
  END IF;

  BEGIN
    INSERT INTO chambers.clients (firm_id, user_id, name)
    VALUES (
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      '11111111-1111-4111-8111-111111111111',
      'Cross Firm Client'
    );
    RAISE EXCEPTION 'Cross-firm client insert unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END;
$test$;
ROLLBACK;

BEGIN;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '22222222-2222-4222-8222-222222222222';

DO $test$
DECLARE
  firm_count integer;
  client_count integer;
BEGIN
  SELECT count(*) INTO firm_count FROM chambers.firms;
  IF firm_count <> 1 THEN
    RAISE EXCEPTION 'Firm isolation failed for user two: expected 1 firm, got %', firm_count;
  END IF;

  SELECT count(*) INTO client_count FROM chambers.clients;
  IF client_count <> 1 THEN
    RAISE EXCEPTION 'Client isolation failed for user two: expected 1 client, got %', client_count;
  END IF;
END;
$test$;
ROLLBACK;
