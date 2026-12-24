import { type Request, type Response } from 'express';
import { createUserSupabaseClient, getBearerToken } from '../config/userSupabase';
import { sendDatabaseError } from '../lib/errors';
import { logger } from '../lib/logger';

const getAuthenticatedContext = (req: Request) => {
  const userId = req.auth?.userId;
  const accessToken = req.accessToken ?? getBearerToken(req.headers.authorization);

  if (!userId || !accessToken) {
    return null;
  }

  const client = req.supabase ?? createUserSupabaseClient(accessToken);
  req.supabase = client;
  return { userId, client };
};

export const getMyFirms = async (req: Request, res: Response) => {
  const context = getAuthenticatedContext(req);
  if (!context) {
    return res.status(401).json({ error: 'Authentication required.' });
  }

  const { data, error } = await context.client
    .from('firm_memberships')
    .select('id, firm_id, role, status, joined_at, firm:firms!inner(id, name, slug, timezone, status)')
    .eq('user_id', context.userId)
    .eq('status', 'active')
    .order('created_at', { ascending: true });

  if (error) {
    logger.error('Failed to load firms', { code: error.code });
    return sendDatabaseError(res, error, 'Firm');
  }

  return res.json({
    data: (data ?? []).map((membership: any) => ({
      id: membership.firm.id,
      name: membership.firm.name,
      slug: membership.firm.slug,
      timezone: membership.firm.timezone,
      status: membership.firm.status,
      membership: {
        id: membership.id,
        role: membership.role,
        status: membership.status,
        joined_at: membership.joined_at,
      },
    })),
  });
};

export const createFirm = async (req: Request, res: Response) => {
  const context = getAuthenticatedContext(req);
  if (!context) {
    return res.status(401).json({ error: 'Authentication required.' });
  }

  const name = String(req.body?.name ?? '').trim();

  const { data: firmId, error: createError } = await context.client.rpc(
    'create_firm_workspace',
    { p_name: name },
  );

  if (createError) {
    logger.error('Failed to create firm workspace', { code: createError.code });
    return sendDatabaseError(res, createError, 'Firm');
  }

  if (!firmId || typeof firmId !== 'string') {
    return res.status(500).json({ error: 'Firm creation did not return a valid workspace ID.' });
  }

  return res.status(201).json({
    data: {
      id: firmId,
      name,
      membership: {
        role: 'principal',
        status: 'active',
      },
    },
  });
};

export const getFirmMembers = async (req: Request, res: Response) => {
  const firmId = req.firm?.id;
  const context = getAuthenticatedContext(req);
  if (!firmId || !context) {
    return res.status(400).json({ error: 'An active firm is required.' });
  }

  // Prefer the hardened RPC that safely includes staff email/display name for
  // active members of the same firm. Fall back to firm_memberships if migration
  // 005 has not been applied to an older staging database yet.
  const { data: profileData, error: profileError } = await context.client.rpc(
    'get_firm_member_profiles',
    { p_firm_id: firmId },
  );

  if (!profileError && Array.isArray(profileData)) {
    return res.json({ data: profileData });
  }

  const { data, error } = await context.client
    .from('firm_memberships')
    .select('id, firm_id, user_id, role, status, joined_at, created_at')
    .eq('firm_id', firmId)
    .order('created_at', { ascending: true });

  if (error) {
    logger.error('Failed to load firm members', { code: error.code, firmId });
    return sendDatabaseError(res, error, 'Firm member');
  }

  return res.json({
    data: (data ?? []).map((member: any) => ({
      id: member.id,
      firm_id: member.firm_id,
      user_id: member.user_id,
      role: member.role,
      status: member.status,
      joined_at: member.joined_at,
      email: null,
      full_name: null,
    })),
  });
};

export const updateCurrentFirm = async (req: Request, res: Response) => {
  const firm = req.firm;
  const context = getAuthenticatedContext(req);
  if (!firm || !context) {
    return res.status(400).json({ error: 'An active firm is required.' });
  }

  if (firm.role !== 'principal') {
    return res.status(403).json({ error: 'Only a principal can update firm settings.' });
  }

  const patch: Record<string, string> = {};
  if (req.body.name !== undefined) patch.name = String(req.body.name).trim();
  if (req.body.timezone !== undefined) patch.timezone = String(req.body.timezone).trim();

  const { data, error } = await context.client
    .from('firms')
    .update(patch)
    .eq('id', firm.id)
    .select('id, name, slug, timezone, status, updated_at')
    .maybeSingle();

  if (error) {
    logger.error('Failed to update firm settings', { code: error.code, firmId: firm.id });
    return sendDatabaseError(res, error, 'Firm');
  }

  if (!data) {
    return res.status(404).json({ error: 'Firm not found.' });
  }

  return res.json({ data });
};
