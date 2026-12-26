import type { Request } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';

export type Db = SupabaseClient<any, any, any>;

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export type DatabaseError = { code?: string; message?: string };

/** Map a Postgres/PostgREST error to a safe HTTP error. Raw messages are only forwarded for our own RPC validation errors. */
const SAFE_REFUSALS: Record<string, string> = {
  'Assignee must have active access to the linked matter': 'That person is not on this matter yet. Add them to the matter first, or choose someone who is.',
  'Only a principal or administrator can assign an unlinked diary event to another member': 'Only a principal or administrator can put an entry with no matter in someone else’s diary.',
  'Only a principal, administrator or clerk can assign an unlinked diary event to another member': 'Only a principal, administrator or clerk can put an entry with no matter in someone else’s diary.',
  'You do not have work access to the selected matter': 'You do not have work access to that matter.',
};

export const toHttpError = (error: DatabaseError): HttpError => {
  switch (error.code) {
    // A few of our own refusals say what to do; every other message stays private.
    case '42501': return new HttpError(403, SAFE_REFUSALS[error.message ?? ''] ?? 'You are not authorised to perform this action.');
    case '22023': return new HttpError(400, error.message || 'The request is invalid.');
    case '22P02':
    case '23514': return new HttpError(400, 'The request is invalid.');
    case '23503': return new HttpError(400, 'The request refers to a record that is not available.');
    case '23505': return new HttpError(409, 'This conflicts with an existing record.');
    case 'P0002': return new HttpError(404, 'Record not found.');
    default:
      console.error(JSON.stringify({ level: 'error', source: 'database', code: error.code, message: error.message }));
      return new HttpError(500, 'The operation could not be completed.');
  }
};

export const unwrap = <T>(result: { data: T; error: DatabaseError | null }): T => {
  if (result.error) throw toHttpError(result.error);
  return result.data;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const isUuid = (value: unknown): value is string => typeof value === 'string' && UUID.test(value);

export const idParam = (req: Request, name = 'id'): string => {
  const value = req.params[name];
  if (!isUuid(value)) throw new HttpError(400, 'Invalid identifier.');
  return value;
};

export const firmContext = (req: Request) => {
  if (!req.db || !req.firm) throw new HttpError(401, 'Authentication required');
  return { db: req.db, firmId: req.firm.id, firm: req.firm };
};

export const queryString = (req: Request, name: string): string | undefined => {
  const value = req.query[name];
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
};

export const oneOf = (value: string | undefined, allowed: readonly string[]) =>
  value && allowed.includes(value) ? value : undefined;

/** Build an ilike pattern that treats user input literally and cannot break a PostgREST filter list. */
export const searchPattern = (value: string): string =>
  '%' + value.slice(0, 100).replace(/[,()"*]/g, ' ').replace(/[\\%_]/g, '\\$&') + '%';

export const pageOf = (req: Request) => {
  const number = (name: string, fallback: number, max: number) => {
    const parsed = Number(queryString(req, name) ?? fallback);
    return Number.isInteger(parsed) && parsed >= 0 ? Math.min(parsed, max) : fallback;
  };
  const limit = number('limit', 50, 200) || 50;
  const offset = number('offset', 0, 1_000_000);
  return { limit, offset, from: offset, to: offset + limit - 1 };
};

export const listResponse = (
  result: { data: unknown[] | null; error: DatabaseError | null; count: number | null },
  page: { limit: number; offset: number },
) => {
  // PGRST103: the requested offset is past the last row.
  if (result.error && result.error.code !== 'PGRST103') throw toHttpError(result.error);
  return { data: result.data ?? [], page: { limit: page.limit, offset: page.offset, total: result.count ?? 0 } };
};
