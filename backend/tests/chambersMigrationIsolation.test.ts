import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const migration = (name: string) =>
  readFileSync(join(__dirname, '../migrations', name), 'utf8');

test('Chambers foundation creates a dedicated schema and does not migrate legacy public tables', () => {
  const sql = migration('001_firm_foundation.sql');

  assert.match(sql, /CREATE SCHEMA IF NOT EXISTS chambers/i);
  assert.match(sql, /CREATE TABLE chambers\.firms/i);
  assert.match(sql, /CREATE TABLE chambers\.firm_memberships/i);
  assert.match(sql, /CREATE TABLE chambers\.clients/i);
  assert.doesNotMatch(sql, /ALTER TABLE public\./i);
  assert.doesNotMatch(sql, /INSERT INTO chambers\.firms[\s\S]*FROM auth\.users/i);
});

test('all Chambers operational migrations use the isolated schema', () => {
  for (const name of [
    '001_firm_foundation.sql',
    '002_matter_management.sql',
    '003_work_queue_tasks.sql',
    '004_court_diary.sql',
    '005_security_and_hardening.sql',
  ]) {
    const sql = migration(name);
    assert.match(sql, /chambers\./, name);
    assert.doesNotMatch(sql, /(?:CREATE|ALTER|DROP|REFERENCES|ON)\s+(?:TABLE\s+)?public\./i, name);
    assert.doesNotMatch(sql, /search_path\s*=\s*public\b/i, name);
  }
});

test('authenticated API and browser clients target the Chambers schema', () => {
  const backendClient = readFileSync(join(__dirname, '../src/config/userSupabase.ts'), 'utf8');
  const browserClient = readFileSync(join(__dirname, '../../frontend/src/lib/supabase.ts'), 'utf8');

  assert.match(backendClient, /db:\s*\{\s*schema:\s*'chambers'\s*\}/);
  assert.match(browserClient, /db:\s*\{\s*schema:\s*'chambers'\s*\}/);
});
