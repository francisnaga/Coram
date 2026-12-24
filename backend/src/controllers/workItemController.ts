import { type Request, type Response } from 'express';
import { createUserSupabaseClient, getBearerToken } from '../config/userSupabase';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const getValidId = (req: Request): string | null => {
  const value = req.params.id;
  return typeof value === 'string' && UUID_PATTERN.test(value) ? value : null;
};

const getContext = (req: Request) => {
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
    return res.status(400).json({ error: error.message || 'The work item request is invalid.' });
  }
  if (error.code === 'P0002') return res.status(404).json({ error: 'Work item not found.' });
  return res.status(500).json({ error: 'The work item operation could not be completed.' });
};

export const listWorkItems = async (req: Request, res: Response) => {
  const context = getContext(req);
  if (!context) return res.status(400).json({ error: 'An active firm is required.' });

  let query = context.client
    .from('work_items')
    .select('id, source_type, title, description, status, priority, received_at, triaged_at, triage_note, assigned_to_membership_id, matter_id, matters(id, reference, title)')
    .eq('firm_id', context.firmId)
    .order('received_at', { ascending: false });

  const status = typeof req.query.status === 'string' ? req.query.status : undefined;
  if (status === 'active') {
    query = query.in('status', ['new', 'in_review', 'waiting']);
  } else if (status && ['new', 'in_review', 'waiting', 'triaged', 'dismissed'].includes(status)) {
    query = query.eq('status', status);
  }

  const priority = typeof req.query.priority === 'string' ? req.query.priority : undefined;
  if (priority && ['low', 'normal', 'high', 'urgent'].includes(priority)) {
    query = query.eq('priority', priority);
  }

  const sourceType = typeof req.query.sourceType === 'string' ? req.query.sourceType : undefined;
  if (sourceType && ['new_client_request', 'court_notice', 'client_instruction', 'incoming_document', 'email', 'approval_request', 'other'].includes(sourceType)) {
    query = query.eq('source_type', sourceType);
  }

  const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : '';
  if (search) {
    const safeSearch = search.replace(/[,%()]/g, ' ');
    query = query.ilike('title', '%' + safeSearch + '%');
  }

  const { data, error } = await query;
  if (error) return sendDatabaseError(res, error);
  return res.json({ data: data ?? [] });
};

export const getWorkItem = async (req: Request, res: Response) => {
  const id = getValidId(req);
  if (!id) return res.status(400).json({ error: 'Invalid work item identifier.' });
  const context = getContext(req);
  if (!context) return res.status(400).json({ error: 'An active firm is required.' });

  const { data, error } = await context.client
    .from('work_items')
    .select('id, firm_id, source_type, title, description, status, priority, received_at, triaged_at, triage_note, assigned_to_membership_id, created_by_membership_id, matter_id, matters(id, reference, title), work_item_activity(id, action, summary, metadata, created_at), tasks(id, title, status, priority, due_at)')
    .eq('firm_id', context.firmId)
    .eq('id', id)
    .maybeSingle();

  if (error) return sendDatabaseError(res, error);
  if (!data) return res.status(404).json({ error: 'Work item not found.' });
  return res.json({ data });
};

export const createWorkItem = async (req: Request, res: Response) => {
  const context = getContext(req);
  if (!context) return res.status(400).json({ error: 'An active firm is required.' });

  const { sourceType, title, description, priority, matterId, assignedToMembershipId } = req.body;
  const { data, error } = await context.client.rpc('create_work_item', {
    p_firm_id: context.firmId,
    p_source_type: sourceType,
    p_title: title,
    p_description: description ?? null,
    p_priority: priority ?? 'normal',
    p_matter_id: matterId ?? null,
    p_assigned_to_membership_id: assignedToMembershipId ?? null,
  });

  if (error) return sendDatabaseError(res, error);
  if (typeof data !== 'string') return res.status(500).json({ error: 'Work item creation returned an invalid result.' });
  return res.status(201).json({ data: { id: data } });
};

export const updateWorkItem = async (req: Request, res: Response) => {
  const id = getValidId(req);
  if (!id) return res.status(400).json({ error: 'Invalid work item identifier.' });
  const context = getContext(req);
  if (!context) return res.status(400).json({ error: 'An active firm is required.' });

  const { status, priority, matterId, assignedToMembershipId, triageNote } = req.body;
  const { data, error } = await context.client.rpc('update_work_item', {
    p_firm_id: context.firmId,
    p_work_item_id: id,
    p_status: status ?? null,
    p_priority: priority ?? null,
    p_matter_id: matterId ?? null,
    p_assigned_to_membership_id: assignedToMembershipId ?? null,
    p_triage_note: triageNote ?? null,
  });

  if (error) return sendDatabaseError(res, error);
  if (typeof data !== 'string') return res.status(404).json({ error: 'Work item not found.' });
  return res.json({ data: { id: data } });
};
