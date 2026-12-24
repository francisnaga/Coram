-- Read-only checks for 003_work_queue_tasks.sql. Run after migrations 001, 002 and 003 in staging.

-- 1. All four operational tables must have RLS enabled.
SELECT c.relname AS table_name, c.relrowsecurity AS rls_enabled
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'chambers'
  AND c.relname IN ('work_items', 'tasks', 'work_item_activity', 'task_activity')
ORDER BY c.relname;

-- 2. No work item may reference a matter from another firm.
SELECT wi.id
FROM chambers.work_items wi
LEFT JOIN chambers.matters m ON m.id = wi.matter_id AND m.firm_id = wi.firm_id
WHERE wi.matter_id IS NOT NULL AND m.id IS NULL;

-- 3. No task may reference a matter, source work item or member from another firm.
SELECT t.id
FROM chambers.tasks t
LEFT JOIN chambers.matters m ON m.id = t.matter_id AND m.firm_id = t.firm_id
LEFT JOIN chambers.work_items wi ON wi.id = t.source_work_item_id AND wi.firm_id = t.firm_id
LEFT JOIN chambers.firm_memberships assignee ON assignee.id = t.assigned_to_membership_id AND assignee.firm_id = t.firm_id
LEFT JOIN chambers.firm_memberships creator ON creator.id = t.created_by_membership_id AND creator.firm_id = t.firm_id
WHERE (t.matter_id IS NOT NULL AND m.id IS NULL)
   OR (t.source_work_item_id IS NOT NULL AND wi.id IS NULL)
   OR assignee.id IS NULL OR creator.id IS NULL;

-- 4. Each task may be converted from at most one work item.
SELECT firm_id, source_work_item_id, count(*) AS task_count
FROM chambers.tasks
WHERE source_work_item_id IS NOT NULL
GROUP BY firm_id, source_work_item_id
HAVING count(*) > 1;

-- 5. Completed tasks must have completion metadata.
SELECT id, status, completed_at, completed_by
FROM chambers.tasks
WHERE (status = 'completed' AND (completed_at IS NULL OR completed_by IS NULL))
   OR (status <> 'completed' AND (completed_at IS NOT NULL OR completed_by IS NOT NULL));

-- 6. Triage states should have triage metadata; dismissed items require a note.
SELECT id, status, triaged_at, triage_note
FROM chambers.work_items
WHERE (status IN ('triaged', 'dismissed') AND triaged_at IS NULL)
   OR (status = 'dismissed' AND char_length(btrim(coalesce(triage_note, ''))) < 3);

-- Zero rows expected for queries 2–6. Query 1 should list four rows with rls_enabled = true.