/**
 * Checks in plain code on what the model proposes and says. A model can be certain
 * and wrong, so none of these rely on how sure it claims to be.
 */

const COMMON = new Set(('the and for with that this have has had was were are will can not you they them our your his her its about please '
  + 'mark done task tasks make made move push from into onto set put add new all every change update close remove delete cancel archive '
  + 'hearing mention meeting appointment matter file case suit court deadline diary entry client urgent high low normal priority '
  + 'today tonight tomorrow yesterday next last week month day date time morning afternoon evening '
  + 'monday tuesday wednesday thursday friday saturday sunday '
  + 'january february march april may june july august september october november december').split(' '));

const tokens = (text: string) => text.toLowerCase().replace(/['’]s\b/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);

export type Candidate = { id: string; title: string; context: string };

/**
 * Names another record that fits the user's words at least as well as the chosen one.
 * Words in a record's own title count double those from its matter and parties.
 */
export const alsoFits = (said: string, chosen: string, candidates: Candidate[]): string | undefined => {
  const words = [...new Set(tokens(said).filter((w) => w.length > 2 && !COMMON.has(w)))];
  const score = (c: Candidate) => {
    const own = new Set(tokens(c.title));
    const around = new Set(tokens(c.context));
    return words.reduce((sum, w) => sum + (own.has(w) ? 2 : around.has(w) ? 1 : 0), 0);
  };
  const target = candidates.find((c) => c.id === chosen);
  if (!target) return undefined;
  const mine = score(target);
  const rival = candidates.filter((c) => c.id !== chosen).map((c) => ({ c, points: score(c) })).sort((a, b) => b.points - a.points)[0];
  return rival && rival.points > 0 && rival.points >= mine ? rival.c.title : undefined;
};

const WHEN = new RegExp('\\d|\\b(today|tonight|tomorrow|tomoro|tmrw|2morrow|2moro|yesterday|morning|afternoon|evening|noon|midnight|'
  + '(mon|tues|wednes|thurs|fri|satur|sun)day|mon|tues?|wed|thur?s?|fri|days?|weeks?|months?|years?|fortnight|weekend|next|end of|soon|asap|immediately|'
  + 'january|february|march|april|june|july|august|september|october|november|december|'
  + 'first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|[a-z]+teenth|twentieth|thirtieth)\\b', 'i');

/** Whether the words give any hint of a date or time. */
export const saidWhen = (said: string) => WHEN.test(said);

const CITES = /\b(section\s+\d|s\.\s?\d|cap\.?\s?[a-z]?\s?\d|order\s+\d+,?\s+rule|NWLR|LPELR)/i;
const ASKS_TO_SEND = /^\s*(please\s+)?(e-?mail|text|whatsapp|sms|send\b[^.?!]{0,40}\b(e-?mail|message|text))\b/i;

/** Plain text, without the model's own record keys, and honest about what it did not do. */
export const tidyReply = (reply: string | undefined, asked: string) => {
  if (!reply) return reply;
  let out = reply
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/^#{1,4}\s+/gm, '')
    .replace(/\((?:[TEMCY]\d{1,3},\s*)+/g, '(')
    .replace(/\s?\([TEMCY]\d{1,3}\)/g, '')
    .replace(/,\s*[TEMCY]\d{1,3}(?=[),])/g, '')
    .replace(/\b[TEMCY]\d{1,3}(?::\s*| (?=[A-Z]))/g, '');
  if (ASKS_TO_SEND.test(asked) && !/can(?:not|'t|’t)|unable/i.test(out)) out = `I cannot send messages, so you will need to send this yourself. ${out}`;
  if (CITES.test(out) && !/\b(verify|confirm|check)\b/i.test(out)) out = `${out}\n\nCheck this citation against the law itself before relying on it. It was not looked up.`;
  return out;
};

/**
 * The words name somebody (a capital inside a sentence) and share nothing with this record.
 * "File the reply" names nobody, so whatever the model chose from context stands.
 */
export const aboutSomeoneElse = (said: string, record: string, staff: string[]) => {
  const spoken = new Set(tokens(said));
  if (tokens(record).some((w) => w.length > 2 && !COMMON.has(w) && spoken.has(w))) return false;
  const ours = new Set(staff.flatMap(tokens));
  const names = said.match(/(?<!^|[.!?\n]\s*)\b\p{Lu}\p{Ll}{2,}/gmu) ?? [];
  return names.some((n) => !COMMON.has(n.toLowerCase()) && !ours.has(n.toLowerCase()));
};

/** A tappable reply is sent as the user's words, so the assistant's own question must never be one. */
export const asksTheUser = (chip: string, reply: string) => /\?\s*$/.test(chip)
  && (reply.toLowerCase().includes(chip.trim().toLowerCase())
    || /^\s*(which|do you|did you|would you|are you|is this|is it|should i|shall i|can you (confirm|tell))\b|\b(this|it) (relate|belong)/i.test(chip));
