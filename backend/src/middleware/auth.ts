import type { RequestHandler } from 'express';
import { createUserSupabaseClient, getBearerToken } from '../config/userSupabase';
import { HttpError } from '../lib/http';

export const requireAuth: RequestHandler = async (req, _res, next) => {
  const token = getBearerToken(req.headers.authorization);
  if (!token) throw new HttpError(401, 'A valid Bearer token is required');

  const db = createUserSupabaseClient(token);
  const { data: { user }, error } = await db.auth.getUser(token);

  // Do not report an identity-provider outage as a bad session.
  if (error && (!error.status || error.status >= 500)) {
    throw new HttpError(503, 'Sign-in could not be checked. Try again shortly.');
  }
  if (error || !user) throw new HttpError(401, 'Invalid or expired session');

  req.auth = { userId: user.id };
  req.db = db;
  next();
};
