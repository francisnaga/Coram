import { checkClientName } from '../lib/checks';
import { Router } from 'express';
import { requireAuth } from '../middleware/auth';
import { requireFirmContext } from '../middleware/firmContext';
import { validateRequest } from '../middleware/validate';
import { clientSchema, updateClientSchema } from '../schemas/clientSchema';
import { firmContext, HttpError, idParam, listResponse, pageOf, queryString, searchPattern, unwrap } from '../lib/http';

const COLUMNS = 'id, firm_id, name, contact_info, created_at, archived_at';
const router = Router();
router.use(requireAuth, requireFirmContext);

router.get('/', async (req, res) => {
  const { db, firmId } = firmContext(req);
  const page = pageOf(req);
  let query = db.from('clients').select(COLUMNS, { count: 'exact' }).eq('firm_id', firmId)
    .order('name', { ascending: true }).range(page.from, page.to);
  query = queryString(req, 'archived') === 'true' ? query.not('archived_at', 'is', null) : query.is('archived_at', null);
  const search = queryString(req, 'search');
  if (search) query = query.ilike('name', searchPattern(search));
  res.json(listResponse(await query, page));
});

router.post('/', validateRequest(clientSchema), async (req, res) => {
  const { db, firmId } = firmContext(req);
  if (!req.body.confirmed) await checkClientName(db, firmId, req.body.name);
  const row = unwrap(await db.from('clients')
    .insert({ firm_id: firmId, user_id: req.auth.userId, name: req.body.name, contact_info: req.body.contact_info || null })
    .select(COLUMNS).single());
  res.status(201).json({ data: row });
});

router.patch('/:id', validateRequest(updateClientSchema), async (req, res) => {
  const { db, firmId } = firmContext(req);
  const { name, contact_info, archived } = req.body;
  // Only send the fields the caller provided, so nothing is wiped by omission.
  const changes: Record<string, unknown> = {};
  if (name !== undefined) changes.name = name;
  if (contact_info !== undefined) changes.contact_info = contact_info || null;
  if (archived !== undefined) changes.archived_at = archived ? new Date().toISOString() : null;

  const row = unwrap(await db.from('clients').update(changes)
    .eq('id', idParam(req)).eq('firm_id', firmId).select(COLUMNS).maybeSingle());
  if (!row) throw new HttpError(404, 'Client not found, or you cannot edit it.');
  res.json({ data: row });
});

export default router;
