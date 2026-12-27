import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import { after, before, test } from 'node:test';
import type { AddressInfo } from 'node:net';
import { createApp } from '../src/createApp';

const FIRM = '11111111-1111-4111-8111-111111111111';
let supabase: Server;
let api: Server;
let base = '';
const realFetch = globalThis.fetch;

before(async () => {
  process.env.NODE_ENV = 'test';
  delete process.env.ANTHROPIC_API_KEY;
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
    if (url.startsWith('/rest/v1/diary_events')) return send(200, []);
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
  delete process.env.ANTHROPIC_API_KEY;
  api.close();
  supabase.close();
});

const callCapture = (body: unknown, token?: string, extra: Record<string, string> = {}) => realFetch(`${base}/api/capture`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    ...extra,
    'X-Firm-Id': FIRM,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  },
  body: JSON.stringify(body),
});

test('capture requires authentication and ANTHROPIC_API_KEY', async () => {
  assert.equal((await callCapture({ text: 'Hearing Friday', today: '2026-12-25' })).status, 401);
  assert.equal((await callCapture({ text: 'Hearing Friday', today: '2026-12-25' }, 'good')).status, 503);
});

test('capture validates input before calling Anthropic', async () => {
  process.env.ANTHROPIC_API_KEY = 'test-key';
  assert.equal((await callCapture({ text: '   ', today: '2026-12-25' }, 'good')).status, 400);
});

test('capture sends Sonnet 5.6 compatible request and parses thinking + tool_use', async () => {
  process.env.ANTHROPIC_API_KEY = 'test-key';
  let capturedBody: Record<string, unknown> | undefined;
  globalThis.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url === 'https://api.anthropic.com/v1/messages') {
      capturedBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response(JSON.stringify({
        stop_reason: 'tool_use',
        content: [
          { type: 'thinking', thinking: '', signature: 'sig' },
          {
            type: 'tool_use',
            name: 'propose',
            input: {
              items: [{
                kind: 'task',
                title: 'File reply',
                date: '2026-12-28',
                time: null,
                assignee: 'Ada',
                matter: null,
                source: 'Ask Ada to file the reply on Monday',
              }],
            },
          },
        ],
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
    priority: 'normal',
    memberId: '',
    matterId: '',
    unsure: 'Who is “Ada”?',
    quoteVerified: true,
    confidence: 0,
    auto: false,
  }]);
  assert.deepEqual(capturedBody?.tool_choice, { type: 'auto' });
  const tools = capturedBody?.tools as Array<{ strict?: boolean; input_schema: { additionalProperties?: boolean } }>;
  assert.equal(tools[0]?.strict, true);
  assert.equal(tools[0]?.input_schema.additionalProperties, false);
});

