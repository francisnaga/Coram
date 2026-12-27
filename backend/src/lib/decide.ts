/** How sure the model must be before the app acts without asking. */
export const SURE = 90;
// Access to the chambers, legal sign-off and changes with no Undo always need a tap.
const ALWAYS_ASK: string[] = ['invite_member', 'verify_diary_event', 'adjourn_diary_event', 'add_party'];
const REMOVALS = (x: { kind: string; status?: string | undefined }) => x.kind === 'cancel_diary_event' || x.kind === 'archive_client'
  || x.status === 'cancelled' || x.status === 'archived';
type Proposed = { kind: string; status?: string | undefined; confidence: number; unsure?: string | undefined; quoteVerified?: boolean | undefined };

/** Marks what the app may save at once. Emails and photos never write by themselves. */
export const decide = <T extends Proposed>(items: T[], untrusted: boolean) => {
  // A sweep of removals is checked by a person, however sure the model is.
  const sweep = items.filter(REMOVALS).length > 3;
  return items.map((x) => ({
    ...x,
    auto: !untrusted && x.confidence >= SURE && !x.unsure && x.quoteVerified !== false
      && !ALWAYS_ASK.includes(x.kind) && !(sweep && REMOVALS(x)),
  }));
};
