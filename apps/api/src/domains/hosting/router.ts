import { Router } from 'express';

import requireAuth from '../../core/middleware/requireAuth';

import { getFailuresHistory } from './controller';

const router = Router();

// Failure History
router.get('/failures/history', requireAuth, getFailuresHistory);

export default router;
