/// <reference path="../src/types/express.d.ts" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matchMatters } from '../src/lib/lookup';
import { askGemini, callGemini } from '../src/lib/gemini';
import { BOLA, day } from '../eval/chambers';
import { start } from '../eval/run';

const rows = [
  { reference: 'CH/2026/004', title: 'Land dispute at Lekki', matter_parties: [{ party_name: 'Chief Emeka Obi' }, { party_name: 'Bello Holdings' }] },
  { reference: 'CH/2026/011', title: 'Obi tenancy recovery', matter_parties: [{ party_name: 'Ngozi Obi' }] },
  { reference: 'CH/2026/012', title: 'Adeyemi probate', matter_parties: null },
];

test('a matter is found by party name, suit reference, or how a lawyer says it', () => {
  assert.deepEqual(matchMatters(rows, 'Bello').map((r) => r.reference), ['CH/2026/004']);
  assert.deepEqual(matchMatters(rows, 'CH/2026/012').map((r) => r.reference), ['CH/2026/012']);
  assert.deepEqual(matchMatters(rows, 'Obi v. Bello').map((r) => r.reference), ['CH/2026/004']);
  assert.equal(matchMatters(rows, 'the Obi matter').length, 2);
  assert.equal(matchMatters(rows, 'Okafor').length, 0);
  assert.equal(matchMatters(rows, '').length, 3);
});

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const answering = async (replies: Response[], run: () => Promise<unknown>) => {
  const real = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; return replies.shift()!; };
  try { return { value: await run(), calls }; } finally { globalThis.fetch = real; }
};
const ask = () => askGemini({ key: 'k', model: 'm', system: 's', tools: [], contents: [], run: async () => ({ output: '', failed: false }) });
const proposal = (items?: unknown[]) => reply(200, { candidates: [{ content: { parts: [{ functionCall: { name: 'propose', args: { reply: 'ok', ...(items ? { items } : {}) } } }] } }] });

test('Gemini: an empty answer or a server error is tried once more', async () => {
  const empty = await answering([reply(200, { candidates: [{}] }), proposal()], ask);
  assert.deepEqual(empty, { value: { reply: 'ok' }, calls: 2 });
  const flaky = await answering([reply(503, {}), proposal()], ask);
  assert.deepEqual(flaky, { value: { reply: 'ok' }, calls: 2 });
});

test('Gemini: a used-up daily quota is said plainly and not retried', async () => {
  let calls = 0;
  const real = globalThis.fetch;
  globalThis.fetch = async () => { calls++; return reply(429, { error: { details: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] } }); };
  try {
    await assert.rejects(callGemini('k', 'm', {}, 5000), (e: Error & { status?: number }) => e.status === 429 && /today/.test(e.message));
    assert.equal(calls, 1);
  } finally { globalThis.fetch = real; }
});

type Card = { kind: string; date?: string; time?: string; memberId: string; auto?: boolean; unsure?: string };

/** The real route, on the made-up chambers, with Gemini answering as scripted. */
const cardFor = async (text: string, item: Record<string, unknown>): Promise<Card> => {
  const app = await start();
  const real = globalThis.fetch;
  process.env.GEMINI_API_KEY = 'k';
  globalThis.fetch = async (input, init) => String(input instanceof Request ? input.url : input).includes('generativelanguage')
    ? proposal([{ confidence: 95, source: text, title: 'x', ...item }])
    : real(input, init);
  try {
    const response = await app.say({ text });
    assert.equal(response.status, 200);
    return (await response.json() as { data: Card[] }).data[0]!;
  } finally {
    globalThis.fetch = real;
    app.stop();
  }
};

test('a hearing moved to a new day keeps its time, and is never said to change hands', async () => {
  const moved = await cardFor('Move the Okonkwo hearing', { kind: 'reschedule_diary_event', eventRef: 'E1', date: day(10) });
  assert.equal(moved.time, '09:00');
  assert.equal(moved.auto, true);
  const handed = await cardFor('Give the Okonkwo hearing to Ada', { kind: 'reschedule_diary_event', eventRef: 'E1', assignee: 'Ada', assigneeRef: 'P1' });
  assert.equal(handed.memberId, BOLA);
  assert.notEqual(handed.auto, true);
  assert.match(handed.unsure!, /cannot change who handles/);
});

test('a change that would save nothing, or wipe contact details, waits for a person', async () => {
  const empty = await cardFor('Add a note to the Okonkwo file', { kind: 'update_matter', matterRef: 'M1' });
  assert.notEqual(empty.auto, true);
  assert.match(empty.unsure!, /Nothing on this matter/);
  const phone = await cardFor('New number 0805 111 2222', { kind: 'update_client', clientRef: 'C1', contactInfo: '0805 111 2222' });
  assert.notEqual(phone.auto, true);
  assert.match(phone.unsure!, /replaces/);
});

test('Gemini: the backup model answers when the main one is overloaded, and says so', async () => {
  const asked: string[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (input) => {
    asked.push(String(input));
    return asked.length === 1 ? reply(503, {}) : proposal();
  };
  let backedUp = false;
  try {
    const value = await askGemini({ key: 'k', model: 'main', backup: 'spare', onBackup: () => { backedUp = true; }, system: 's', tools: [], contents: [], run: async () => ({ output: '', failed: false }) });
    assert.deepEqual(value, { reply: 'ok' });
  } finally { globalThis.fetch = real; }
  assert.equal(backedUp, true);
  assert.equal(asked.length, 2);
  assert.match(asked[1]!, /spare/);
});
