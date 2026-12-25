import type { RequestHandler } from 'express';
import type { ZodType } from 'zod';

/** Validate the body and replace it with the parsed (trimmed, defaulted) value. */
export const validateRequest = (schema: ZodType): RequestHandler => (req, res, next) => {
  const result = schema.safeParse(req.body ?? {});
  if (!result.success) {
    const details = result.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message }));
    const first = details[0];
    // `error` is always a string so clients can render it directly.
    res.status(400).json({
      error: first ? (first.path ? `${first.path}: ${first.message}` : first.message) : 'Invalid request',
      details,
    });
    return;
  }
  req.body = result.data;
  next();
};
