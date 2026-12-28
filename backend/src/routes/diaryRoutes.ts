import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import { createAnonSupabaseClient } from '../config/userSupabase';
import { renderCalendarFeedIcs, type IcsEventRow } from '../lib/ics';
import { requireAuth } from '../middleware/auth';
import { requireFirmContext } from '../middleware/firmContext';
import { validateRequest } from '../middleware/validate';
import { checkDiaryEntry, checkHandover } from '../lib/checks';
import { adjournDiaryEventSchema, createDiaryEventSchema, disputeDiaryEventSchema, updateDiaryEventSchema, verifyDiaryEventSchema } from '../schemas/diaryEventSchema';
import { firmContext, HttpError, idParam, isUuid, listResponse, oneOf, pageOf, queryString, searchPattern, toHttpError, unwrap } from '../lib/http';

const router = Router();

// Token-authenticated read-only .ics subscription feed (no session cookie/JWT required).
router.get('/feed.ics', async (req, res) => {
  const token = queryString(req, 'token');
  if (!token || token.length < 32 || !/^[a-f0-9]+$/i.test(token)) {
    throw new HttpError(404, 'Calendar feed not found.');
  }
  const anon = createAnonSupabaseClient();
  const { data, error } = await anon.rpc('get_calendar_feed_events', { p_token: token });
  if (error) throw new HttpError(500, 'Could not load calendar feed.');
  const rows = (Array.isArray(data) ? data : []) as IcsEventRow[];
  const name = rows[0]?.firm_name ? `${rows[0].firm_name} — Coram` : 'Coram Diary';
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Content-Disposition', 'inline; filename="coram-diary.ics"');
  res.send(renderCalendarFeedIcs(rows, name));
});

router.use(requireAuth, requireFirmContext);

router.get('/calendar-feed', async (req, res) => {
  const { db, firmId } = firmContext(req);
  const membershipId = req.firm!.membershipId;
  const userId = req.auth.userId;
  const existing = unwrap(await db.from('calendar_feeds')
    .select('token, rotated_at')
    .eq('firm_id', firmId).eq('membership_id', membershipId).maybeSingle());
  if (existing?.token) {
    return res.json({ data: { token: existing.token, rotatedAt: existing.rotated_at } });
  }
  const token = randomBytes(24).toString('hex');
  const created = unwrap(await db.from('calendar_feeds')
    .insert({ firm_id: firmId, membership_id: membershipId, user_id: userId, token })
    .select('token, rotated_at')
    .single());
  if (!created) throw new HttpError(500, 'Could not create calendar feed.');
  res.status(201).json({ data: { token: created.token, rotatedAt: created.rotated_at } });
});

router.post('/calendar-feed/rotate', async (req, res) => {
  const { db, firmId } = firmContext(req);
  const membershipId = req.firm!.membershipId;
  const userId = req.auth.userId;
  const token = randomBytes(24).toString('hex');
  const updated = unwrap(await db.from('calendar_feeds')
    .upsert(
      { firm_id: firmId, membership_id: membershipId, user_id: userId, token, rotated_at: new Date().toISOString() },
      { onConflict: 'firm_id,membership_id' },
    )
    .select('token, rotated_at')
    .single());
  if (!updated) throw new HttpError(500, 'Could not rotate calendar feed.');
  res.json({ data: { token: updated.token, rotatedAt: updated.rotated_at } });
});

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
  if (!body.confirmed) await checkDiaryEntry(db, firmId, { ...body, assignedToMembershipId: body.assignedToMembershipId ?? req.firm!.membershipId });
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
  const { assignedToMembershipId: assignee, confirmed, ...body } = req.body;
  const eventId = idParam(req);
  if (assignee && !confirmed) await checkHandover(db, firmId, eventId, assignee, body.startsAt);
  const changes = Object.values(body).some((value) => value !== undefined);
  if (changes) {
    unwrap(await db.rpc('update_diary_event', {
      p_firm_id: firmId, p_event_id: eventId, p_status: body.status ?? null, p_title: body.title ?? null,
      p_description: body.description ?? null, p_starts_at: body.startsAt ?? null, p_ends_at: body.endsAt === null ? '-infinity' : body.endsAt ?? null,
      p_all_day: body.allDay ?? null, p_location: body.location ?? null,
      p_source_reference: body.sourceReference ?? null, p_source_note: body.sourceNote ?? null,
    }));
  }
  if (assignee) {
    const handed = await db.rpc('assign_diary_event', { p_firm_id: firmId, p_event_id: eventId, p_assignee_membership_id: assignee });
    if (handed.error) {
      const refused = toHttpError(handed.error);
      throw changes ? new HttpError(refused.status, `The other changes were saved, but it was not handed over. ${refused.message}`) : refused;
    }
  }
  res.json({ data: { id: eventId } });
});

// Adjournment: keep what happened on the old entry and open the next date.
router.post('/:id/adjourn', validateRequest(adjournDiaryEventSchema), async (req, res) => {
  const { db, firmId } = firmContext(req);
  const body = req.body;
  const eventId = idParam(req);
  const old = unwrap(await db.from('diary_events')
    .select('id, matter_id, event_type, title, description, starts_at, timezone, location, status, assigned_to_membership_id')
    .eq('firm_id', firmId).eq('id', eventId).maybeSingle()) as Record<string, string | null> | null;
  if (!old) throw new HttpError(404, 'Diary event not found.');
  if (old.status !== 'scheduled') throw new HttpError(400, 'Only a scheduled entry can be adjourned.');
  if (!body.confirmed) await checkDiaryEntry(db, firmId, { startsAt: body.startsAt, title: old.title!, eventType: old.event_type!, allDay: body.allDay, assignedToMembershipId: body.assignedToMembershipId ?? old.assigned_to_membership_id ?? undefined }, eventId);
  const day = new Date(old.starts_at!).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: old.timezone ?? 'Africa/Lagos' });
  const note = `Adjourned from ${day}. ${body.outcome}`.slice(0, 2000);
  const id = unwrap(await db.rpc('create_diary_event', {
    p_firm_id: firmId, p_event_type: old.event_type, p_title: old.title, p_description: null,
    p_starts_at: body.startsAt, p_ends_at: null, p_all_day: body.allDay, p_timezone: old.timezone,
    p_location: old.location, p_source_type: 'manual', p_source_reference: null, p_source_note: note,
    p_matter_id: old.matter_id, p_assigned_to_membership_id: body.assignedToMembershipId ?? old.assigned_to_membership_id,
  }));
  unwrap(await db.rpc('update_diary_event', {
    p_firm_id: firmId, p_event_id: eventId, p_status: 'completed', p_title: null,
    p_description: [old.description, `Outcome: ${body.outcome}`].filter(Boolean).join('\n').slice(0, 5000),
    p_starts_at: null, p_ends_at: null, p_all_day: null, p_location: null, p_source_reference: null, p_source_note: null,
  }));
  res.status(201).json({ data: { id } });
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
