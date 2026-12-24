import express from 'express';
import { createFirm, getMyFirms } from '../controllers/firmController';
import { requireAuth } from '../middleware/auth';
import { validateRequest } from '../middleware/validate';
import { firmSchema } from '../schemas/firmSchema';

const router = express.Router();

router.get('/', requireAuth, getMyFirms);
router.post('/', requireAuth, validateRequest(firmSchema), createFirm);

export default router;
