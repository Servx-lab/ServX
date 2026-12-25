import { Router } from 'express';

import requireAuth from '../../core/middleware/requireAuth';
import * as controller from './controller';

const router = Router();
router.use(requireAuth);

router.get('/incidents', controller.getIncidents);
router.patch('/incidents/:id', controller.updateStatus);
router.post('/incidents/:id/read', controller.readAgain);
router.get('/status', controller.getStatus);
router.post('/check', controller.checkNow);

export default router;
