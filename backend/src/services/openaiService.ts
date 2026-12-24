import OpenAI from 'openai';

let openaiClient: OpenAI | null = null;

/**
 * AI is optional for the core practice-management product.
 * Defer client construction until an AI capability is actually requested.
 */
const getOpenAIClient = () => {
  if (openaiClient) return openaiClient;

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error('AI features are not configured. Set OPENAI_API_KEY to enable document analysis.');
  }

  openaiClient = new OpenAI({ apiKey });
  return openaiClient;
};

export const generateEmbedding = async (text: string) => {
  const openai = getOpenAIClient();
  const response = await openai.embeddings.create({
    model: 'text-embedding-3-large',
    input: text,
    dimensions: 1536,
  });

  const embedding = response.data?.[0]?.embedding;
  if (!embedding) {
    throw new Error('Embedding provider returned an empty response');
  }

  return embedding;
};

export const generateChatResponseStream = async (messages: any[]) => {
  const openai = getOpenAIClient();
  return openai.chat.completions.create({
    model: 'gpt-4o-mini',
    messages,
    stream: true,
  });
};