test('docproof flags ungrounded quotes and Inkto [?] markers', async () => {
  process.env.ANTHROPIC_API_KEY = 'test-key';
  globalThis.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url === 'https://api.anthropic.com/v1/messages') {
      return new Response(JSON.stringify({
        stop_reason: 'tool_use',
        content: [{
          type: 'tool_use',
          name: 'propose',
          input: {
            reply: 'Found one item.',
            items: [{
              kind: 'hearing',
              title: 'Adjournment',
              date: '2027-01-12',
              time: '09:00',
              assignee: null,
              matter: null,
              source: 'Completely invented line not in text',
              priority: 'normal',
              assigneeRef: null,
              matterRef: null,
              clientRef: null,
              taskRef: null,
              matterTypeRef: null,
              contactInfo: null,
              location: null,
              status: null,
              reason: null,
              unsure: null,
            }],
          },
        }],
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return realFetch(input, init);
  };
  const res = await callCapture({ text: 'Okafor v. Bello adjourned to 12 Jan 2027.', today: '2026-12-25' }, 'good');
  assert.equal(res.status, 200);
  const payload = await res.json() as { reply?: string; data: Record<string, unknown>[] };
  assert.match(String(payload.reply), /^Not saved yet/);
  assert.equal(payload.data[0]?.quoteVerified, false);
  assert.match(String(payload.data[0]?.unsure), /did not match text verbatim/);
});

test('capture falls back to GEMINI_API_KEY when ANTHROPIC_API_KEY is unset', async () => {
  delete process.env.ANTHROPIC_API_KEY;
  process.env.GEMINI_API_KEY = 'gemini-test-key';
  let seenHeader = '';
  globalThis.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.startsWith('https://generativelanguage.googleapis.com/')) {
      seenHeader = new Headers(init?.headers).get('x-goog-api-key') ?? '';
      return new Response(JSON.stringify({
        candidates: [{
          content: {
            parts: [{
              text: JSON.stringify({
                reply: 'Added hearing to review.',
                items: [{
                  kind: 'hearing',
                  title: 'Okafor mention',
                  date: '2027-01-12',
                  time: '09:00',
                  assignee: null,
                  matter: null,
                  source: 'Okafor mention 12 January 2027 at 9',
                  priority: 'normal',
                  assigneeRef: null,
                  matterRef: null,
                  clientRef: null,
                  taskRef: null,
                  matterTypeRef: null,
                  contactInfo: null,
                  location: null,
                  status: null,
                  reason: null,
                  unsure: null,
                }],
              }),
            }],
          },
        }],
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return realFetch(input, init);
  };
  const res = await callCapture({ text: 'Okafor mention 12 January 2027 at 9', today: '2026-12-25' }, 'good');
  assert.equal(res.status, 200);
  assert.equal(seenHeader, 'gemini-test-key');
  const payload = await res.json() as { reply?: string; data: Record<string, unknown>[] };
  assert.match(String(payload.reply), /^Not saved yet/);
  assert.equal(payload.data[0]?.quoteVerified, true);
  delete process.env.GEMINI_API_KEY;
});

test('saves by itself only when the chat holds no outside words', async () => {
  process.env.ANTHROPIC_API_KEY = 'test-key';
  globalThis.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url === 'https://api.anthropic.com/v1/messages') {
      return new Response(JSON.stringify({
        stop_reason: 'tool_use',
        content: [{ type: 'tool_use', name: 'propose', input: { items: [{ kind: 'task', title: 'File reply', source: 'File the reply', confidence: 99 }] } }],
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return realFetch(input, init);
  };
  const ask = async (outside: boolean) => {
    const res = await callCapture({ text: 'File the reply', today: '2026-12-27', outside }, 'good');
    return (await res.json() as { data: { auto: boolean }[] }).data[0]!.auto;
  };
  assert.equal(await ask(false), true);
  assert.equal(await ask(true), false);
});

test('capture returns 502 on schema_enforcement_failed or max_tokens', async () => {
  process.env.ANTHROPIC_API_KEY = 'test-key';
  for (const stopReason of ['max_tokens', 'schema_enforcement_failed']) {
    globalThis.fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url === 'https://api.anthropic.com/v1/messages') {
        return new Response(JSON.stringify({
          stop_reason: stopReason,
          content: [{ type: 'tool_use', name: 'propose', input: { items: [] } }],
        }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return realFetch(input, init);
    };
    const res = await callCapture({ text: 'File reply Friday', today: '2026-12-25' }, 'good');
    assert.equal(res.status, 502);
  }
});

test('capture resolves people and matters, and keeps the assignment rules', async () => {
  process.env.ANTHROPIC_API_KEY = 'test-key';
  const ADA = '33333333-3333-4333-8333-333333333333';
  const MATTER = '44444444-4444-4444-8444-444444444444';
  const json = (value: unknown) => new Response(JSON.stringify(value), { status: 200, headers: { 'content-type': 'application/json' } });
  const item = (assigneeRef: string, matterRef: string | null) => ({
    kind: 'task', title: 'File reply', date: null, time: null, assignee: null, matter: null,
    source: 'File the reply', priority: 'high', assigneeRef, matterRef, reason: 'Leads the matter', unsure: null,
  });
  let access: unknown[] = [];
  let prompt = '';
  globalThis.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes('/rpc/list_firm_members')) return json([{ membership_id: ADA, role: 'lawyer', status: 'active', display_name: 'Ada Obi', email: 'ada@x.test' }]);
    if (url.includes('/rest/v1/matters')) return json([{ id: MATTER, reference: 'M-1', title: 'Okafor', matter_parties: [], matter_assignments: access }]);
    if (url === 'https://api.anthropic.com/v1/messages') {
      prompt = String(JSON.parse(String(init?.body)).system);
      return json({ stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'propose', input: { items: [item('P1', 'M1'), item('P9', 'M9')] } }] });
    }
    return realFetch(input, init);
  };
  const read = async () => (await (await callCapture({ text: 'File the reply', today: '2026-12-25' }, 'good')).json() as { data: Record<string, string>[] }).data;

  // No access to the matter: do not assign.
  let [first, unknown] = await read();
  assert.match(prompt, /P1: Ada Obi, lawyer/);
  assert.equal(first!.matterId, MATTER);
  assert.equal(first!.memberId, '');
  assert.match(first!.unsure!, /no access/);
  // Keys that do not exist resolve to nothing.
  assert.deepEqual([unknown!.memberId, unknown!.matterId], ['', '']);

  access = [{ membership_id: ADA, assignment_role: 'lead', revoked_at: null }];
  [first] = await read();
  assert.equal(first!.memberId, ADA);
  assert.equal(first!.unsure, undefined);
});

test('transcribe needs a key, then forwards the recording', async () => {
  const send = () => realFetch(`${base}/api/capture/transcribe`, {
    method: 'POST', body: new Uint8Array([1, 2, 3]),
    headers: { 'Content-Type': 'audio/webm;codecs=opus', 'X-Firm-Id': FIRM, Authorization: 'Bearer good' },
  });
  delete process.env.TRANSCRIBE_API_KEY;
  assert.equal((await send()).status, 503);
  process.env.TRANSCRIBE_API_KEY = 'test';
  globalThis.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.startsWith('https://api.groq.com')) {
      assert.equal(((init?.body as FormData).get('file') as File).name, 'note.webm');
      return new Response(JSON.stringify({ text: ' Hearing Friday ' }), { status: 200 });
    }
    return realFetch(input, init);
  };
  const res = await send();
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { data: { text: 'Hearing Friday' } });
  delete process.env.TRANSCRIBE_API_KEY;
});

