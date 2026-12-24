import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migration = (name: string) => readFileSync(resolve(process.cwd(), 'migrations', name), 'utf8');

test('matter reference counter is protected by RLS and has no client grants', () => {
  const sql = migration('002_matter_management.sql');
  assert.match(sql, /ALTER TABLE chambers\.matter_reference_counters ENABLE ROW LEVEL SECURITY;/i);
  assert.match(sql, /REVOKE ALL ON chambers\.matter_reference_counters FROM PUBLIC, anon, authenticated;/i);
  assert.match(sql, /REVOKE ALL ON FUNCTION chambers\.assign_matter_reference\(\) FROM PUBLIC;/i);
});

test('trigger-only functions are not executable by PUBLIC', () => {
  const cases = [
    ['002_matter_management.sql', [
      'seed_matter_types_after_firm_insert',
      'assign_matter_reference',
      'set_matter_updated_at',
    ]],
    ['003_work_queue_tasks.sql', ['set_work_item_updated_at', 'set_task_updated_at']],
    ['004_court_diary.sql', ['set_diary_event_updated_at']],
  ] as const;

  for (const [file, functions] of cases) {
    const sql = migration(file);
    for (const name of functions) {
      const revoke = new RegExp(`REVOKE ALL ON FUNCTION chambers\\.${name}\\(\\) FROM PUBLIC;`, 'i');
      assert.match(sql, revoke, `${name} must not be directly executable by PUBLIC`);
    }
  }
});

test('matter migration verification includes the protected counter table', () => {
  const sql = readFileSync(resolve(process.cwd(), 'migrations', '002_matter_management_verify.sql'), 'utf8');
  assert.match(sql, /matter_reference_counters/i);
});
