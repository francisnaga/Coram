import type { Db } from './http';
import { HttpError } from './http';

/** A warning the user can override by sending `confirmed: true`. */
export class ConfirmError extends HttpError {
  confirm = true;
  constructor(message: string) { super(409, message); }
}

const COURT = ['hearing', 'filing_deadline'];
type Existing = { id: string; title: string; assigned_to_membership_id: string | null; event_type: string };

/** Reads with the caller's own client; a failed read never blocks a save. */
export const checkDiaryEntry = async (db: Db, firmId: string, body: {
  startsAt: string; title: string; eventType: string; allDay?: boolean | undefined; assignedToMembershipId?: string | undefined;
}, ignoreId?: string) => {
  const start = new Date(body.startsAt);
  if (start.getTime() < Date.now() - 86_400_000) throw new ConfirmError('That date is in the past. Check the year, then save anyway if it is right.');
  const weekday = start.toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'Africa/Lagos' });
  if (COURT.includes(body.eventType) && (weekday === 'Saturday' || weekday === 'Sunday')) {
    throw new ConfirmError(`That date is a ${weekday}. Check the rules for the day, then save anyway if it is right.`);
  }
  const { data } = await db.from('diary_events').select('id, title, assigned_to_membership_id, event_type')
    .eq('firm_id', firmId).eq('status', 'scheduled').eq('starts_at', start.toISOString()).limit(20);
  const same = (Array.isArray(data) ? data as Existing[] : []).filter((e) => e.id !== ignoreId);
  const twin = same.find((e) => e.title.trim().toLowerCase() === body.title.trim().toLowerCase());
  if (twin) throw new ConfirmError(`“${twin.title}” is already in the diary at that time.`);
  const clash = !body.allDay && COURT.includes(body.eventType) && body.assignedToMembershipId
    ? same.find((e) => COURT.includes(e.event_type) && e.assigned_to_membership_id === body.assignedToMembershipId) : undefined;
  if (clash) throw new ConfirmError(`Clash: the same person already has “${clash.title}” at that time.`);
};

/** Handing a court date to someone who is already in court at that hour needs a second look. */
export const checkHandover = async (db: Db, firmId: string, eventId: string, assignee: string, movedTo?: string) => {
  const { data: entry } = await db.from('diary_events').select('event_type, starts_at, all_day, assigned_to_membership_id')
    .eq('firm_id', firmId).eq('id', eventId).maybeSingle();
  const e = entry as { event_type: string; starts_at: string; all_day: boolean; assigned_to_membership_id: string } | null;
  if (!e || e.all_day || e.assigned_to_membership_id === assignee || !COURT.includes(e.event_type)) return;
  const { data } = await db.from('diary_events').select('id, title, event_type').eq('firm_id', firmId).eq('status', 'scheduled')
    .eq('assigned_to_membership_id', assignee).eq('starts_at', new Date(movedTo ?? e.starts_at).toISOString()).limit(5);
  const clash = (Array.isArray(data) ? data as Existing[] : []).find((other) => other.id !== eventId && COURT.includes(other.event_type));
  if (clash) throw new ConfirmError(`Clash: that person already has “${clash.title}” at that time.`);
};

export const checkClientName = async (db: Db, firmId: string, name: string) => {
  const { data } = await db.from('clients').select('name').eq('firm_id', firmId)
    .ilike('name', name.trim().replace(/[\\%_]/g, '\\$&')).limit(5);
  const wanted = name.trim().toLowerCase();
  const twin = (Array.isArray(data) ? data as { name?: string }[] : []).find((c) => c.name?.trim().toLowerCase() === wanted);
  if (twin) throw new ConfirmError(`A client called “${twin.name}” already exists.`);
};
