import { type Request, type Response } from 'express';
import { createUserSupabaseClient, getBearerToken } from '../config/userSupabase';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const getValidMatterId = (req: Request): string | null => {
  const value = req.params.id;
  return typeof value === 'string' && UUID_PATTERN.test(value) ? value : null;
};

type MatterContext = {
  firmId: string;
  client: ReturnType<typeof createUserSupabaseClient>;
};

const getMatterContext = (req: Request): MatterContext | null => {
  const firmId = req.firm?.id;
  const token = getBearerToken(req.headers.authorization);
  if (!firmId || !token) return null;
  return { firmId, client: createUserSupabaseClient(token) };
};

const sendDatabaseError = (res: Response, error: { code?: string; message?: string }) => {
  if (error.code === '42501') {
    return res.status(403).json({ error: 'You are not authorised to perform this action.' });
  }
  if (['22023', '23503', '23505', '23514'].includes(error.code ?? '')) {
    return res.status(400).json({ error: error.message || 'The matter request is invalid.' });
  }
  return res.status(500).json({ error: 'The matter operation could not be completed.' });
};

export const getMatterTypes = async (req: Request, res: Response) => {
  const context = getMatterContext(req);
  if (!context) return res.status(400).json({ error: 'An active firm is required.' });

  const { data, error } = await context.client
    .from('matter_types')
    .select('id, name, slug, description, sort_order')
    .eq('firm_id', context.firmId)
    .eq('is_active', true)
    .order('sort_order', { ascending: true });

  if (error) return sendDatabaseError(res, error);
  return res.json({ data: data ?? [] });
};

export const listMatters = async (req: Request, res: Response) => {
  const context = getMatterContext(req);
  if (!context) return res.status(400).json({ error: 'An active firm is required.' });

  let query = context.client
    .from('matters')
    .select('id, reference, title, status, priority, opened_at, updated_at, matter_types(name, slug), matter_parties(id, party_name, relationship_role, is_primary)')
    .eq('firm_id', context.firmId)
    .order('updated_at', { ascending: false });

  const status = typeof req.query.status === 'string' ? req.query.status : undefined;
  if (status && ['open', 'on_hold', 'completed', 'archived'].includes(status)) {
    query = query.eq('status', status);
  }

  const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : '';
  if (search) {
    const safeSearch = search.replace(/[,%()]/g, ' ');
    query = query.or('title.ilike.%' + safeSearch + '%,reference.ilike.%' + safeSearch + '%');
  }

  const { data, error } = await query;
  if (error) return sendDatabaseError(res, error);
  return res.json({ data: data ?? [] });
};

export const getMatter = async (req: Request, res: Response) => {
  const matterId = getValidMatterId(req);
  if (!matterId) return res.status(400).json({ error: 'Invalid matter identifier.' });
  const context = getMatterContext(req);
  if (!context) return res.status(400).json({ error: 'An active firm is required.' });

  const { data, error } = await context.client
    .from('matters')
    .select('id, firm_id, reference, title, status, priority, description, opened_at, closed_at, created_at, updated_at, lead_membership_id, matter_types(id, name, slug, description), matter_parties(id, party_name, party_type, relationship_role, is_primary, client_id, clients(id, name, contact_info)), matter_assignments(id, membership_id, assignment_role, access_level, assigned_at, revoked_at), matter_activity(id, action, summary, metadata, created_at)')
    .eq('firm_id', context.firmId)
    .eq('id', matterId)
    .maybeSingle();

  if (error) return sendDatabaseError(res, error);
  if (!data) return res.status(404).json({ error: 'Matter not found.' });
  return res.json({ data });
};

export const createMatter = async (req: Request, res: Response) => {
  const context = getMatterContext(req);
  if (!context) return res.status(400).json({ error: 'An active firm is required.' });

  const { title, matterTypeId, priority, description, clientId } = req.body;
  const { data: matterId, error } = await context.client.rpc('create_matter', {
    p_firm_id: context.firmId,
    p_title: title,
    p_matter_type_id: matterTypeId,
    p_priority: priority ?? 'normal',
    p_description: description ?? null,
    p_client_id: clientId ?? null,
    p_lead_membership_id: null,
  });

  if (error) return sendDatabaseError(res, error);
  if (typeof matterId !== 'string') {
    return res.status(500).json({ error: 'Matter creation returned an invalid result.' });
  }
  return res.status(201).json({ data: { id: matterId } });
};

export const updateMatter = async (req: Request, res: Response) => {
  const matterId = getValidMatterId(req);
  if (!matterId) return res.status(400).json({ error: 'Invalid matter identifier.' });
  const context = getMatterContext(req);
  if (!context) return res.status(400).json({ error: 'An active firm is required.' });

  const { title, matterTypeId, priority, status, description } = req.body;
  const { data, error } = await context.client.rpc('update_matter', {
    p_firm_id: context.firmId,
    p_matter_id: matterId,
    p_title: title ?? null,
    p_description: description ?? null,
    p_matter_type_id: matterTypeId ?? null,
    p_status: status ?? null,
    p_priority: priority ?? null,
  });

  if (error) return sendDatabaseError(res, error);
  if (!data) return res.status(404).json({ error: 'Matter not found.' });
  return res.json({ data: { id: data } });
};

export const createMatterParty = async (req: Request, res: Response) => {
  const matterId = getValidMatterId(req);
  if (!matterId) return res.status(400).json({ error: 'Invalid matter identifier.' });
  const context = getMatterContext(req);
  if (!context) return res.status(400).json({ error: 'An active firm is required.' });

  const { partyName, partyType, relationshipRole, clientId, isPrimary } = req.body;
  const { data, error } = await context.client.rpc('create_matter_party', {
    p_firm_id: context.firmId,
    p_matter_id: matterId,
    p_party_name: partyName,
    p_relationship_role: relationshipRole,
    p_party_type: partyType ?? 'individual',
    p_client_id: clientId ?? null,
    p_is_primary: isPrimary ?? false,
  });

  if (error) return sendDatabaseError(res, error);
  if (typeof data !== 'string') {
    return res.status(500).json({ error: 'Party creation returned an invalid result.' });
  }
  return res.status(201).json({ data: { id: data } });
};
