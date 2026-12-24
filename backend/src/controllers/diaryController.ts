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
    return res.status(400).json({ error: error.message || 'The diary event request is invalid.' });
  }
  if (error.code === 'P0002') return res.status(404).json({ error: 'Diary event not found.' });
  return res.status(500).json({ error: 'The diary operation could not be completed.' });
};

const validDate = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= 40 && !Number.isNaN(Date.parse(value));

export const listDiaryEvents = async (req: Request, res: Response) => {
  const context = getContext(req);
  if (!context) return res.status(400).json({ error: 'An active firm is required.' });

  let query = context.client
    .from('diary_events')
    .select('id, event_type, title, description, starts_at, ends_at, all_day, timezone, location, source_type, source_reference, source_note, status, verification_status, assigned_to_membership_id, created_by_membership_id, matter_id, matters(id, reference, title, matter_assignments(membership_id, access_level, revoked_at))')
    .eq('firm_id', context.firmId)
    .order('starts_at', { ascending: true });

  const eventType = typeof req.query.eventType === 'string' ? req.query.eventType : undefined;
  if (eventType && ['hearing', 'filing_deadline', 'appointment', 'meeting', 'follow_up', 'other'].includes(eventType)) {
    query = query.eq('event_type', eventType);
  }

  const status = typeof req.query.status === 'string' ? req.query.status : undefined;
  if (status && ['scheduled', 'completed', 'cancelled'].includes(status)) {
    query = query.eq('status', status);
  }

  const verificationStatus = typeof req.query.verificationStatus === 'string' ? req.query.verificationStatus : undefined;
  if (verificationStatus && ['not_required', 'unverified', 'verified', 'disputed'].includes(verificationStatus)) {
    query = query.eq('verification_status', verificationStatus);
  }

  const from = req.query.from;
  if (from !== undefined) {
    if (!validDate(from)) return res.status(400).json({ error: 'Invalid start of diary range.' });
    query = query.gte('starts_at', from);
  }

  const to = req.query.to;
  if (to !== undefined) {
    if (!validDate(to)) return res.status(400).json({ error: 'Invalid end of diary range.' });
    query = query.lte('starts_at', to);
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

export const getDiaryEvent = async (req: Request, res: Response) => {
  const id = getValidId(req);
  if (!id) return res.status(400).json({ error: 'Invalid diary event identifier.' });
  const context = getContext(req);
  if (!context) return res.status(400).json({ error: 'An active firm is required.' });

  const { data, error } = await context.client
    .from('diary_events')
    .select('id, firm_id, matter_id, event_type, title, description, starts_at, ends_at, all_day, timezone, location, source_type, source_reference, source_note, status, verification_status, assigned_to_membership_id, created_by_membership_id, verified_by_membership_id, verified_at, verification_note, created_at, updated_at, matters(id, reference, title), diary_event_activity(id, action, summary, metadata, created_at)')
    .eq('firm_id', context.firmId)
    .eq('id', id)
    .maybeSingle();

  if (error) return sendDatabaseError(res, error);
  if (!data) return res.status(404).json({ error: 'Diary event not found.' });
  return res.json({ data });
};

export const createDiaryEvent = async (req: Request, res: Response) => {
  const context = getContext(req);
  if (!context) return res.status(400).json({ error: 'An active firm is required.' });

  const {
    eventType, title, description, startsAt, endsAt, allDay, timezone, location,
    sourceType, sourceReference, sourceNote, matterId, assignedToMembershipId,
  } = req.body;

  const { data, error } = await context.client.rpc('create_diary_event', {
    p_firm_id: context.firmId,
    p_event_type: eventType,
    p_title: title,
    p_description: description ?? null,
    p_starts_at: startsAt,
    p_ends_at: endsAt ?? null,
    p_all_day: allDay ?? false,
    p_timezone: timezone ?? null,
    p_location: location ?? null,
    p_source_type: sourceType ?? 'manual',
    p_source_reference: sourceReference ?? null,
    p_source_note: sourceNote ?? null,
    p_matter_id: matterId ?? null,
    p_assigned_to_membership_id: assignedToMembershipId ?? null,
  });

  if (error) return sendDatabaseError(res, error);
  if (typeof data !== 'string') return res.status(500).json({ error: 'Diary event creation returned an invalid result.' });
  return res.status(201).json({ data: { id: data } });
};

export const updateDiaryEvent = async (req: Request, res: Response) => {
  const id = getValidId(req);
  if (!id) return res.status(400).json({ error: 'Invalid diary event identifier.' });
  const context = getContext(req);
  if (!context) return res.status(400).json({ error: 'An active firm is required.' });

  const { status, title, description, startsAt, endsAt, allDay, location, sourceReference, sourceNote } = req.body;
  const { data, error } = await context.client.rpc('update_diary_event', {
    p_firm_id: context.firmId,
    p_event_id: id,
    p_status: status ?? null,
    p_title: title ?? null,
    p_description: description ?? null,
    p_starts_at: startsAt ?? null,
    p_ends_at: endsAt ?? null,
    p_all_day: allDay ?? null,
    p_location: location ?? null,
    p_source_reference: sourceReference ?? null,
    p_source_note: sourceNote ?? null,
  });

  if (error) return sendDatabaseError(res, error);
  if (typeof data !== 'string') return res.status(404).json({ error: 'Diary event not found.' });
  return res.json({ data: { id: data } });
};

export const verifyDiaryEvent = async (req: Request, res: Response) => {
  const id = getValidId(req);
  if (!id) return res.status(400).json({ error: 'Invalid diary event identifier.' });
  const context = getContext(req);
  if (!context) return res.status(400).json({ error: 'An active firm is required.' });

  const { data, error } = await context.client.rpc('verify_diary_event', {
    p_firm_id: context.firmId,
    p_event_id: id,
    p_verification_note: req.body.verificationNote,
  });

  if (error) return sendDatabaseError(res, error);
  if (typeof data !== 'string') return res.status(404).json({ error: 'Diary event not found.' });
  return res.json({ data: { id: data } });
};

export const disputeDiaryEvent = async (req: Request, res: Response) => {
  const id = getValidId(req);
  if (!id) return res.status(400).json({ error: 'Invalid diary event identifier.' });
  const context = getContext(req);
  if (!context) return res.status(400).json({ error: 'An active firm is required.' });

  const { data, error } = await context.client.rpc('dispute_diary_event', {
    p_firm_id: context.firmId,
    p_event_id: id,
    p_dispute_note: req.body.disputeNote,
  });

  if (error) return sendDatabaseError(res, error);
  if (typeof data !== 'string') return res.status(404).json({ error: 'Diary event not found.' });
  return res.json({ data: { id: data } });
};
