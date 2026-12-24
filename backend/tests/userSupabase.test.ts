import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getBearerToken } from '../src/config/userSupabase';

test('getBearerToken returns the token from a valid Bearer header', () => {
  assert.equal(getBearerToken('Bearer abc.def.ghi'), 'abc.def.ghi');
});

test('getBearerToken handles case-insensitive scheme and surrounding whitespace', () => {
  assert.equal(getBearerToken('  bearer   token-value  '), 'token-value');
});

test('getBearerToken returns null when the header is absent', () => {
  assert.equal(getBearerToken(undefined), null);
});

test('getBearerToken rejects unsupported or malformed authorization headers', () => {
  assert.equal(getBearerToken('Basic abc123'), null);
  assert.equal(getBearerToken('Bearer'), null);
  assert.equal(getBearerToken('Bearer    '), null);
});
