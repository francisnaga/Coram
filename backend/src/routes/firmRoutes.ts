import express from 'express';
import {
  createFirm,
  getFirmMembers,
  getMyFirms,
  updateCurrentFirm,
} from '../controllers/firmController';
import { requireAuth } from '../middleware/auth';
import { requireFirmContext } from '../middleware/firmContext';
import { validateRequest } from '../middleware/validate';
import { firmSchema, updateFirmSchema } from '../schemas/firmSchema';

const router = express.Router();

router.get('/', requireAuth, getMyFirms);
router.post('/', requireAuth, validateRequest(firmSchema), createFirm);
router.get('/members', requireAuth, requireFirmContext, getFirmMembers);
router.patch('/current', requireAuth, requireFirmContext, validateRequest(updateFirmSchema), updateCurrentFirm);

export default router;
