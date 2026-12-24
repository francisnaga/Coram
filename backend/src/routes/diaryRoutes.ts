import express from 'express';
import {
  createDiaryEvent,
  disputeDiaryEvent,
  getDiaryEvent,
  listDiaryEvents,
  updateDiaryEvent,
  verifyDiaryEvent,
} from '../controllers/diaryController';
import { requireAuth } from '../middleware/auth';
import { requireFirmContext } from '../middleware/firmContext';
import { validateRequest } from '../middleware/validate';
import {
  createDiaryEventSchema,
  disputeDiaryEventSchema,
  updateDiaryEventSchema,
  verifyDiaryEventSchema,
} from '../schemas/diaryEventSchema';

const router = express.Router();
router.use(requireAuth, requireFirmContext);

router.get('/', listDiaryEvents);
router.post('/', validateRequest(createDiaryEventSchema), createDiaryEvent);
router.get('/:id', getDiaryEvent);
router.patch('/:id', validateRequest(updateDiaryEventSchema), updateDiaryEvent);
router.post('/:id/verify', validateRequest(verifyDiaryEventSchema), verifyDiaryEvent);
router.post('/:id/dispute', validateRequest(disputeDiaryEventSchema), disputeDiaryEvent);

export default router;
