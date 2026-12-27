import assert from 'node:assert/strict';
import test from 'node:test';
import { spokenText } from '../src/lib/speech';

test('drops words invented for music', () => {
  assert.equal(spokenText({ text: 'x', segments: [{ text: 'Guwon acne', no_speech_prob: 0.9 }] }), '');
  assert.equal(spokenText({ text: 'bububundoice.com bububundoice bububundoice bububundoice' }), '');
  assert.equal(spokenText({ text: 'www.feyyaz.com.br' }), '');
  assert.equal(spokenText({ text: 'Suit No. FHC/L/12' }), 'Suit No. FHC/L/12');
});

test('does not read the spelling hints back', () => {
  assert.equal(spokenText({ text: 'Ejike Efobi, Ada Obi' }, 'Ejike Efobi, Ada Obi'), '');
});

test('keeps real speech', () => {
  const said = 'Adjourn Obi and Musa to the fourth of January.';
  assert.equal(spokenText({ segments: [{ text: said, no_speech_prob: 0.02, avg_logprob: -0.2, compression_ratio: 1.2 }] }), said);
  assert.equal(spokenText({ text: 'Call Ada Obi' }, 'Ejike Efobi, Ada Obi'), 'Call Ada Obi');
});
