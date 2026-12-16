import { Router } from 'express';

import requireAuth from '../../core/middleware/requireAuth';

import { getFailuresHistory, disconnectHosting } from './controller';

const router = Router();

// Failure History
router.get('/failures/history', requireAuth, getFailuresHistory);

// Disconnect Hosting Provider
router.delete('/disconnect', requireAuth, disconnectHosting);

export default router;
