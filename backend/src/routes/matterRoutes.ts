import { Router } from 'express';
import { requireAuth } from '../middleware/auth';
import { requireFirmContext } from '../middleware/firmContext';
import { validateRequest } from '../middleware/validate';
import { createMatterPartySchema, createMatterSchema, updateMatterSchema } from '../schemas/matterSchema';
import { matterAccessSchema } from '../schemas/memberSchema';
import { firmContext, HttpError, idParam, listResponse, oneOf, pageOf, queryString, searchPattern, unwrap } from '../lib/http';

const router = Router();
router.use(requireAuth, requireFirmContext);

router.get('/types', async (req, res) => {
  const { db, firmId } = firmContext(req);
  res.json({
    data: unwrap(await db.from('matter_types').select('id, name, slug, description, sort_order')
      .eq('firm_id', firmId).eq('is_active', true).order('sort_order', { ascending: true })) ?? [],
  });
});

router.get('/', async (req, res) => {
  const { db, firmId } = firmContext(req);
  const page = pageOf(req);
  let query = db.from('matters')
    .select('id, reference, title, status, priority, opened_at, updated_at, matter_types(name, slug), matter_parties(id, party_name, relationship_role, is_primary)', { count: 'exact' })
    .eq('firm_id', firmId).order('updated_at', { ascending: false }).range(page.from, page.to);

  const status = queryString(req, 'status');
  if (status === 'active') query = query.in('status', ['open', 'on_hold']);
  else if (oneOf(status, ['open', 'on_hold', 'completed', 'archived'])) query = query.eq('status', status!);

  const search = queryString(req, 'search');
  if (search) {
    const pattern = searchPattern(search);
    query = query.or(`title.ilike.${pattern},reference.ilike.${pattern}`);
  }
  res.json(listResponse(await query, page));
});

router.post('/', validateRequest(createMatterSchema), async (req, res) => {
  const { db, firmId } = firmContext(req);
  const { title, matterTypeId, priority, description, clientId } = req.body;
  const id = unwrap(await db.rpc('create_matter', {
    p_firm_id: firmId, p_title: title, p_matter_type_id: matterTypeId, p_priority: priority,
    p_description: description ?? null, p_client_id: clientId ?? null, p_lead_membership_id: null,
  }));
  res.status(201).json({ data: { id } });
});

router.get('/:id', async (req, res) => {
  const { db, firmId } = firmContext(req);
  const row = unwrap(await db.from('matters')
    .select('id, firm_id, reference, title, status, priority, description, opened_at, closed_at, created_at, updated_at, lead_membership_id, matter_types(id, name, slug, description), matter_parties(id, party_name, party_type, relationship_role, is_primary, client_id, clients(id, name, contact_info)), matter_assignments(id, membership_id, assignment_role, access_level, assigned_at, revoked_at), matter_activity(id, action, summary, metadata, created_at)')
    .eq('firm_id', firmId).eq('id', idParam(req))
    .order('created_at', { referencedTable: 'matter_activity', ascending: false })
    .limit(100, { referencedTable: 'matter_activity' })
    .maybeSingle());
  if (!row) throw new HttpError(404, 'Matter not found.');
  res.json({ data: row });
});

router.patch('/:id', validateRequest(updateMatterSchema), async (req, res) => {
  const { db, firmId } = firmContext(req);
  const { title, matterTypeId, priority, status, description } = req.body;
  const id = unwrap(await db.rpc('update_matter', {
    p_firm_id: firmId, p_matter_id: idParam(req), p_title: title ?? null, p_description: description ?? null,
    p_matter_type_id: matterTypeId ?? null, p_status: status ?? null, p_priority: priority ?? null,
  }));
  res.json({ data: { id } });
});

router.post('/:id/parties', validateRequest(createMatterPartySchema), async (req, res) => {
  const { db, firmId } = firmContext(req);
  const { partyName, partyType, relationshipRole, clientId, isPrimary } = req.body;
  const id = unwrap(await db.rpc('create_matter_party', {
    p_firm_id: firmId, p_matter_id: idParam(req), p_party_name: partyName, p_relationship_role: relationshipRole,
    p_party_type: partyType, p_client_id: clientId ?? null, p_is_primary: isPrimary,
  }));
  res.status(201).json({ data: { id } });
});

router.put('/:id/access', validateRequest(matterAccessSchema), async (req, res) => {
  const { db, firmId } = firmContext(req);
  unwrap(await db.rpc('set_matter_access', {
    p_firm_id: firmId, p_matter_id: idParam(req),
    p_membership_id: req.body.membershipId, p_access_level: req.body.accessLevel,
  }));
  res.status(204).end();
});

export default router;