test('a quote built from earlier typed turns is not flagged, and saved cards reach the model', async () => {
  process.env.ANTHROPIC_API_KEY = 'sk-ant-test';
  let sent = '';
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input) === 'https://api.anthropic.com/v1/messages') {
      sent = String(init?.body);
      return Response.json({ stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'propose', input: {
        items: [{ kind: 'appointment', title: 'Prep session', source: 'Tomorrow at 10:00 AM Conference Room A', draftRef: 'D1' }],
      } }] });
    }
    return realFetch(input, init);
  }) as typeof fetch;
  const res = await callCapture({
    text: 'Conference Room A', today: '2026-12-25',
    history: [{ role: 'user', text: 'Tomorrow at 10:00 AM' }],
    pending: [{ draftRef: 'D1', kind: 'appointment', title: 'Prep session', saved: true }],
  }, 'good');
  const payload = await res.json() as { data: { quoteVerified?: boolean }[] };
  assert.equal(payload.data[0]?.quoteVerified, true);
  assert.ok(sent.includes('NOT saved until the person approves'));
  assert.ok(sent.includes('saved\\":true'));
});

test('the Clerk looks records up before answering, and a plain answer is not an error', async () => {
  process.env.ANTHROPIC_API_KEY = 'test-key';
  const bodies: { messages: { content: unknown }[] }[] = [];
  globalThis.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url !== 'https://api.anthropic.com/v1/messages') return realFetch(input, init);
    bodies.push(JSON.parse(String(init?.body)));
    const content = bodies.length === 1
      ? [{ type: 'tool_use', id: 'call_1', name: 'look_up', input: { area: 'diary', query: 'Danjuma', from: '', to: '' } }]
      : [{ type: 'text', text: 'Nothing is listed for Danjuma.' }];
    return new Response(JSON.stringify({ stop_reason: 'tool_use', content }), { status: 200 });
  };
  const res = await callCapture({ text: 'When is Danjuma next?', today: '2026-12-26' }, 'good');
  assert.equal(res.status, 200);
  const payload = await res.json() as { reply: string; steps: string[]; data: unknown[] };
  assert.equal(payload.reply, 'Nothing is listed for Danjuma.');
  assert.deepEqual(payload.steps, ['Checked the diary']);
  assert.equal(bodies.length, 2);
  assert.match(JSON.stringify(bodies[1]!.messages[bodies[1]!.messages.length - 1]!.content), /tool_result/);
});

