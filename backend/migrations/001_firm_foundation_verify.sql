-- Read-only verification queries for 001_firm_foundation.sql.
-- Run after the migration in the non-production project.

-- 1. Legacy public profiles without an active membership after backfill.
SELECT u.id AS user_id
FROM public.users u
LEFT JOIN public.firm_memberships fm
  ON fm.user_id = u.id AND fm.status = 'active'
WHERE fm.id IS NULL;

-- 2. Legacy business rows that were not assigned a firm.
SELECT 'clients' AS table_name, count(*) AS rows_without_firm FROM public.clients WHERE firm_id IS NULL
UNION ALL
SELECT 'cases', count(*) FROM public.cases WHERE firm_id IS NULL
UNION ALL
SELECT 'documents', count(*) FROM public.documents WHERE firm_id IS NULL
UNION ALL
SELECT 'document_chunks', count(*) FROM public.document_chunks WHERE firm_id IS NULL
UNION ALL
SELECT 'case_messages', count(*) FROM public.case_messages WHERE firm_id IS NULL
UNION ALL
SELECT 'chat_sessions', count(*) FROM public.chat_sessions WHERE firm_id IS NULL
UNION ALL
SELECT 'chat_messages', count(*) FROM public.chat_messages WHERE firm_id IS NULL;

-- 3. Legacy records whose linked parent has a different firm.
SELECT 'cases_to_clients' AS relationship, count(*) AS mismatches
FROM public.cases c JOIN public.clients cl ON cl.id = c.client_id
WHERE c.firm_id IS DISTINCT FROM cl.firm_id
UNION ALL
SELECT 'documents_to_cases', count(*)
FROM public.documents d JOIN public.cases c ON c.id = d.case_id
WHERE d.case_id IS NOT NULL AND d.firm_id IS DISTINCT FROM c.firm_id
UNION ALL
SELECT 'chunks_to_documents', count(*)
FROM public.document_chunks dc JOIN public.documents d ON d.id = dc.document_id
WHERE dc.firm_id IS DISTINCT FROM d.firm_id
UNION ALL
SELECT 'case_messages_to_cases', count(*)
FROM public.case_messages cm JOIN public.cases c ON c.id = cm.case_id
WHERE cm.firm_id IS DISTINCT FROM c.firm_id
UNION ALL
SELECT 'chat_messages_to_sessions', count(*)
FROM public.chat_messages cm JOIN public.chat_sessions cs ON cs.id = cm.session_id
WHERE cm.firm_id IS DISTINCT FROM cs.firm_id;

-- 4. Every user's legacy workspace membership should be unique.
SELECT fm.user_id, count(*) AS active_legacy_workspaces
FROM public.firm_memberships fm
JOIN public.firms f ON f.id = fm.firm_id
WHERE fm.status = 'active' AND f.slug LIKE 'legacy-%'
GROUP BY fm.user_id
HAVING count(*) > 1;

-- 5. Check that RLS is enabled on new tenant tables.
SELECT c.relname AS table_name, c.relrowsecurity AS rls_enabled
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN ('firms', 'firm_memberships')
ORDER BY c.relname;
