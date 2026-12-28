/// <reference path="../src/types/express.d.ts" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { aboutSomeoneElse, asksTheUser } from '../src/lib/guards';
import { matchMatters } from '../src/lib/lookup';
import { askGemini, callGemini } from '../src/lib/gemini';
import { ADA, BOLA, day, writes } from '../eval/chambers';
import { alsoFits, saidWhen, tidyReply } from '../src/lib/guards';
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

type Card = { kind: string; date?: string; time?: string; memberId: string; handover?: boolean; auto?: boolean; unsure?: string };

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

test('a hearing moved to a new day keeps its time, and changes hands only when asked', async () => {
  const moved = await cardFor('Move the Okonkwo hearing', { kind: 'reschedule_diary_event', eventRef: 'E1', date: day(10) });
  assert.equal(moved.time, '09:00');
  assert.equal(moved.auto, true);
  const handed = await cardFor('Give the Okonkwo hearing to Ada', { kind: 'reschedule_diary_event', eventRef: 'E1', assignee: 'Ada', assigneeRef: 'P1' });
  assert.equal(handed.memberId, ADA);
  assert.equal(handed.handover, true);
  assert.equal(handed.time, '09:00');
  assert.equal(handed.auto, true);
  const unasked = await cardFor('Move the Okonkwo hearing with Ada', { kind: 'reschedule_diary_event', eventRef: 'E1', date: day(10), assignee: 'Ada', assigneeRef: 'P1' });
  assert.notEqual(unasked.auto, true);
  assert.match(unasked.unsure!, /also hands it to Ada/);
  const outsider = await cardFor('Give the tenancy mention to Bola', { kind: 'reschedule_diary_event', eventRef: 'E2', assignee: 'Bola', assigneeRef: 'P2' });
  assert.equal(outsider.memberId, ADA);
  assert.match(outsider.unsure!, /no access/);
});

test('handing an entry over writes only the handover, and a date change writes both', async () => {
  const app = await start();
  try {
    writes.length = 0;
    assert.equal((await app.patch('/api/diary/00000000-0000-4000-8000-000000000301', { assignedToMembershipId: ADA })).status, 200);
    assert.deepEqual(writes, ['assign_diary_event']);
    writes.length = 0;
    await app.patch('/api/diary/00000000-0000-4000-8000-000000000301', { startsAt: new Date().toISOString(), assignedToMembershipId: ADA });
    assert.deepEqual(writes, ['update_diary_event', 'assign_diary_event']);
  } finally { app.stop(); }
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

test('a sure but wrong choice of record is caught in code', async () => {
  const wrong = await cardFor("I've served the notice to quit on Bakare.", { kind: 'update_task', taskRef: 'T1', status: 'completed', confidence: 100 });
  assert.notEqual(wrong.auto, true);
  assert.match(wrong.unsure!, /notice to quit/);
  const right = await cardFor("I've served the notice to quit on Bakare.", { kind: 'update_task', taskRef: 'T2', status: 'completed' });
  assert.equal(right.auto, true);
  const either = await cardFor('Move the Obi hearing to next week Friday', { kind: 'reschedule_diary_event', eventRef: 'E2', date: day(12) });
  assert.notEqual(either.auto, true);
  assert.match(either.unsure!, /also fits/);
});

test('a date nobody said is not saved', async () => {
  const task = await cardFor('Remind me to file the appeal in the Bello matter', { kind: 'task', date: day(9) });
  assert.equal(task.date, undefined);
});

test('the wording checks', () => {
  const pool = [{ id: 'a', title: 'Client meeting with Alhaji Bello', context: 'Bello land dispute' }, { id: 'b', title: 'File reply (Bello)', context: 'Bello land dispute Alhaji Musa Bello' }];
  assert.equal(alsoFits('Delete my meeting with Alhaji Bello', 'a', pool), undefined);
  assert.equal(saidWhen('file the appeal in the Bello matter'), false);
  for (const said of ['on Friday', 'by the fourteenth', 'in two weeks', 'tomorrow']) assert.equal(saidWhen(said), true, said);
  assert.equal(tidyReply('**Overdue:** claim (T1, high, due today, M1 Okonkwo)', 'what is overdue'), 'Overdue: claim (high, due today, Okonkwo)');
  assert.match(tidyReply('Six years, under Section 8(1)(a).', 'limitation?')!, /Check this citation/);
  assert.match(tidyReply('Here is the wording.', 'Email Mrs Okonkwo the date')!, /cannot send/);
});

test('Gemini: after the main model fails, the next message goes straight to the backup', async () => {
  const asked: string[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (input) => { asked.push(String(input)); return asked.length === 1 ? reply(503, {}) : proposal(); };
  const once = () => askGemini({ key: 'k', model: 'tired', backup: 'spare', system: 's', tools: [], contents: [], run: async () => ({ output: '', failed: false }) });
  try { await once(); await once(); } finally { globalThis.fetch = real; }
  assert.equal(asked.length, 3);
  assert.match(asked[2]!, /spare/);
});

test('a new phone number is warned about for the right reason', async () => {
  const card = await cardFor("Mrs Okonkwo's new number is 0805 111 2222", { kind: 'update_client', clientRef: 'C1', matter: 'Mrs Ifeoma Okonkwo', contactInfo: '0805 111 2222' });
  assert.notEqual(card.auto, true);
  assert.match(card.unsure!, /replaces/);
});

test("the Clerk's own question is never offered as the user's reply", () => {
  assert.equal(asksTheUser('Which matter does this relate to?', 'Which matter does this relate to?'), true);
  assert.equal(asksTheUser('Should I set a reminder?', ''), true);
  assert.equal(asksTheUser('What is overdue?', 'Done.'), false);
  assert.equal(asksTheUser('Okeke v. Eze', 'Which matter?'), false);
});

test('words about someone else do not file under whichever matter was picked', () => {
  const said = "I've served the notice to quit on Bakare";
  assert.equal(aboutSomeoneElse(said, 'MAT-2026-00001 Landis Boots Matter', []), true);
  assert.equal(aboutSomeoneElse(said, 'CH/2026/007 Possession of shop Tunde Bakare', []), false);
  assert.equal(aboutSomeoneElse('File the reply', 'M-1 Okafor', []), false);
  assert.equal(aboutSomeoneElse('Ask Bola to draft it', 'M-1 Okafor', ['Bola Adeyemi']), false);
});

test('Gemini: a third model is tried when the first two are overloaded', async () => {
  const asked: string[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (input) => { asked.push(String(input)); return String(input).includes('third') ? proposal() : reply(503, {}); };
  try {
    const value = await askGemini({ key: 'k', model: 'first', backup: 'second, third', system: 's', tools: [], contents: [], run: async () => ({ output: '', failed: false }) });
    assert.deepEqual(value, { reply: 'ok' });
  } finally { globalThis.fetch = real; }
  assert.match(asked[asked.length - 1]!, /third/);
});

test('a second copy of something already there waits, and a cancel is not read as a handover', async () => {
  const copy = await cardFor("Make Mrs Okonkwo's witness statement urgent", { kind: 'task', title: 'Draft witness statement for Mrs Okonkwo', priority: 'urgent' });
  assert.notEqual(copy.auto, true);
  assert.match(copy.unsure!, /already exists/);
  const cancel = await cardFor('Delete my meeting with Alhaji Bello', { kind: 'cancel_diary_event', eventRef: 'E3', assignee: 'Bola', assigneeRef: 'P2' });
  assert.equal(cancel.unsure, undefined);
});
