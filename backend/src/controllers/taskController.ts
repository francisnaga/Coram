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
    return res.status(400).json({ error: error.message || 'The task request is invalid.' });
  }
  if (error.code === 'P0002') return res.status(404).json({ error: 'Task not found.' });
  return res.status(500).json({ error: 'The task operation could not be completed.' });
};

export const listTasks = async (req: Request, res: Response) => {
  const context = getContext(req);
  if (!context) return res.status(400).json({ error: 'An active firm is required.' });

  let query = context.client
    .from('tasks')
    .select('id, title, description, status, priority, due_at, completed_at, assigned_to_membership_id, matter_id, source_work_item_id, matters(id, reference, title), work_items(id, title, source_type)')
    .eq('firm_id', context.firmId)
    .order('due_at', { ascending: true, nullsFirst: false });

  const status = typeof req.query.status === 'string' ? req.query.status : undefined;
  if (status === 'active') {
    query = query.in('status', ['open', 'in_progress', 'blocked']);
  } else if (status && ['open', 'in_progress', 'blocked', 'completed', 'cancelled'].includes(status)) {
    query = query.eq('status', status);
  }

  const priority = typeof req.query.priority === 'string' ? req.query.priority : undefined;
  if (priority && ['low', 'normal', 'high', 'urgent'].includes(priority)) {
    query = query.eq('priority', priority);
  }

  const due = typeof req.query.due === 'string' ? req.query.due : undefined;
  const now = new Date().toISOString();
  if (due === 'overdue') {
    query = query.not('due_at', 'is', null).lt('due_at', now).not('status', 'in', '(completed,cancelled)');
  } else if (due === 'unscheduled') {
    query = query.is('due_at', null).not('status', 'in', '(completed,cancelled)');
  } else if (due === 'upcoming') {
    query = query.gte('due_at', now).not('status', 'in', '(completed,cancelled)');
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

export const getTask = async (req: Request, res: Response) => {
  const id = getValidId(req);
  if (!id) return res.status(400).json({ error: 'Invalid task identifier.' });
  const context = getContext(req);
  if (!context) return res.status(400).json({ error: 'An active firm is required.' });

  const { data, error } = await context.client
    .from('tasks')
    .select('id, firm_id, title, description, status, priority, due_at, completed_at, created_at, updated_at, assigned_to_membership_id, created_by_membership_id, matter_id, source_work_item_id, matters(id, reference, title), work_items(id, title, source_type), task_activity(id, action, summary, metadata, created_at)')
    .eq('firm_id', context.firmId)
    .eq('id', id)
    .maybeSingle();

  if (error) return sendDatabaseError(res, error);
  if (!data) return res.status(404).json({ error: 'Task not found.' });
  return res.json({ data });
};

export const createTask = async (req: Request, res: Response) => {
  const context = getContext(req);
  if (!context) return res.status(400).json({ error: 'An active firm is required.' });

  const { title, description, priority, matterId, dueAt, assignedToMembershipId, sourceWorkItemId } = req.body;
  const { data, error } = await context.client.rpc('create_task', {
    p_firm_id: context.firmId,
    p_title: title,
    p_description: description ?? null,
    p_priority: priority ?? 'normal',
    p_matter_id: matterId ?? null,
    p_due_at: dueAt ?? null,
    p_assigned_to_membership_id: assignedToMembershipId ?? null,
    p_source_work_item_id: sourceWorkItemId ?? null,
  });

  if (error) return sendDatabaseError(res, error);
  if (typeof data !== 'string') return res.status(500).json({ error: 'Task creation returned an invalid result.' });
  return res.status(201).json({ data: { id: data } });
};

export const updateTask = async (req: Request, res: Response) => {
  const id = getValidId(req);
  if (!id) return res.status(400).json({ error: 'Invalid task identifier.' });
  const context = getContext(req);
  if (!context) return res.status(400).json({ error: 'An active firm is required.' });

  const { status, title, description, priority, dueAt, assignedToMembershipId } = req.body;
  const { data, error } = await context.client.rpc('update_task', {
    p_firm_id: context.firmId,
    p_task_id: id,
    p_status: status ?? null,
    p_title: title ?? null,
    p_description: description ?? null,
    p_priority: priority ?? null,
    p_due_at: dueAt ?? null,
    p_assigned_to_membership_id: assignedToMembershipId ?? null,
  });

  if (error) return sendDatabaseError(res, error);
  if (typeof data !== 'string') return res.status(404).json({ error: 'Task not found.' });
  return res.json({ data: { id: data } });
};
