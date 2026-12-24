import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const files = [
  '001_firm_foundation.sql',
  '002_matter_management.sql',
  '003_work_queue_tasks.sql',
  '004_court_diary.sql',
] as const;

const migration = (name: string) =>
  readFileSync(resolve(process.cwd(), 'migrations', name), 'utf8');

const allSql = () => files.map((name) => ({ name, sql: migration(name) }));

test('every Chambers table has RLS enabled', () => {
  for (const { name, sql } of allSql()) {
    const tables = [...sql.matchAll(/CREATE TABLE chambers\\.([a-z_][a-z0-9_]*)/gi)].map((match) => match[1]);
    const rlsTables = new Set(
      [...sql.matchAll(/ALTER TABLE chambers\\.([a-z_][a-z0-9_]*) ENABLE ROW LEVEL SECURITY/gi)]
        .map((match) => match[1]),
    );

    assert.ok(tables.length > 0, `${name} should define Chambers tables`);
    for (const table of tables) {
      assert.ok(rlsTables.has(table), `${name}: chambers.${table} must enable RLS`);
    }
  }
});

test('SECURITY DEFINER functions pin search_path and disable caller-controlled RLS recursion', () => {
  for (const { name, sql } of allSql()) {
    const functions = [...sql.matchAll(
      /CREATE OR REPLACE FUNCTION chambers\\.([a-z_][a-z0-9_]*)\\([\\s\\S]*?\\$function\\$;/gi,
    )];

    for (const match of functions) {
      const definition = match[0];
      if (!/SECURITY DEFINER/i.test(definition)) continue;

      assert.match(definition, /SET search_path = chambers, pg_temp/i, `${name}: ${match[1]} must pin search_path`);
      assert.match(definition, /SET row_security = off/i, `${name}: ${match[1]} must explicitly control RLS recursion`);
    }
  }
});

test('SECURITY DEFINER functions are not executable by PUBLIC by default', () => {
  const triggerOnly = new Set([
    'seed_matter_types_after_firm_insert',
    'assign_matter_reference',
    'set_matter_updated_at',
    'set_work_item_updated_at',
    'set_task_updated_at',
    'set_diary_event_updated_at',
  ]);

  for (const { name, sql } of allSql()) {
    const functions = [...sql.matchAll(
      /CREATE OR REPLACE FUNCTION chambers\\.([a-z_][a-z0-9_]*)\\(([\\s\\S]*?)\\)\\s*RETURNS[\\s\\S]*?\\$function\\$;/gi,
    )];

    for (const match of functions) {
      const functionName = match[1];
      if (!/SECURITY DEFINER/i.test(match[0])) continue;

      const escapedName = functionName.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&');
      const revoke = new RegExp(
        `REVOKE ALL ON FUNCTION chambers\\\\.${escapedName}\\\\([\\s\\S]*?\\\\) FROM PUBLIC;`,
        'i',
      );
      assert.match(sql, revoke, `${name}: ${functionName} must revoke PUBLIC execution`);

      if (!triggerOnly.has(functionName)) {
        const grant = new RegExp(
          `GRANT EXECUTE ON FUNCTION chambers\\\\.${escapedName}\\\\([\\s\\S]*?\\\\) TO authenticated;`,
          'i',
        );
        assert.match(sql, grant, `${name}: ${functionName} must explicitly grant only its intended authenticated entry point`);
      }
    }
  }
});

test('matter and diary authorization helpers are enforced at the database boundary', () => {
  const matter = migration('002_matter_management.sql');
  const diary = migration('004_court_diary.sql');

  assert.match(matter, /CREATE OR REPLACE FUNCTION chambers\\.has_firm_role/i);
  assert.match(matter, /CREATE OR REPLACE FUNCTION chambers\\.has_matter_access/i);
  assert.match(matter, /CREATE OR REPLACE FUNCTION chambers\\.can_access_client/i);
  assert.match(matter, /CREATE POLICY matters_select_assigned[\\s\\S]*?USING \\(chambers\\.has_matter_access\\(id, 'read'\\)\\)/i);
  assert.match(matter, /CREATE POLICY clients_select_firm_access[\\s\\S]*?USING \\(chambers\\.can_access_client\\(id, firm_id\\)\\)/i);

  assert.match(diary, /Only a principal or lawyer can verify a legal date/i);
  assert.match(diary, /Only a principal or lawyer can dispute a legal date/i);
  assert.match(diary, /A source note is required for hearings and filing deadlines/i);
});

test('client-facing tables do not grant anonymous access', () => {
  const protectedTables = [
    'firms', 'firm_memberships', 'clients', 'matter_types', 'matters',
    'matter_assignments', 'matter_parties', 'matter_activity',
    'work_items', 'tasks', 'work_item_activity', 'task_activity',
    'diary_events', 'diary_event_activity',
  ];

  const sql = allSql().map(({ sql }) => sql).join('\\n');
  for (const table of protectedTables) {
    assert.match(
      sql,
      new RegExp(`REVOKE ALL ON chambers\\\\.${table} FROM PUBLIC, anon, authenticated;`, 'i'),
      `chambers.${table} must not expose direct table writes`,
    );
  }
});
