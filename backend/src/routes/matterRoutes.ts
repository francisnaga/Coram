import express from 'express';
import {
  createMatter,
  createMatterParty,
  getMatter,
  getMatterTypes,
  listMatters,
  updateMatter,
} from '../controllers/matterController';
import { requireAuth } from '../middleware/auth';
import { requireFirmContext } from '../middleware/firmContext';
import { validateRequest } from '../middleware/validate';
import {
  createMatterPartySchema,
  createMatterSchema,
  updateMatterSchema,
} from '../schemas/matterSchema';

const router = express.Router();

router.use(requireAuth, requireFirmContext);
router.get('/types', getMatterTypes);
router.get('/', listMatters);
router.post('/', validateRequest(createMatterSchema), createMatter);
router.get('/:id', getMatter);
router.patch('/:id', validateRequest(updateMatterSchema), updateMatter);
router.post('/:id/parties', validateRequest(createMatterPartySchema), createMatterParty);

export default router;
