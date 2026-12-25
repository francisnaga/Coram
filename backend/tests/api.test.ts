import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import { after, before, test } from 'node:test';
import type { AddressInfo } from 'node:net';
import { createApp } from '../src/createApp';

// A stand-in for Supabase, so requests run through the real client library.
const FIRM = '11111111-1111-4111-8111-111111111111';
const seen: { method: string; url: string; body: string }[] = [];
let supabase: Server;
let api: Server;
let base = '';

before(async () => {
  process.env.NODE_ENV = 'test';
  supabase = createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      const url = req.url ?? '';
      const send = (status: number, value: unknown) => {
        res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Range': '0-0/1' });
        res.end(JSON.stringify(value));
      };
      if (url.startsWith('/auth/v1/user')) {
        return req.headers.authorization === 'Bearer good'
          ? send(200, { id: '22222222-2222-4222-8222-222222222222', aud: 'authenticated' })
          : send(401, { msg: 'bad token' });
      }
      if (url.startsWith('/rest/v1/firm_memberships')) {
        return send(200, [{ id: 'm1', firm_id: FIRM, role: 'principal' }]);
      }
      seen.push({ method: req.method ?? '', url, body });
      if (url.startsWith('/rest/v1/rpc/create_task')) return send(403, { code: '42501', message: 'secret detail' });
      if (url.startsWith('/rest/v1/rpc/create_matter')) return send(409, { code: '23505', message: 'duplicate key secret' });
      return send(200, [{ id: 'row' }]);
    });
  });
  await new Promise<void>((resolve) => supabase.listen(0, resolve));
  process.env.SUPABASE_URL = `http://127.0.0.1:${(supabase.address() as AddressInfo).port}`;
  process.env.SUPABASE_ANON_KEY = 'anon';
  api = createApp().listen(0);
  base = `http://127.0.0.1:${(api.address() as AddressInfo).port}`;
});

after(() => { api.close(); supabase.close(); });

const call = (path: string, init: RequestInit = {}, token = 'good') => fetch(base + path, {
  ...init,
  headers: { Authorization: `Bearer ${token}`, 'X-Firm-Id': FIRM, 'Content-Type': 'application/json', ...init.headers },
});
const post = (path: string, body: unknown, method = 'POST') => call(path, { method, body: JSON.stringify(body) });

test('health, unknown routes and security headers', async () => {
  const health = await fetch(base + '/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.headers.get('x-powered-by'), null);
  assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
  assert.equal((await fetch(base + '/api/protected')).status, 404);
});

test('authentication and firm selection are enforced', async () => {
  assert.equal((await fetch(base + '/api/clients')).status, 401);
  assert.equal((await call('/api/clients', {}, 'bad')).status, 401);
  assert.equal((await call('/api/clients', { headers: { 'X-Firm-Id': 'not-a-uuid' } })).status, 400);
  assert.equal((await call('/api/matters/not-a-uuid')).status, 400);
});

test('validation errors are a readable string and nothing reaches the database', async () => {
  const before = seen.length;
  const response = await post('/api/tasks', { title: 'x' });
  assert.equal(response.status, 400);
  const body = await response.json() as { error: unknown; details: unknown[] };
  assert.equal(typeof body.error, 'string');
  assert.ok(body.details.length > 0);
  assert.equal(seen.length, before);
});

test('parsed values (trimmed, defaulted) are what get stored', async () => {
  await post('/api/clients', { name: '  Ada Obi  ' });
  assert.equal(JSON.parse(seen[seen.length - 1]!.body).name, 'Ada Obi');
});

test('a partial client update does not wipe other fields', async () => {
  await post(`/api/clients/${FIRM}`, { name: 'New Name' }, 'PATCH');
  assert.deepEqual(JSON.parse(seen[seen.length - 1]!.body), { name: 'New Name' });
});

test('database errors are mapped without leaking details', async () => {
  const forbidden = await post('/api/tasks', { title: 'A task' });
  assert.equal(forbidden.status, 403);
  const conflict = await post('/api/matters', { title: 'A matter', matterTypeId: FIRM });
  assert.equal(conflict.status, 409);
  assert.doesNotMatch(await forbidden.text() + await conflict.text(), /secret/);
});

test('malformed JSON and foreign origins are client errors', async () => {
  assert.equal((await call('/api/clients', { method: 'POST', body: '{nope' })).status, 400);
  assert.equal((await call('/api/clients', { headers: { Origin: 'https://evil.example' } })).status, 403);
});

test('search input is escaped', async () => {
  await call('/api/clients?search=' + encodeURIComponent('100%_(x),'));
  const url = decodeURIComponent(seen[seen.length - 1]!.url);
  assert.match(url, /100\\%\\_/);
  assert.doesNotMatch(url, /\(x\)/);
});
