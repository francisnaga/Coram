-- Read-only checks for 002_matter_management.sql. Run after applying migrations 001 and 002 in staging.

-- 1. Every active firm should have all eight default matter types.
SELECT f.id, f.name, count(mt.id) AS active_default_types
FROM chambers.firms f
LEFT JOIN chambers.matter_types mt ON mt.firm_id = f.id AND mt.is_active
WHERE f.status = 'active'
GROUP BY f.id, f.name
HAVING count(mt.id) < 8;

-- 2. Matter references must be unique within a firm.
SELECT firm_id, reference, count(*) AS duplicate_count
FROM chambers.matters
GROUP BY firm_id, reference
HAVING count(*) > 1;

-- 3. No matter may have a cross-firm type or lead membership.
SELECT m.id, m.firm_id, m.matter_type_id, m.lead_membership_id
FROM chambers.matters m
LEFT JOIN chambers.matter_types mt ON mt.id = m.matter_type_id AND mt.firm_id = m.firm_id
LEFT JOIN chambers.firm_memberships fm ON fm.id = m.lead_membership_id AND fm.firm_id = m.firm_id
WHERE mt.id IS NULL OR fm.id IS NULL;

-- 4. Every assignment and party must belong to the matter's firm.
SELECT ma.id
FROM chambers.matter_assignments ma
JOIN chambers.matters m ON m.id = ma.matter_id
WHERE ma.firm_id IS DISTINCT FROM m.firm_id;

SELECT mp.id
FROM chambers.matter_parties mp
JOIN chambers.matters m ON m.id = mp.matter_id
WHERE mp.firm_id IS DISTINCT FROM m.firm_id;

-- 5. Every matter should have at least one active lead assignment.
SELECT m.id, m.reference
FROM chambers.matters m
LEFT JOIN chambers.matter_assignments ma
  ON ma.matter_id = m.id AND ma.membership_id = m.lead_membership_id AND ma.revoked_at IS NULL
WHERE ma.id IS NULL;

-- 6. Verify RLS is enabled on the operational tables.
SELECT c.relname AS table_name, c.relrowsecurity AS rls_enabled
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'chambers'
  AND c.relname IN ('matter_types', 'matter_reference_counters', 'matters', 'matter_assignments', 'matter_parties', 'matter_activity')
ORDER BY c.relname;

-- 7. Confirm matter reference counter totals are not behind the issued matter count.
SELECT m.firm_id,
       EXTRACT(YEAR FROM (m.created_at AT TIME ZONE f.timezone))::integer AS reference_year,
       count(*) AS issued_matter_count,
       max(mc.last_value) AS counter_value
FROM chambers.matters m
JOIN chambers.firms f ON f.id = m.firm_id
LEFT JOIN chambers.matter_reference_counters mc
  ON mc.firm_id = m.firm_id
 AND mc.reference_year = EXTRACT(YEAR FROM (m.created_at AT TIME ZONE f.timezone))::integer
GROUP BY m.firm_id, EXTRACT(YEAR FROM (m.created_at AT TIME ZONE f.timezone))
HAVING max(mc.last_value) IS NULL OR max(mc.last_value) < count(*);

-- Queries returning zero rows are expected, except query 6 which should list all six tables with rls_enabled = true.