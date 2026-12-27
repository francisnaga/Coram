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
};

/**
 * Returns what the model passed to `propose`, or its plain words. Returns null when
 * Google rejects the request itself, so the caller can fall back to a simpler one.
 */
export const askGemini = async ({ key, model, system, tools, contents, run }: Ask): Promise<unknown> => {
  const deadline = Date.now() + 50_000;
  const rounds = 6;
  for (let round = 0; round < rounds; round++) {
    const reply = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      signal: AbortSignal.timeout(Math.max(5_000, deadline - Date.now())),
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        tools: [{ functionDeclarations: tools.map((t) => ({ name: t.name, description: t.description, parametersJsonSchema: t.input_schema })) }],
        // Every turn is a tool call, so the answer always arrives in the same shape. The last turn must be the answer.
        toolConfig: { functionCallingConfig: { mode: 'ANY', ...(round === rounds - 1 ? { allowedFunctionNames: ['propose'] } : {}) } },
        contents,
      }),
    });
    if (reply.status === 400) {
      console.error('Gemini rejected the tool request:', (await reply.text()).slice(0, 500));
      return null;
    }
    if (!reply.ok) throw new HttpError(502, 'The Gemini AI service did not respond. Try again.');
    const body = await reply.json() as { candidates?: { content?: { parts?: Part[] } }[] };
    const content = body.candidates?.[0]?.content;
    const parts = content?.parts ?? [];
    const calls = parts.flatMap((p) => (p.functionCall ? [p.functionCall] : []));
    const proposal = calls.find((c) => c.name === 'propose');
    if (proposal) return proposal.args ?? {};
    if (!calls.length) {
      const said = parts.filter((p) => !p.thought).map((p) => p.text ?? '').join('').trim();
      if (!said) break;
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
