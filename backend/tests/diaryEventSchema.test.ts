import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createDiaryEventSchema,
  disputeDiaryEventSchema,
  updateDiaryEventSchema,
  verifyDiaryEventSchema,
} from '../src/schemas/diaryEventSchema';

const matterId = '550e8400-e29b-41d4-a716-446655440000';

test('hearing and filing deadline require a source note but matter is optional', () => {
  const valid = createDiaryEventSchema.safeParse({
    eventType: 'hearing',
    title: 'Hearing at the High Court',
    startsAt: '2026-12-29T09:00:00+01:00',
    matterId,
    sourceType: 'court_notice',
    sourceNote: 'Notice received from the court registry',
  });
  assert.equal(valid.success, true);

  const missingSource = createDiaryEventSchema.safeParse({
    eventType: 'hearing',
    title: 'Hearing at the High Court',
    startsAt: '2026-12-29T09:00:00+01:00',
    matterId,
  });
  assert.equal(missingSource.success, false);

  const missingMatter = createDiaryEventSchema.safeParse({
    eventType: 'filing_deadline',
    title: 'File counter-affidavit',
    startsAt: '2026-12-29T09:00:00+01:00',
    sourceNote: 'Deadline stated in the court order',
  });
  assert.equal(missingMatter.success, true);
});

test('ordinary appointment does not require legal-date provenance', () => {
  const parsed = createDiaryEventSchema.parse({
    eventType: 'appointment',
    title: 'Client consultation',
    startsAt: '2026-12-29T11:00:00+01:00',
    allDay: false,
  });
  assert.equal(parsed.eventType, 'appointment');
  assert.equal(parsed.allDay, false);
});

test('event creation rejects end time before start time', () => {
  const parsed = createDiaryEventSchema.safeParse({
    eventType: 'meeting',
    title: 'Meeting with counsel',
    startsAt: '2026-12-29T12:00:00+01:00',
    endsAt: '2026-12-29T11:00:00+01:00',
  });
  assert.equal(parsed.success, false);
});

test('event update requires at least one field and validates status', () => {
  assert.equal(updateDiaryEventSchema.safeParse({}).success, false);
  assert.equal(updateDiaryEventSchema.safeParse({ status: 'cancelled' }).success, true);
  assert.equal(updateDiaryEventSchema.safeParse({ status: 'deleted' }).success, false);
});

test('verification and dispute notes must be meaningful', () => {
  assert.equal(verifyDiaryEventSchema.safeParse({ verificationNote: 'Checked against the signed court notice' }).success, true);
  assert.equal(verifyDiaryEventSchema.safeParse({ verificationNote: 'OK' }).success, false);
  assert.equal(disputeDiaryEventSchema.safeParse({ disputeNote: 'The notice conflicts with the registry update' }).success, true);
  assert.equal(disputeDiaryEventSchema.safeParse({ disputeNote: 'No' }).success, false);
});
