/** Read-only look-ups for the Clerk, run with the caller's own client so row-level security applies. */
import type { Db } from './http';
import { searchPattern } from './http';

export const lookUpTool = {
  name: 'look_up',
  description: 'Search this firm’s records, including past and completed ones. Use it before answering any question about records that are not already listed, and before saying something does not exist.',
  input_schema: {
    type: 'object',
    additionalProperties: false,
    required: ['area', 'query', 'from', 'to'],
    properties: {
      area: { type: 'string', enum: ['diary', 'tasks', 'matters', 'matter_file', 'clients'] },
      query: { type: 'string', description: 'Words to match in a title or name; for matters also a party name or reference. Empty for all' },
      from: { type: 'string', description: 'YYYY-MM-DD for diary and tasks, or empty' },
      to: { type: 'string', description: 'YYYY-MM-DD for diary and tasks, or empty' },
    },
  },
};

export const mailTool = {
  name: 'search_email',
  description: 'Search the user’s Gmail (read only). query uses Gmail search syntax; empty means the last 7 days of the inbox.',
  input_schema: {
    type: 'object', additionalProperties: false, required: ['query'],
    properties: { query: { type: 'string' } },
  },
};

export type LookUp = { area: 'diary' | 'tasks' | 'matters' | 'matter_file' | 'clients'; query?: string; from?: string; to?: string };
const day = /^\d{4}-\d{2}-\d{2}$/;

type MatterRow = { reference?: string; title?: string; matter_parties?: { party_name?: string }[] | null };
const FILLER = new Set(['v', 'vs', 'versus', 'and', 'the', 'of', 'in', 're', 'matter', 'case', 'file', 'suit', 'no', 'mr', 'mrs', 'ms', 'chief', 'dr']);

/**
 * Lawyers name a file by a party or a number as often as by its title, so match all
 * three here. Keeps the rows that match the most words.
 */
export const matchMatters = <T extends MatterRow>(rows: T[], query: string): T[] => {
  const words = query.toLowerCase().split(/[\s,.;:()"'\u2019]+/).filter((w) => w.length > 1 && !FILLER.has(w));
  if (!words.length) return rows;
  const scored = rows.map((row) => {
    const text = [row.reference, row.title, ...(row.matter_parties ?? []).map((p) => p.party_name)].join(' ').toLowerCase();
    return { row, hits: words.filter((w) => text.includes(w)).length };
  });
  const best = Math.max(0, ...scored.map((x) => x.hits));
  return best ? scored.filter((x) => x.hits === best).map((x) => x.row) : [];
};

/** Returns rows; the caller turns them into keys the model can act on. */
export const lookUp = async (db: Db, firmId: string, ask: LookUp): Promise<Record<string, unknown>[]> => {
  const like = ask.query?.trim() ? searchPattern(ask.query.trim()) : '';
  const from = day.test(ask.from ?? '') ? `${ask.from}T00:00:00+01:00` : '';
  const to = day.test(ask.to ?? '') ? `${ask.to}T23:59:59+01:00` : '';
  let query;
  if (ask.area === 'diary') {
    query = db.from('diary_events').select('id, title, description, event_type, starts_at, all_day, location, status, verification_status, matter_id, assigned_to_membership_id')
      .eq('firm_id', firmId).order('starts_at', { ascending: Boolean(from) }).limit(40);
    if (like) query = query.ilike('title', like);
    if (from) query = query.gte('starts_at', from);
    if (to) query = query.lte('starts_at', to);
  } else if (ask.area === 'tasks') {
    query = db.from('tasks').select('id, title, status, priority, due_at, matter_id, assigned_to_membership_id')
      .eq('firm_id', firmId).order('updated_at', { ascending: false }).limit(40);
    if (like) query = query.ilike('title', like);
    if (from) query = query.gte('due_at', from);
    if (to) query = query.lte('due_at', to);
  } else if (ask.area === 'clients') {
    query = db.from('clients').select('id, name, contact_info, archived_at').eq('firm_id', firmId).limit(40);
    if (like) query = query.ilike('name', like);
  } else {
    query = db.from('matters').select('id, reference, title, status, priority, description, matter_parties(party_name, relationship_role), matter_assignments(membership_id, assignment_role, revoked_at)')
      .eq('firm_id', firmId).order('updated_at', { ascending: false }).limit(500);
  }
  const { data, error } = await query;
  if (error) throw new Error('That search failed.');
  const rows = Array.isArray(data) ? data as Record<string, unknown>[] : [];
  if (ask.area !== 'matters' && ask.area !== 'matter_file') return rows;
  return matchMatters(rows, ask.query ?? '').slice(0, ask.area === 'matter_file' ? 3 : 40);
};
