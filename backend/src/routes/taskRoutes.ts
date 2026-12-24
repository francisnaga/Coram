import express from 'express';
import {
  createTask,
  getTask,
  listTasks,
  updateTask,
} from '../controllers/taskController';
import { requireAuth } from '../middleware/auth';
import { requireFirmContext } from '../middleware/firmContext';
import { validateRequest } from '../middleware/validate';
import { createTaskSchema, updateTaskSchema } from '../schemas/taskSchema';

const router = express.Router();
router.use(requireAuth, requireFirmContext);

router.get('/', listTasks);
router.post('/', validateRequest(createTaskSchema), createTask);
router.get('/:id', getTask);
router.patch('/:id', validateRequest(updateTaskSchema), updateTask);

export default router;
