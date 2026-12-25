import type { RequestHandler } from 'express';
import { HttpError, isUuid, unwrap } from '../lib/http';

/**
 * Requires an explicit active firm selection.
 * The X-Firm-Id header is only a selector; membership is verified with RLS.
 */
export const requireFirmContext: RequestHandler = async (req, _res, next) => {
  const firmId = req.header('X-Firm-Id');
  if (!req.db || !req.auth) throw new HttpError(401, 'Authentication required');
  if (!isUuid(firmId)) throw new HttpError(400, 'A valid X-Firm-Id header is required');

  const membership = unwrap(await req.db
    .from('firm_memberships')
    .select('id, firm_id, role, firms!inner(status)')
    .eq('firm_id', firmId)
    .eq('user_id', req.auth.userId)
    .eq('status', 'active')
    .eq('firms.status', 'active')
    .maybeSingle());

  if (!membership) throw new HttpError(403, 'You do not have access to this firm');

  req.firm = { id: membership.firm_id, membershipId: membership.id, role: membership.role };
  next();
};
