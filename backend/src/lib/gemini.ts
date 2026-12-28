/** Gemini's side of the Clerk: the same tools Claude gets, spoken in Google's format. */
import { HttpError } from './http';

export type ClerkTool = { name: string; description: string; input_schema: object };
export type ToolOutput = { output: string; failed: boolean };
type Part = { text?: string; thought?: boolean; functionCall?: { id?: string; name: string; args?: unknown } };

type Ask = {
  key: string;
  model: string;
  system: string;
  tools: ClerkTool[];
  contents: { role: 'user' | 'model'; parts: unknown[] }[];
  run: (name: string, input: unknown) => Promise<ToolOutput>;
  /** Models to ask when the first is overloaded, out of allowance or silent: a comma-separated list, in order. */
  backup?: string | undefined;
  onBackup?: () => void;
};

const URL_BASE = 'https://generativelanguage.googleapis.com/v1beta/models/';

/** One call to Gemini. A server hiccup is tried once more; a used-up quota is said plainly. */
export const callGemini = async (key: string, model: string, body: object, timeoutMs: number, retry = true): Promise<Response> => {
  const send = () => fetch(`${URL_BASE}${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    signal: AbortSignal.timeout(Math.max(5_000, timeoutMs)),
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify(body),
  });
  let reply: Response;
  try {
    reply = await send();
    if (retry && reply.status >= 500) reply = await send();
  } catch (error) {
    console.error('Gemini did not answer:', model, error instanceof Error ? error.name : 'error');
    throw new HttpError(504, 'The AI took too long to answer. Nothing was changed. Try again.');
  }
  if (reply.status === 429) {
    const why = await reply.text();
    console.error('Gemini quota:', why.slice(0, 500));
    throw new HttpError(429, /PerDay/i.test(why)
      ? 'The AI has used up today\u2019s allowance on the Gemini key. It resets overnight, or turn on billing for the key.'
      : 'The AI is getting too many requests. Wait a minute, then send it again.');
  }
  return reply;
};

/**
 * Returns what the model passed to `propose`, or its plain words. Returns null when
 * Google rejects the request itself, so the caller can fall back to a simpler one.
 */
/** When the main model last failed, so the next messages do not each wait for it again. */
const resting = new Map<string, number>();

export const askGemini = async (ask: Ask): Promise<unknown> => {
  const { backup, onBackup, model, contents } = ask;
  const end = Date.now() + 62_000;
  const chain = [...new Set([model, ...(backup ?? '').split(',').map((m) => m.trim()).filter(Boolean)])];
  for (let i = 0; ; i++) {
    const name = chain[i]!;
    const last = i === chain.length - 1;
    if (!last && (resting.get(name) ?? 0) > Date.now()) continue;
    if (i > 0) onBackup?.();
    try {
      // Each gets a fresh conversation: thought signatures from one model mean nothing to another.
      // The first gets no second try, because a failed request still counts against the daily allowance.
      return await converse(ask, name, [...contents], last ? end : Math.min(end, Date.now() + (i === 0 ? 15_000 : 20_000)), i > 0 || last);
    } catch (error) {
      if (last || !(error instanceof HttpError)) throw error;
      resting.set(name, Date.now() + (i === 0 ? 15 : 2) * 60_000);
    }
  }
};

const converse = async ({ key, system, tools, run }: Ask, model: string, contents: Ask['contents'], deadline: number, retry: boolean): Promise<unknown> => {
  const rounds = 6;
  let empty = 0;
  for (let round = 0; round < rounds; round++) {
    const reply = await callGemini(key, model, {
      systemInstruction: { parts: [{ text: system }] },
      tools: [{ functionDeclarations: tools.map((t) => ({ name: t.name, description: t.description, parametersJsonSchema: t.input_schema })) }],
      // Every turn is a tool call, so the answer always arrives in the same shape. The last turn must be the answer.
      toolConfig: { functionCallingConfig: { mode: 'ANY', ...(round === rounds - 1 ? { allowedFunctionNames: ['propose'] } : {}) } },
      contents,
    }, deadline - Date.now(), retry);
    if (reply.status === 400) {
      console.error('Gemini rejected the tool request:', (await reply.text()).slice(0, 500));
      return null;
    }
    if (!reply.ok) {
      console.error('Gemini answered', reply.status, model, (await reply.text()).slice(0, 300));
      throw new HttpError(502, 'The Gemini AI service did not respond. Try again.');
    }
    const body = await reply.json() as { candidates?: { content?: { parts?: Part[] } }[] };
    const content = body.candidates?.[0]?.content;
    const parts = content?.parts ?? [];
    const calls = parts.flatMap((p) => (p.functionCall ? [p.functionCall] : []));
    const proposal = calls.find((c) => c.name === 'propose');
    if (proposal) return proposal.args ?? {};
    if (!calls.length) {
      const said = parts.filter((p) => !p.thought).map((p) => p.text ?? '').join('').trim();
      if (!said) {
        // Gemini now and then returns an empty or garbled turn; asking again usually works.
        if (empty++ === 0) continue;
        throw new HttpError(502, 'The AI sent back an empty answer. Nothing was changed. Try again.');
      }
      try {
        return JSON.parse(said);
      } catch {
        return { reply: said, followUps: [], items: [] };
      }
    }
    const answers = [];
    for (const call of calls) {
      const { output, failed } = await run(call.name, call.args ?? {});
      answers.push({ functionResponse: { ...(call.id ? { id: call.id } : {}), name: call.name, response: failed ? { error: output } : { result: output } } });
    }
    // The model's turn goes back untouched: Gemini 3 refuses it without its thought signatures.
    contents.push({ role: 'model', parts }, { role: 'user', parts: answers });
  }
  throw new HttpError(502, 'That took too long. Ask for one thing at a time.');
};