const geminiTurn = (parts: unknown[]) => new Response(JSON.stringify({ candidates: [{ content: { role: 'model', parts } }] }), { status: 200 });
type GeminiBody = { contents: { role: string; parts: Record<string, unknown>[] }[]; tools?: { functionDeclarations: { name: string }[] }[]; toolConfig?: { functionCallingConfig: { mode: string } } };

test('Gemini can look records up and read email, keeping its thought signature', async () => {
  delete process.env.ANTHROPIC_API_KEY;
  process.env.GEMINI_API_KEY = 'gemini-test-key';
  const bodies: GeminiBody[] = [];
  const first = [
    { functionCall: { id: 'c1', name: 'look_up', args: { area: 'diary', query: 'Danjuma', from: '', to: '' } }, thoughtSignature: 'sig-1' },
    { functionCall: { id: 'c2', name: 'search_email', args: { query: 'Danjuma' } } },
  ];
  globalThis.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes('gmail.googleapis.com')) return new Response(JSON.stringify({ messages: [] }), { status: 200 });
    if (!url.startsWith('https://generativelanguage.googleapis.com/')) return realFetch(input, init);
    bodies.push(JSON.parse(String(init?.body)));
    return geminiTurn(bodies.length === 1 ? first : [{ functionCall: { name: 'propose', args: { reply: 'Nothing is listed for Danjuma.', followUps: [], items: [] } } }]);
  };
  const res = await callCapture({ text: 'Check my email, when is Danjuma next?', today: '2026-12-27' }, 'good', { 'x-google-token': 'g-token' });
  assert.equal(res.status, 200);
  const payload = await res.json() as { reply: string; steps: string[] };
  assert.equal(payload.reply, 'Nothing is listed for Danjuma.');
  assert.deepEqual(payload.steps, ['Checked the diary', 'Read your email']);
  assert.deepEqual(bodies[0]!.tools![0]!.functionDeclarations.map((f) => f.name), ['propose', 'look_up', 'search_email']);
  assert.equal(bodies[0]!.toolConfig!.functionCallingConfig.mode, 'ANY');
  const [model, answers] = bodies[1]!.contents.slice(-2);
  assert.deepEqual(model!.parts, first);
  assert.deepEqual(answers!.parts.map((p) => (p.functionResponse as { id: string }).id), ['c1', 'c2']);
  delete process.env.GEMINI_API_KEY;
});

test('if Google refuses the tools, Gemini still answers without them', async () => {
  delete process.env.ANTHROPIC_API_KEY;
  process.env.GEMINI_API_KEY = 'gemini-test-key';
  let calls = 0;
  globalThis.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (!url.startsWith('https://generativelanguage.googleapis.com/')) return realFetch(input, init);
    calls += 1;
    const body = JSON.parse(String(init?.body)) as GeminiBody;
    if (body.tools) return new Response('{"error":{"message":"bad schema"}}', { status: 400 });
    return geminiTurn([{ text: JSON.stringify({ reply: 'Good morning.', items: [] }) }]);
  };
  const res = await callCapture({ text: 'Morning', today: '2026-12-27' }, 'good');
  assert.equal(res.status, 200);
  assert.equal(((await res.json()) as { reply: string }).reply, 'Good morning.');
  assert.equal(calls, 2);
  delete process.env.GEMINI_API_KEY;
});
