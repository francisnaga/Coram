import { Router } from 'express';
import { requireAuth } from '../middleware/auth';
import { requireFirmContext } from '../middleware/firmContext';
import { validateRequest } from '../middleware/validate';
import { createWorkItemSchema, updateWorkItemSchema, workSourceTypes } from '../schemas/workItemSchema';
import { firmContext, HttpError, idParam, isUuid, listResponse, oneOf, pageOf, queryString, searchPattern, unwrap } from '../lib/http';

const router = Router();
router.use(requireAuth, requireFirmContext);

router.get('/', async (req, res) => {
  const { db, firmId } = firmContext(req);
  const page = pageOf(req);
  let query = db.from('work_items')
    .select('id, source_type, title, description, status, priority, received_at, triaged_at, triage_note, assigned_to_membership_id, matter_id, matters(id, reference, title), tasks(id, title, status, priority, due_at)', { count: 'exact' })
    .eq('firm_id', firmId).order('received_at', { ascending: false }).range(page.from, page.to);

  const status = queryString(req, 'status');
  if (status === 'active') query = query.in('status', ['new', 'in_review', 'waiting']);
  else if (oneOf(status, ['new', 'in_review', 'waiting', 'triaged', 'dismissed'])) query = query.eq('status', status!);
  const priority = oneOf(queryString(req, 'priority'), ['low', 'normal', 'high', 'urgent']);
  if (priority) query = query.eq('priority', priority);
  const sourceType = oneOf(queryString(req, 'sourceType'), workSourceTypes);
  if (sourceType) query = query.eq('source_type', sourceType);
  const matterId = queryString(req, 'matterId');
  if (isUuid(matterId)) query = query.eq('matter_id', matterId);
  const search = queryString(req, 'search');
  if (search) query = query.ilike('title', searchPattern(search));
  res.json(listResponse(await query, page));
});

router.post('/', validateRequest(createWorkItemSchema), async (req, res) => {
  const { db, firmId } = firmContext(req);
  const { sourceType, title, description, priority, matterId, assignedToMembershipId } = req.body;
  const id = unwrap(await db.rpc('create_work_item', {
    p_firm_id: firmId, p_source_type: sourceType, p_title: title, p_description: description ?? null,
    p_priority: priority, p_matter_id: matterId ?? null, p_assigned_to_membership_id: assignedToMembershipId ?? null,
  }));
  res.status(201).json({ data: { id } });
});

router.get('/:id', async (req, res) => {
  const { db, firmId } = firmContext(req);
  const row = unwrap(await db.from('work_items')
    .select('id, firm_id, source_type, title, description, status, priority, received_at, triaged_at, triage_note, assigned_to_membership_id, created_by_membership_id, matter_id, matters(id, reference, title), work_item_activity(id, action, summary, metadata, created_at), tasks(id, title, status, priority, due_at)')
    .eq('firm_id', firmId).eq('id', idParam(req)).maybeSingle());
  if (!row) throw new HttpError(404, 'Work item not found.');
  res.json({ data: row });
});

router.patch('/:id', validateRequest(updateWorkItemSchema), async (req, res) => {
  const { db, firmId } = firmContext(req);
  const { status, priority, matterId, assignedToMembershipId, triageNote } = req.body;
  const id = unwrap(await db.rpc('update_work_item', {
    p_firm_id: firmId, p_work_item_id: idParam(req), p_status: status ?? null, p_priority: priority ?? null,
    p_matter_id: matterId ?? null, p_assigned_to_membership_id: assignedToMembershipId ?? null,
    p_triage_note: triageNote ?? null,
  }));
  res.json({ data: { id } });
});

export default router;
