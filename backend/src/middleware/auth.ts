import { type Request, type Response, type NextFunction } from 'express';
import { createUserSupabaseClient, getBearerToken, getSupabaseConfig } from '../config/userSupabase';
import { logger } from '../lib/logger';

export const requireAuth = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const token = getBearerToken(req.headers.authorization);
    if (!token) {
      res.status(401).json({ error: 'A valid Bearer token is required.' });
      return;
    }

    if (!getSupabaseConfig()) {
      logger.error('Missing Supabase runtime configuration');
      res.status(503).json({ error: 'Authentication service is not configured.' });
      return;
    }

    const client = createUserSupabaseClient(token);
    const {
      data: { user },
      error,
    } = await client.auth.getUser(token);

    if (error) {
      const status = typeof (error as { status?: unknown }).status === 'number'
        ? (error as { status: number }).status
        : 401;
      if (status >= 500) {
        logger.error('Supabase auth outage', { status, code: (error as { code?: string }).code });
        res.status(503).json({ error: 'Authentication service is temporarily unavailable.' });
        return;
      }
      res.status(401).json({ error: 'Invalid or expired session.' });
      return;
    }

    if (!user) {
      res.status(401).json({ error: 'Invalid or expired session.' });
      return;
    }

    req.auth = { userId: user.id, email: user.email };
    req.accessToken = token;
    req.supabase = client;
    next();
  } catch (error) {
    logger.error('Unexpected authentication failure', {
      error: error instanceof Error ? error.message : 'unknown',
    });
    res.status(503).json({ error: 'Authentication service is temporarily unavailable.' });
  }
};
