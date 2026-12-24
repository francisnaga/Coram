import { type Request, type Response, type NextFunction } from 'express';
import { createUserSupabaseClient, getBearerToken } from '../config/userSupabase';

export const requireAuth = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const token = getBearerToken(req.headers.authorization);
    if (!token) {
      return res.status(401).json({ error: 'A valid Bearer token is required' });
    }

    const client = createUserSupabaseClient(token);
    const { data: { user }, error } = await client.auth.getUser(token);

    if (error || !user) {
      return res.status(401).json({ error: 'Invalid or expired session' });
    }

    req.auth = { userId: user.id };
    next();
  } catch {
    res.status(401).json({ error: 'Authentication failed' });
  }
};
