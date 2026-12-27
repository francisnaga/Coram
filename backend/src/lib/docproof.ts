/**
 * Deterministic verification ported from francisnaga/docproof.
 *
 * The AI model is allowed to suggest facts and quotes. Pure code decides
 * whether each quoted source actually exists in the supplied text and
 * supports any suit number, date, or naira amount mentioned in the item.
 */

const MONTHS = 'january|february|march|april|may|june|july|august|september|october|november|december';

export const DATE_RE = new RegExp(
  `\\b(?:\\d{1,2}(?:st|nd|rd|th)?(?:\\s+day\\s+of)?\\s+(?:${MONTHS}),?\\s+\\d{4}`
  + `|(?:${MONTHS})\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}`
  + `|\\d{1,2}/\\d{1,2}/(?:\\d{4}|\\d{2}))\\b`,
  'gi',
);

export const AMOUNT_RE = /(?:₦|\bNGN\s?|\bN(?=\d))\s?(\d[\d,]*(?:\.\d{2})?)/gi;

const SUIT_REF = '(?:(?:SC|CA)(?:\\.[ \\t]?|[ \\t])[A-Z0-9]+(?:/[A-Z0-9]+)*/[A-Z0-9]+|[A-Z0-9]+(?:/[A-Z0-9]+)+)';
export const SUIT_RE = new RegExp(
  `(?:\\b(?:SUIT|CHARGE|APPEAL)[ \\t]+(?:NO|NUMBER)\\b\\.?[ \\t]*:?[ \\t]*(${SUIT_REF})`
  + `|^[ \\t]*((?:SC|CA)(?:\\.[ \\t]?|[ \\t]|/)(?:[A-Z]{1,3}/)?\\d+[A-Z]?/(?:19|20)\\d{2})[ \\t]*$)`,
  'gim',
);

export const COURT_RE = /^[ \t]*IN THE ((?:[A-Z]+ )*?(?:HIGH COURT|COURT OF APPEAL|MAGISTRATE COURT|SUPREME COURT)(?: OF [A-Z]+(?: [A-Z]+)*?)?)[ \t]*(?=,|$)/gim;

export const squash = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase();

export interface ExtractedFacts {
  suitNumbers: string[];
  courts: string[];
  dates: string[];
  amounts: string[];
}

export const extractPatternFacts = (text: string): ExtractedFacts => {
  const suitNumbers = new Set<string>();
  const courts = new Set<string>();
  const dates = new Set<string>();
  const amounts = new Set<string>();

  for (const m of text.matchAll(SUIT_RE)) {
    const val = (m[1] || m[2] || '').trim();
    if (val) suitNumbers.add(val);
  }
  for (const m of text.matchAll(COURT_RE)) {
    const val = (m[1] || '').trim();
    if (val) courts.add(val);
  }
  for (const m of text.matchAll(DATE_RE)) {
    const val = m[0].trim();
    if (val) dates.add(val);
  }
  for (const m of text.matchAll(AMOUNT_RE)) {
    const val = (m[1] || '').replace(/,/g, '').replace(/\.00$/, '');
    if (val) amounts.add(val);
  }

  return {
    suitNumbers: [...suitNumbers],
    courts: [...courts],
    dates: [...dates],
    amounts: [...amounts],
  };
};

/**
 * Verify that the model's `source` quote literally exists in the user's text
 * (when text was supplied). Returns a warning string if it does not match.
 */
export const verifyQuoteInText = (sourceText: string, quote: string): string | undefined => {
  const hay = squash(sourceText);
  const needle = squash(quote);
  if (!hay || !needle) return undefined;
  if (hay.includes(needle)) return undefined;
  // Allow short ellipses or minor punctuation differences by checking key words.
  // Every number must be there as a whole number: 12 May is not 21 May.
  const tokens = (v: string) => v.match(/\p{N}+|\p{L}+/gu) ?? [];
  const have = new Set(tokens(hay));
  const words = tokens(needle).filter((w) => w.length >= 3 || /\p{N}/u.test(w));
  if (words.length > 0 && words.every((w) => have.has(w))) return undefined;
  return 'Source quote did not match text verbatim. Check before saving.';
};

/**
 * Verify that any explicit [?] illegibility marker from Inkto handwriting rules
 * triggers human review.
 */
export const hasIllegibleMarker = (text: string): boolean => /\[\?\]/.test(text);
