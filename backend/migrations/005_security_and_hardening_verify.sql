-- Read-only checks for 005_security_and_hardening.sql.
-- Zero rows expected for violation queries 1–3.

-- 1. All firm timezones must be valid IANA timezone names.
SELECT id, name, timezone
FROM chambers.firms
WHERE NOT EXISTS (
  SELECT 1 FROM pg_timezone_names tz WHERE tz.name = chambers.firms.timezone
);

-- 2. Authenticated users must NOT retain direct UPDATE privileges on chambers.matters.
SELECT grantee, privilege_type
FROM information_schema.role_table_grants
WHERE table_schema = 'chambers'
  AND table_name = 'matters'
  AND grantee IN ('anon', 'authenticated')
  AND privilege_type = 'UPDATE';

-- 3. Redundant index matters_firm_reference_idx must not remain.
SELECT schemaname, indexname
FROM pg_indexes
WHERE schemaname = 'chambers'
  AND indexname = 'matters_firm_reference_idx';
