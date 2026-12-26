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
      query: { type: 'string', description: 'Words to match in the title or name; empty for all' },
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
      .eq('firm_id', firmId).order('updated_at', { ascending: false }).limit(ask.area === 'matter_file' ? 3 : 40);
    if (like) query = query.ilike('title', like);
  }
  const { data, error } = await query;
  if (error) throw new Error('That search failed.');
  return Array.isArray(data) ? data as Record<string, unknown>[] : [];
};
