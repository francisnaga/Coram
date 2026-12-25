import { Router } from 'express';
import { requireAuth } from '../middleware/auth';
import { requireFirmContext } from '../middleware/firmContext';
import { validateRequest } from '../middleware/validate';
import { createTaskSchema, updateTaskSchema } from '../schemas/taskSchema';
import { firmContext, HttpError, idParam, isUuid, listResponse, oneOf, pageOf, queryString, searchPattern, unwrap } from '../lib/http';

const router = Router();
router.use(requireAuth, requireFirmContext);
const OPEN = ['open', 'in_progress', 'blocked'];

router.get('/', async (req, res) => {
  const { db, firmId } = firmContext(req);
  const page = pageOf(req);
  let query = db.from('tasks')
    .select('id, title, description, status, priority, due_at, completed_at, assigned_to_membership_id, matter_id, source_work_item_id, matters(id, reference, title), work_items(id, title, source_type)', { count: 'exact' })
    .eq('firm_id', firmId).order('due_at', { ascending: true, nullsFirst: false }).range(page.from, page.to);

  const status = queryString(req, 'status');
  if (status === 'active') query = query.in('status', OPEN);
  else if (oneOf(status, [...OPEN, 'completed', 'cancelled'])) query = query.eq('status', status!);
  const priority = oneOf(queryString(req, 'priority'), ['low', 'normal', 'high', 'urgent']);
  if (priority) query = query.eq('priority', priority);
  const matterId = queryString(req, 'matterId');
  if (isUuid(matterId)) query = query.eq('matter_id', matterId);

  const due = queryString(req, 'due');
  const now = new Date().toISOString();
  if (due === 'overdue') query = query.lt('due_at', now).in('status', OPEN);
  else if (due === 'unscheduled') query = query.is('due_at', null).in('status', OPEN);
  else if (due === 'upcoming') query = query.gte('due_at', now).in('status', OPEN);

  const search = queryString(req, 'search');
  if (search) query = query.ilike('title', searchPattern(search));
  res.json(listResponse(await query, page));
});

router.post('/', validateRequest(createTaskSchema), async (req, res) => {
  const { db, firmId } = firmContext(req);
  const { title, description, priority, matterId, dueAt, assignedToMembershipId, sourceWorkItemId } = req.body;
  const id = unwrap(await db.rpc('create_task', {
    p_firm_id: firmId, p_title: title, p_description: description ?? null, p_priority: priority,
    p_matter_id: matterId ?? null, p_due_at: dueAt ?? null,
    p_assigned_to_membership_id: assignedToMembershipId ?? null, p_source_work_item_id: sourceWorkItemId ?? null,
  }));
  res.status(201).json({ data: { id } });
});

router.get('/:id', async (req, res) => {
  const { db, firmId } = firmContext(req);
  const row = unwrap(await db.from('tasks')
    .select('id, firm_id, title, description, status, priority, due_at, completed_at, created_at, updated_at, assigned_to_membership_id, created_by_membership_id, matter_id, source_work_item_id, matters(id, reference, title), work_items(id, title, source_type), task_activity(id, action, summary, metadata, created_at)')
    .eq('firm_id', firmId).eq('id', idParam(req)).maybeSingle());
  if (!row) throw new HttpError(404, 'Task not found.');
  res.json({ data: row });
});

router.patch('/:id', validateRequest(updateTaskSchema), async (req, res) => {
  const { db, firmId } = firmContext(req);
  const { status, title, description, priority, dueAt, assignedToMembershipId } = req.body;
  const id = unwrap(await db.rpc('update_task', {
    p_firm_id: firmId, p_task_id: idParam(req), p_status: status ?? null, p_title: title ?? null,
    p_description: description ?? null, p_priority: priority ?? null, p_due_at: dueAt === null ? '-infinity' : dueAt ?? null,
    p_assigned_to_membership_id: assignedToMembershipId ?? null,
  }));
  res.json({ data: { id } });
});

export default router;
