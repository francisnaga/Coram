import { type Request, type Response } from 'express';
import { createUserSupabaseClient, getBearerToken } from '../config/userSupabase';
import { escapeIlikeSearch, getValidParamId, parsePagination, sendDatabaseError } from '../lib/errors';

const getMatterContext = (req: Request) => {
  const firmId = req.firm?.id;
  const token = req.accessToken ?? getBearerToken(req.headers.authorization);
  if (!firmId || !token) return null;
  const client = req.supabase ?? createUserSupabaseClient(token);
  req.supabase = client;
  return { firmId, client };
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

  if (error) return sendDatabaseError(res, error, 'Matter type');
  return res.json({ data: data ?? [] });
};

export const listMatters = async (req: Request, res: Response) => {
  const context = getMatterContext(req);
  if (!context) return res.status(400).json({ error: 'An active firm is required.' });

  const { from, to } = parsePagination(req.query, 50, 100);
  let query = context.client
    .from('matters')
    .select('id, reference, title, status, priority, opened_at, updated_at, matter_types(name, slug), matter_parties(id, party_name, relationship_role, is_primary)')
    .eq('firm_id', context.firmId)
    .order('updated_at', { ascending: false })
    .range(from, to);

  const status = typeof req.query.status === 'string' ? req.query.status : undefined;
  if (status && ['open', 'on_hold', 'completed', 'archived'].includes(status)) {
    query = query.eq('status', status);
  }

  const priority = typeof req.query.priority === 'string' ? req.query.priority : undefined;
  if (priority && ['low', 'normal', 'high', 'urgent'].includes(priority)) {
    query = query.eq('priority', priority);
  }

  if (typeof req.query.search === 'string') {
    const safeSearch = escapeIlikeSearch(req.query.search);
    if (safeSearch) {
      query = query.or(`title.ilike.%${safeSearch}%,reference.ilike.%${safeSearch}%`);
    }
  }

  const { data, error } = await query;
  if (error) return sendDatabaseError(res, error, 'Matter');
  return res.json({ data: data ?? [] });
};

export const getMatter = async (req: Request, res: Response) => {
  const matterId = getValidParamId(req);
  if (!matterId) return res.status(400).json({ error: 'Invalid matter identifier.' });
  const context = getMatterContext(req);
  if (!context) return res.status(400).json({ error: 'An active firm is required.' });

  const { data, error } = await context.client
    .from('matters')
    .select('id, firm_id, reference, title, status, priority, description, opened_at, closed_at, created_at, updated_at, lead_membership_id, matter_types(id, name, slug, description), matter_parties(id, party_name, party_type, relationship_role, is_primary, client_id, clients(id, name, contact_info)), matter_assignments(id, membership_id, assignment_role, access_level, assigned_at, revoked_at), matter_activity(id, action, summary, metadata, created_at)')
    .eq('firm_id', context.firmId)
    .eq('id', matterId)
    .order('created_at', { referencedTable: 'matter_activity', ascending: false })
    .limit(100, { referencedTable: 'matter_activity' })
    .maybeSingle();

  if (error) return sendDatabaseError(res, error, 'Matter');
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

  if (error) return sendDatabaseError(res, error, 'Matter');
  if (typeof matterId !== 'string') {
    return res.status(500).json({ error: 'Matter creation returned an invalid result.' });
  }
  return res.status(201).json({ data: { id: matterId } });
};

export const updateMatter = async (req: Request, res: Response) => {
  const matterId = getValidParamId(req);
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

  if (error) return sendDatabaseError(res, error, 'Matter');
  if (!data) return res.status(404).json({ error: 'Matter not found.' });
  return res.json({ data: { id: data } });
};

export const createMatterParty = async (req: Request, res: Response) => {
  const matterId = getValidParamId(req);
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

  if (error) return sendDatabaseError(res, error, 'Matter party');
  if (typeof data !== 'string') {
    return res.status(500).json({ error: 'Party creation returned an invalid result.' });
  }
  return res.status(201).json({ data: { id: data } });
};
