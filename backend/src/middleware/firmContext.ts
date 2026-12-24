import { type Request, type Response, type NextFunction } from 'express';
import { createUserSupabaseClient, getBearerToken } from '../config/userSupabase';

/**
 * Requires an explicit active firm selection.
 * The X-Firm-Id header is only a selector; membership is verified with RLS.
 */
export const requireFirmContext = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = (req as any).auth?.userId as string | undefined;
    const firmId = req.header('X-Firm-Id');
    const accessToken = getBearerToken(req.headers.authorization);

    if (!userId || !accessToken) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    if (!firmId) {
      res.status(400).json({ error: 'X-Firm-Id header is required' });
      return;
    }

    const client = createUserSupabaseClient(accessToken);
    const { data: membership, error } = await client
      .from('firm_memberships')
      .select('id, firm_id, role, status')
      .eq('firm_id', firmId)
      .eq('user_id', userId)
      .eq('status', 'active')
      .maybeSingle();

    if (error) throw error;
    if (!membership) {
      res.status(403).json({ error: 'You do not have access to this firm' });
      return;
    }

    (req as any).firm = {
      id: membership.firm_id,
      membershipId: membership.id,
      role: membership.role,
    };

    next();
  } catch {
    res.status(500).json({ error: 'Unable to verify firm access' });
  }
};
