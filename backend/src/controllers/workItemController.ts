import { type Request, type Response } from 'express';
import { createUserSupabaseClient, getBearerToken } from '../config/userSupabase';
import {
  escapeIlikeSearch,
  getValidParamId,
  isValidUuid,
  parsePagination,
  sendDatabaseError,
} from '../lib/errors';

const getContext = (req: Request) => {
  const firmId = req.firm?.id;
  const token = req.accessToken ?? getBearerToken(req.headers.authorization);
  if (!firmId || !token) return null;
  const client = req.supabase ?? createUserSupabaseClient(token);
  req.supabase = client;
  return { firmId, client };
};

export const listWorkItems = async (req: Request, res: Response) => {
  const context = getContext(req);
  if (!context) return res.status(400).json({ error: 'An active firm is required.' });

  const { from, to } = parsePagination(req.query, 50, 100);
  let query = context.client
    .from('work_items')
    .select('id, source_type, title, description, status, priority, received_at, triaged_at, triage_note, assigned_to_membership_id, matter_id, matters(id, reference, title), tasks(id, title, status, priority, due_at)')
    .eq('firm_id', context.firmId)
    .order('received_at', { ascending: false })
    .range(from, to);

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

  if (typeof req.query.matterId === 'string') {
    if (!isValidUuid(req.query.matterId)) {
      return res.status(400).json({ error: 'Invalid matter filter identifier.' });
    }
    query = query.eq('matter_id', req.query.matterId);
  }

  if (typeof req.query.search === 'string') {
    const safeSearch = escapeIlikeSearch(req.query.search);
    if (safeSearch) {
      query = query.ilike('title', `%${safeSearch}%`);
    }
  }

  const { data, error } = await query;
  if (error) return sendDatabaseError(res, error, 'Work item');
  return res.json({ data: data ?? [] });
};

export const getWorkItem = async (req: Request, res: Response) => {
  const id = getValidParamId(req);
  if (!id) return res.status(400).json({ error: 'Invalid work item identifier.' });
  const context = getContext(req);
  if (!context) return res.status(400).json({ error: 'An active firm is required.' });

  const { data, error } = await context.client
    .from('work_items')
    .select('id, firm_id, source_type, title, description, status, priority, received_at, triaged_at, triage_note, assigned_to_membership_id, created_by_membership_id, matter_id, matters(id, reference, title), work_item_activity(id, action, summary, metadata, created_at), tasks(id, title, status, priority, due_at)')
    .eq('firm_id', context.firmId)
    .eq('id', id)
    .order('created_at', { referencedTable: 'work_item_activity', ascending: false })
    .limit(50, { referencedTable: 'work_item_activity' })
    .maybeSingle();

  if (error) return sendDatabaseError(res, error, 'Work item');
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

  if (error) return sendDatabaseError(res, error, 'Work item');
  if (typeof data !== 'string') return res.status(500).json({ error: 'Work item creation returned an invalid result.' });
  return res.status(201).json({ data: { id: data } });
};

export const updateWorkItem = async (req: Request, res: Response) => {
  const id = getValidParamId(req);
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

  if (error) return sendDatabaseError(res, error, 'Work item');
  if (typeof data !== 'string') return res.status(404).json({ error: 'Work item not found.' });
  return res.json({ data: { id: data } });
};
