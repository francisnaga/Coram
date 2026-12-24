-- Read-only verification queries for the isolated Chambers foundation.
-- Run after 001_firm_foundation.sql in a disposable test database.

-- 1. The dedicated schema and its three foundation tables must exist.
SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'chambers'
  AND table_name IN ('firms', 'firm_memberships', 'clients')
ORDER BY table_name;

-- 2. RLS must be enabled on every foundation table.
SELECT c.relname AS table_name, c.relrowsecurity AS rls_enabled
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'chambers'
  AND c.relname IN ('firms', 'firm_memberships', 'clients')
ORDER BY c.relname;

-- 3. Existing Auth users must not be automatically enrolled into Chambers OS.
SELECT count(*) AS unexpected_memberships_for_existing_users
FROM chambers.firm_memberships fm
WHERE fm.created_at < now() - interval '1 minute';

-- 4. The workspace RPC and membership helpers must be defined in Chambers.
SELECT n.nspname AS schema_name, p.proname AS function_name
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'chambers'
  AND p.proname IN ('create_firm_workspace', 'is_firm_member', 'is_firm_principal')
ORDER BY p.proname;
