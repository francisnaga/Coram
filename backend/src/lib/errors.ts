import { type Request, type Response } from 'express';

export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const isValidUuid = (value: unknown): value is string =>
  typeof value === 'string' && UUID_PATTERN.test(value);

export const getValidParamId = (req: Request, param = 'id'): string | null => {
  const value = req.params[param];
  return isValidUuid(value) ? value : null;
};

/**
 * Escapes characters that have special meaning in PostgREST filter syntax and
 * SQL ILIKE patterns (`\`, `%`, `_`, `,`, `(`, `)`).
 */
export const escapeIlikeSearch = (raw: string): string =>
  raw
    .trim()
    .slice(0, 100)
    .replace(/\\/g, '\\\\')
    .replace(/%/g, '\\%')
    .replace(/_/g, '\\_')
    .replace(/[,()]/g, ' ')
    .trim();

export const parsePagination = (query: Request['query'], defaultLimit = 50, maxLimit = 100) => {
  const rawLimit = typeof query.limit === 'string' ? Number.parseInt(query.limit, 10) : NaN;
  const rawOffset = typeof query.offset === 'string' ? Number.parseInt(query.offset, 10) : NaN;

  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), maxLimit) : defaultLimit;
  const offset = Number.isFinite(rawOffset) ? Math.max(rawOffset, 0) : 0;

  return { limit, offset, from: offset, to: offset + limit - 1 };
};

interface DbErrorLike {
  code?: string | undefined;
  message?: string | undefined;
}

const SAFE_DB_MESSAGES = [
  'Matter title',
  'Party name',
  'Work item',
  'Task title',
  'Event title',
  'Event end',
  'A source note',
  'A hearing or filing deadline',
  'A short note is required',
  'Firm name',
  'Invalid ',
  'Only a principal',
  'You do not have',
  'You are not authorised',
  'Assignee must',
  'Only scheduled diary events',
  'This event does not require',
  'A verification note',
  'A dispute note',
  'Timezone',
];

const toSafeClientMessage = (rawMessage: string | undefined, fallback: string): string => {
  if (!rawMessage) return fallback;
  if (SAFE_DB_MESSAGES.some((prefix) => rawMessage.startsWith(prefix))) {
    return rawMessage;
  }
  return fallback;
};

export const sendDatabaseError = (
  res: Response,
  error: DbErrorLike,
  resourceLabel: string,
) => {
  switch (error.code) {
    case '42501':
      return res.status(403).json({
        error: toSafeClientMessage(error.message, 'You are not authorised to perform this action.'),
      });
    case 'P0002':
      return res.status(404).json({ error: `${resourceLabel} not found.` });
    case '23505':
      return res.status(409).json({
        error: toSafeClientMessage(
          error.message,
          `This ${resourceLabel.toLowerCase()} conflicts with an existing record.`,
        ),
      });
    case '22023':
    case '23503':
    case '23514':
    case '22P02':
      return res.status(400).json({
        error: toSafeClientMessage(error.message, `The ${resourceLabel.toLowerCase()} request is invalid.`),
      });
    case '28000':
      return res.status(401).json({ error: 'Authentication required.' });
    default:
      return res.status(500).json({
        error: `The ${resourceLabel.toLowerCase()} operation could not be completed.`,
      });
  }
};
