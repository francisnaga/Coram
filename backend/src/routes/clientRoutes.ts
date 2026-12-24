
import express from 'express';
import { getClients, createClient, updateClient, deleteClient } from '../controllers/clientController';
import { requireAuth } from '../middleware/auth';
import { requireFirmContext } from '../middleware/firmContext';
import { validateRequest } from '../middleware/validate';
import { clientSchema } from '../schemas/clientSchema';

const router = express.Router();

router.get('/', requireAuth, requireFirmContext, getClients);
router.post('/', requireAuth, requireFirmContext, validateRequest(clientSchema), createClient);
router.put('/:id', requireAuth, requireFirmContext, validateRequest(clientSchema), updateClient);
router.delete('/:id', requireAuth, requireFirmContext, deleteClient);

export default router;
