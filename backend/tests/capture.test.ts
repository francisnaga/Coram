import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import { after, before, test } from 'node:test';
import type { AddressInfo } from 'node:net';
import { createApp } from '../src/createApp';

const FIRM = '11111111-1111-4111-8111-111111111111';
const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent';
let supabase: Server;
let api: Server;
let base = '';
const realFetch = globalThis.fetch;

before(async () => {
  process.env.NODE_ENV = 'test';
  delete process.env.GEMINI_API_KEY;
  supabase = createServer((req, res) => {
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
    return send(404, {});
  });
  await new Promise<void>((resolve) => supabase.listen(0, resolve));
  process.env.SUPABASE_URL = `http://127.0.0.1:${(supabase.address() as AddressInfo).port}`;
  process.env.SUPABASE_ANON_KEY = 'anon';
  api = createApp().listen(0);
  base = `http://127.0.0.1:${(api.address() as AddressInfo).port}`;
});

after(() => {
  globalThis.fetch = realFetch;
  delete process.env.GEMINI_API_KEY;
  api.close();
  supabase.close();
});

const callCapture = (body: unknown, token?: string) => realFetch(`${base}/api/capture`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'X-Firm-Id': FIRM,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  },
  body: JSON.stringify(body),
});

test('capture requires authentication and GEMINI_API_KEY', async () => {
  assert.equal((await callCapture({ text: 'Hearing Friday', today: '2026-12-25' })).status, 401);
  assert.equal((await callCapture({ text: 'Hearing Friday', today: '2026-12-25' }, 'good')).status, 503);
});

test('capture validates input before calling Gemini', async () => {
  process.env.GEMINI_API_KEY = 'test-key';
  assert.equal((await callCapture({ text: '   ', today: '2026-12-25' }, 'good')).status, 400);
});

test('capture sends Gemini generateContent request and parses structured JSON skipping thought parts', async () => {
  process.env.GEMINI_API_KEY = 'test-key';
  let capturedBody: Record<string, unknown> | undefined;
  let capturedKey: string | null = null;
  globalThis.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url === GEMINI_URL) {
      capturedKey = new Headers(init?.headers).get('x-goog-api-key');
      capturedBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response(JSON.stringify({
        candidates: [{
          finishReason: 'STOP',
          content: {
            parts: [
              { thought: true, text: 'thinking...' },
              {
                text: JSON.stringify({
                  items: [{
                    kind: 'task',
                    title: 'File reply',
                    date: '2026-12-28',
                    time: null,
                    assignee: 'Ada',
                    matter: null,
                    source: 'Ask Ada to file the reply on Monday',
                  }],
                }),
              },
            ],
          },
        }],
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return realFetch(input, init);
  };

  const res = await callCapture({ text: 'Ask Ada to file the reply on Monday', today: '2026-12-25' }, 'good');
  assert.equal(res.status, 200);
  const payload = await res.json() as { data: Record<string, unknown>[] };
  assert.deepEqual(payload.data, [{
    kind: 'task',
    title: 'File reply',
    date: '2026-12-28',
    assignee: 'Ada',
    source: 'Ask Ada to file the reply on Monday',
  }]);
  assert.equal(capturedKey, 'test-key');
  const genConfig = capturedBody?.generationConfig as { responseMimeType?: string; responseJsonSchema?: { additionalProperties?: boolean } };
  assert.equal(genConfig?.responseMimeType, 'application/json');
  assert.equal(genConfig?.responseJsonSchema?.additionalProperties, false);
});

test('capture returns 502 on truncated, blocked, or invalid Gemini responses', async () => {
  process.env.GEMINI_API_KEY = 'test-key';
  const badResponses = [
    { candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: '{}' }] } }] },
    { candidates: [{ finishReason: 'SAFETY', content: { parts: [] } }] },
    { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'not json' }] } }] },
  ];
  for (const body of badResponses) {
    globalThis.fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url === GEMINI_URL) {
        return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return realFetch(input, init);
    };
    const res = await callCapture({ text: 'File reply Friday', today: '2026-12-25' }, 'good');
    assert.equal(res.status, 502);
  }
});
