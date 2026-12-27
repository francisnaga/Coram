import assert from 'node:assert/strict';
import test from 'node:test';
import { verifyQuoteInText } from '../src/lib/docproof';
import { decide } from '../src/lib/decide';

const task = { kind: 'task', confidence: 96 };

test('acts only when sure, and never on warnings or sensitive changes', () => {
  assert.equal(decide([task], false)[0]!.auto, true);
  assert.equal(decide([{ ...task, confidence: 70 }], false)[0]!.auto, false);
  assert.equal(decide([{ ...task, unsure: 'Which one?' }], false)[0]!.auto, false);
  assert.equal(decide([{ ...task, quoteVerified: false }], false)[0]!.auto, false);
  assert.equal(decide([{ kind: 'invite_member', confidence: 100 }], false)[0]!.auto, false);
});

test('emails and photos always wait for a tap', () => {
  assert.equal(decide([task], true)[0]!.auto, false);
});

test('a sweep of removals waits, a few do not', () => {
  const cancel = { kind: 'cancel_diary_event', confidence: 99 };
  assert.ok(decide([cancel, cancel, cancel], false).every((x) => x.auto));
  assert.ok(decide([cancel, cancel, cancel, cancel], false).every((x) => !x.auto));
});

test('a different day number fails the quote check', () => {
  assert.ok(verifyQuoteInText('adjourned to 12 May for hearing', 'adjourned to 21 May for hearing'));
  assert.equal(verifyQuoteInText('adjourned to 12 May for hearing', 'adjourned to 12 May'), undefined);
});
