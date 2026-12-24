import express from 'express';
import {
  createWorkItem,
  getWorkItem,
  listWorkItems,
  updateWorkItem,
} from '../controllers/workItemController';
import { requireAuth } from '../middleware/auth';
import { requireFirmContext } from '../middleware/firmContext';
import { validateRequest } from '../middleware/validate';
import { createWorkItemSchema, updateWorkItemSchema } from '../schemas/workItemSchema';

const router = express.Router();
router.use(requireAuth, requireFirmContext);

router.get('/', listWorkItems);
router.post('/', validateRequest(createWorkItemSchema), createWorkItem);
router.get('/:id', getWorkItem);
router.patch('/:id', validateRequest(updateWorkItemSchema), updateWorkItem);

export default router;
