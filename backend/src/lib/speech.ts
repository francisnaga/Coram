/**
 * Speech-to-text models invent words for music and silence, often repeating themselves
 * or reading back the spelling hints. Keep only what sounds like someone talking.
 */
type Segment = { text?: string; no_speech_prob?: number; avg_logprob?: number; compression_ratio?: number };

const invented = (s: Segment) => (s.compression_ratio ?? 0) > 2.4
  || (s.no_speech_prob ?? 0) > 0.8
  || ((s.no_speech_prob ?? 0) > 0.5 && (s.avg_logprob ?? 0) < -0.8)
  || (s.avg_logprob ?? 0) < -1.2;

// One long "word" three times running is a model stuck in a loop, not speech.
const looping = /([\p{L}.]{6,})(?:[\s,]+\1){2,}/iu;

const webAddress = /^(?:https?:\/\/)?(?:www\.)?[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+[\/.!]*$/iu;

export const spokenText = (body: { text?: unknown; segments?: unknown }, hint = ''): string => {
  const raw = Array.isArray(body.segments)
    ? (body.segments as Segment[]).filter((s) => !invented(s)).map((s) => (s.text ?? '').trim()).join(' ')
    : typeof body.text === 'string' ? body.text : '';
  const text = raw.trim();
  // Silence often comes back as a web address from the model's training subtitles.
  if (!text || looping.test(text) || webAddress.test(text)) return '';
  const bare = (v: string) => v.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  return hint && bare(hint).includes(bare(text)) && bare(text).split(' ').length > 2 ? '' : text;
};
