import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { requireAuth } from '../middleware/auth';
import { requireFirmContext } from '../middleware/firmContext';
import { validateRequest } from '../middleware/validate';
import { firmSchema } from '../schemas/firmSchema';
import { inviteSchema, updateFirmSchema, updateMemberSchema } from '../schemas/memberSchema';
import { firmContext, HttpError, idParam, unwrap } from '../lib/http';

const sensitive = () => rateLimit({ windowMs: 60 * 60 * 1000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false });

export const firms = Router();
firms.use(requireAuth);

firms.get('/', async (req, res) => {
  const rows = unwrap(await req.db!
    .from('firm_memberships')
    .select('id, firm_id, role, status, joined_at, firm:firms!inner(id, name, slug, timezone, status)')
    .eq('user_id', req.auth.userId)
    .eq('status', 'active')
    .eq('firms.status', 'active')
    .order('created_at', { ascending: true }));

  res.json({
    data: (rows ?? []).map((row: any) => ({
      ...row.firm,
      membership: { id: row.id, role: row.role, status: row.status, joined_at: row.joined_at },
    })),
  });
});

firms.post('/', sensitive(), validateRequest(firmSchema), async (req, res) => {
  const id = unwrap(await req.db!.rpc('create_firm_workspace', { p_name: req.body.name }));
  res.status(201).json({ data: { id, name: req.body.name, membership: { role: 'principal', status: 'active' } } });
});

/** Settings for the firm named in X-Firm-Id. */
export const currentFirm = Router();
currentFirm.use(requireAuth, requireFirmContext);

currentFirm.patch('/', validateRequest(updateFirmSchema), async (req, res) => {
  const { db, firmId } = firmContext(req);
  const row = unwrap(await db.from('firms').update(req.body).eq('id', firmId).select('id, name, timezone').maybeSingle());
  if (!row) throw new HttpError(403, 'Only a principal can change firm settings.');
  res.json({ data: row });
});

export const members = Router();
members.use(requireAuth, requireFirmContext);

members.get('/', async (req, res) => {
  const { db, firmId } = firmContext(req);
  res.json({ data: unwrap(await db.rpc('list_firm_members', { p_firm_id: firmId })) ?? [] });
});

members.get('/invitations', async (req, res) => {
  const { db, firmId } = firmContext(req);
  res.json({
    data: unwrap(await db.from('firm_invitations').select('id, email, role, expires_at')
      .eq('firm_id', firmId).order('created_at', { ascending: false })) ?? [],
  });
});

members.post('/invitations', sensitive(), validateRequest(inviteSchema), async (req, res) => {
  const { db, firmId } = firmContext(req);
  const id = unwrap(await db.rpc('invite_firm_member', { p_firm_id: firmId, p_email: req.body.email, p_role: req.body.role }));
  res.status(201).json({ data: { id } });
});

members.delete('/invitations/:id', async (req, res) => {
  const { db, firmId } = firmContext(req);
  unwrap(await db.rpc('cancel_invitation', { p_firm_id: firmId, p_invitation_id: idParam(req) }));
  res.status(204).end();
});

members.patch('/:id', validateRequest(updateMemberSchema), async (req, res) => {
  const { db, firmId } = firmContext(req);
  const id = unwrap(await db.rpc('update_firm_member', {
    p_firm_id: firmId, p_membership_id: idParam(req),
    p_role: req.body.role ?? null, p_status: req.body.status ?? null,
  }));
  res.json({ data: { id } });
});

/** Invitations addressed to the signed-in user's confirmed email. */
export const invitations = Router();
invitations.use(requireAuth);

invitations.get('/', async (req, res) => {
  res.json({ data: unwrap(await req.db!.rpc('list_my_invitations')) ?? [] });
});

invitations.post('/:id/accept', async (req, res) => {
  const firmId = unwrap(await req.db!.rpc('accept_invitation', { p_invitation_id: idParam(req) }));
  res.json({ data: { firmId } });
});
