import { type Request, type Response, type NextFunction } from 'express';
import { createUserSupabaseClient, getBearerToken } from '../config/userSupabase';
import { isValidUuid } from '../lib/errors';
import { logger } from '../lib/logger';
import type { FirmRole } from '../types/express';

interface FirmMembershipRow {
  id: string;
  firm_id: string;
  role: FirmRole;
  status: string;
  firm: {
    id: string;
    name: string;
    timezone: string;
    status: 'active' | 'suspended' | 'archived';
  } | null;
}

/**
 * Requires an explicit active firm selection.
 * The X-Firm-Id header is only a selector; membership and firm status are verified with RLS.
 */
export const requireFirmContext = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = req.auth?.userId;
    const firmId = req.header('X-Firm-Id')?.trim();
    const accessToken = req.accessToken ?? getBearerToken(req.headers.authorization);

    if (!userId || !accessToken) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    if (!firmId) {
      res.status(400).json({ error: 'X-Firm-Id header is required.' });
      return;
    }

    if (!isValidUuid(firmId)) {
      res.status(400).json({ error: 'X-Firm-Id header must be a valid UUID.' });
      return;
    }

    const client = req.supabase ?? createUserSupabaseClient(accessToken);
    req.supabase = client;

    const { data, error } = await client
      .from('firm_memberships')
      .select('id, firm_id, role, status, firm:firms!inner(id, name, timezone, status)')
      .eq('firm_id', firmId)
      .eq('user_id', userId)
      .eq('status', 'active')
      .maybeSingle();

    if (error) {
      logger.error('Firm context verification failed', { code: error.code, firmId });
      res.status(500).json({ error: 'Unable to verify firm access.' });
      return;
    }

    const membership = data as unknown as FirmMembershipRow | null;
    if (!membership || !membership.firm) {
      res.status(403).json({ error: 'You do not have access to this firm.' });
      return;
    }

    if (membership.firm.status !== 'active') {
      res.status(403).json({ error: 'This firm workspace is not active.' });
      return;
    }

    req.firm = {
      id: membership.firm_id,
      membershipId: membership.id,
      role: membership.role,
      name: membership.firm.name,
      timezone: membership.firm.timezone,
      status: membership.firm.status,
    };

    next();
  } catch (error) {
    logger.error('Unexpected firm context failure', {
      error: error instanceof Error ? error.message : 'unknown',
    });
    res.status(500).json({ error: 'Unable to verify firm access.' });
  }
};
