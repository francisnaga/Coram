import express from 'express';
import {
  createClient,
  deleteClient,
  getClient,
  getClients,
  updateClient,
} from '../controllers/clientController';
import { requireAuth } from '../middleware/auth';
import { requireFirmContext } from '../middleware/firmContext';
import { validateRequest } from '../middleware/validate';
import { createClientSchema, updateClientSchema } from '../schemas/clientSchema';

const router = express.Router();

router.use(requireAuth, requireFirmContext);

router.get('/', getClients);
router.get('/:id', getClient);
router.post('/', validateRequest(createClientSchema), createClient);
router.put('/:id', validateRequest(updateClientSchema), updateClient);
router.patch('/:id', validateRequest(updateClientSchema), updateClient);
router.delete('/:id', deleteClient);

export default router;
