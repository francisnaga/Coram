import { Router } from 'express';
import { requireAuth } from '../middleware/auth';
import { requireFirmContext } from '../middleware/firmContext';
import { validateRequest } from '../middleware/validate';
import { createDiaryEventSchema, disputeDiaryEventSchema, updateDiaryEventSchema, verifyDiaryEventSchema } from '../schemas/diaryEventSchema';
import { firmContext, HttpError, idParam, isUuid, listResponse, oneOf, pageOf, queryString, searchPattern, unwrap } from '../lib/http';

const router = Router();
router.use(requireAuth, requireFirmContext);

router.get('/', async (req, res) => {
  const { db, firmId } = firmContext(req);
  const page = pageOf(req);
  let query = db.from('diary_events')
    .select('id, event_type, title, description, starts_at, ends_at, all_day, timezone, location, source_type, source_reference, source_note, status, verification_status, verified_by_membership_id, verified_at, verification_note, assigned_to_membership_id, created_by_membership_id, matter_id, matters(id, reference, title, matter_assignments(membership_id, access_level, revoked_at))', { count: 'exact' })
    .eq('firm_id', firmId).order('starts_at', { ascending: true }).range(page.from, page.to);

  const eventType = oneOf(queryString(req, 'eventType'), ['hearing', 'filing_deadline', 'appointment', 'meeting', 'follow_up', 'other']);
  if (eventType) query = query.eq('event_type', eventType);
  const status = oneOf(queryString(req, 'status'), ['scheduled', 'completed', 'cancelled']);
  if (status) query = query.eq('status', status);
  const verification = oneOf(queryString(req, 'verificationStatus'), ['not_required', 'unverified', 'verified', 'disputed']);
  if (verification) query = query.eq('verification_status', verification);
  const matterId = queryString(req, 'matterId');
  if (isUuid(matterId)) query = query.eq('matter_id', matterId);

  for (const [name, apply] of [['from', 'gte'], ['to', 'lte']] as const) {
    const value = queryString(req, name);
    if (value === undefined) continue;
    if (value.length > 40 || Number.isNaN(Date.parse(value))) throw new HttpError(400, 'Invalid diary date range.');
    query = query[apply]('starts_at', value);
  }

  const search = queryString(req, 'search');
  if (search) query = query.ilike('title', searchPattern(search));
  res.json(listResponse(await query, page));
});

router.post('/', validateRequest(createDiaryEventSchema), async (req, res) => {
  const { db, firmId } = firmContext(req);
  const body = req.body;
  const id = unwrap(await db.rpc('create_diary_event', {
    p_firm_id: firmId, p_event_type: body.eventType, p_title: body.title, p_description: body.description ?? null,
    p_starts_at: body.startsAt, p_ends_at: body.endsAt ?? null, p_all_day: body.allDay,
    p_timezone: body.timezone ?? null, p_location: body.location ?? null, p_source_type: body.sourceType,
    p_source_reference: body.sourceReference ?? null, p_source_note: body.sourceNote ?? null,
    p_matter_id: body.matterId ?? null, p_assigned_to_membership_id: body.assignedToMembershipId ?? null,
  }));
  res.status(201).json({ data: { id } });
});

router.get('/:id', async (req, res) => {
  const { db, firmId } = firmContext(req);
  const row = unwrap(await db.from('diary_events')
    .select('id, firm_id, matter_id, event_type, title, description, starts_at, ends_at, all_day, timezone, location, source_type, source_reference, source_note, status, verification_status, assigned_to_membership_id, created_by_membership_id, verified_by_membership_id, verified_at, verification_note, created_at, updated_at, matters(id, reference, title), diary_event_activity(id, action, summary, metadata, created_at)')
    .eq('firm_id', firmId).eq('id', idParam(req)).maybeSingle());
  if (!row) throw new HttpError(404, 'Diary event not found.');
  res.json({ data: row });
});

router.patch('/:id', validateRequest(updateDiaryEventSchema), async (req, res) => {
  const { db, firmId } = firmContext(req);
  const body = req.body;
  const id = unwrap(await db.rpc('update_diary_event', {
    p_firm_id: firmId, p_event_id: idParam(req), p_status: body.status ?? null, p_title: body.title ?? null,
    p_description: body.description ?? null, p_starts_at: body.startsAt ?? null, p_ends_at: body.endsAt === null ? '-infinity' : body.endsAt ?? null,
    p_all_day: body.allDay ?? null, p_location: body.location ?? null,
    p_source_reference: body.sourceReference ?? null, p_source_note: body.sourceNote ?? null,
  }));
  res.json({ data: { id } });
});

router.post('/:id/verify', validateRequest(verifyDiaryEventSchema), async (req, res) => {
  const { db, firmId } = firmContext(req);
  const id = unwrap(await db.rpc('verify_diary_event', { p_firm_id: firmId, p_event_id: idParam(req), p_verification_note: req.body.verificationNote }));
  res.json({ data: { id } });
});

router.post('/:id/dispute', validateRequest(disputeDiaryEventSchema), async (req, res) => {
  const { db, firmId } = firmContext(req);
  const id = unwrap(await db.rpc('dispute_diary_event', { p_firm_id: firmId, p_event_id: idParam(req), p_dispute_note: req.body.disputeNote }));
  res.json({ data: { id } });
});

export default router;
