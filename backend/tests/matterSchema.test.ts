import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createMatterPartySchema,
  createMatterSchema,
  updateMatterSchema,
} from '../src/schemas/matterSchema';

const matterTypeId = '550e8400-e29b-41d4-a716-446655440000';
const clientId = '550e8400-e29b-41d4-a716-446655440001';

test('create matter accepts a valid title, type, and optional client', () => {
  const parsed = createMatterSchema.parse({
    title: 'Estate administration for the Okafor family',
    matterTypeId,
    priority: 'high',
    clientId,
  });

  assert.equal(parsed.matterTypeId, matterTypeId);
  assert.equal(parsed.priority, 'high');
  assert.equal(parsed.clientId, clientId);
});

test('create matter rejects short titles and invalid identifiers', () => {
  assert.equal(createMatterSchema.safeParse({
    title: 'No',
    matterTypeId,
  }).success, false);

  assert.equal(createMatterSchema.safeParse({
    title: 'Valid matter title',
    matterTypeId: 'not-a-uuid',
  }).success, false);
});

test('matter update requires at least one editable field', () => {
  assert.equal(updateMatterSchema.safeParse({}).success, false);
  assert.equal(updateMatterSchema.safeParse({ status: 'on_hold' }).success, true);
  assert.equal(updateMatterSchema.safeParse({ status: 'deleted' }).success, false);
});

test('matter party validates party name, type, role, and optional client link', () => {
  const parsed = createMatterPartySchema.parse({
    partyName: 'Amina Okeke',
    partyType: 'individual',
    relationshipRole: 'Respondent',
    clientId,
    isPrimary: true,
  });

  assert.equal(parsed.isPrimary, true);
  assert.equal(parsed.relationshipRole, 'Respondent');
});

test('matter party rejects invalid role or client identifier', () => {
  assert.equal(createMatterPartySchema.safeParse({
    partyName: 'Amina Okeke',
    relationshipRole: 'R',
  }).success, false);

  assert.equal(createMatterPartySchema.safeParse({
    partyName: 'Amina Okeke',
    relationshipRole: 'Respondent',
    clientId: 'invalid',
  }).success, false);
});
