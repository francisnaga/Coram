/** Sends the app's real request to Google in a few variations, to see which ones answer. */
/// <reference path="../src/types/express.d.ts" />
import { start } from './run';

type Body = Record<string, unknown>;
const real = globalThis.fetch;
const key = process.env.GEMINI_API_KEY ?? '';

/** The exact body the app builds for an ordinary message. */
const capture = async () => {
  let seen: Body | undefined;
  globalThis.fetch = async (input, init) => {
    if (!String(input instanceof Request ? input.url : input).includes('generativelanguage')) return real(input, init);
    seen = JSON.parse(String(init?.body)) as Body;
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ functionCall: { name: 'propose', args: { reply: 'ok', items: [] } } }] } }] }));
  };
  const app = await start();
  await app.say({ text: 'Move the Obi hearing to next week Friday.' });
  app.stop();
  globalThis.fetch = real;
  return seen!;
};

const main = async () => {
  if (!key) return console.log('::notice::No key.');
  const full = await capture();
  const tiny: Body = { contents: [{ role: 'user', parts: [{ text: 'Reply with the word ready.' }] }] };
  const low = { generationConfig: { thinkingConfig: { thinkingLevel: 'low' } } };
  const tries: [string, string, Body][] = [
    ['one word, main model', 'gemini-3.8-flash', tiny],
    ['one word, main model, low thinking', 'gemini-3.8-flash', { ...tiny, ...low }],
    ['app request, main model, low thinking', 'gemini-3.8-flash', { ...full, ...low }],
    ['app request, main model as today', 'gemini-3.8-flash', full],
    ['app request, gemini-3.6-flash', 'gemini-3.6-flash', full],
    ['app request, gemini-3.6-flash, low thinking', 'gemini-3.6-flash', { ...full, ...low }],
  ];
  const lines: string[] = [];
  for (const [name, model, body] of tries) {
    const began = Date.now();
    let outcome: string;
    try {
      const response = await real(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST', signal: AbortSignal.timeout(120_000),
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body),
      });
      const text = await response.text();
      outcome = response.ok ? `answered ${response.status}` : `${response.status} ${text.replace(/AIza[\w-]+|\d{9,}/g, '…').replace(/\s+/g, ' ').slice(0, 160)}`;
    } catch (error) {
      outcome = error instanceof Error ? error.name : 'failed';
    }
    lines.push(`${name}: ${outcome} after ${Math.round((Date.now() - began) / 1000)}s`);
    console.log(lines[lines.length - 1]);
    await new Promise((resolve) => setTimeout(resolve, 13_000));
  }
  console.log(`::notice title=Why::${lines.join('%0A')}`);
};

void main();
