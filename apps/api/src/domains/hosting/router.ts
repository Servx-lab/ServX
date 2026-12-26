import { Router } from 'express';

import requireAuth from '../../core/middleware/requireAuth';

import { getFailuresHistory, getRollback, getVersions, postRollback } from './controller';

const router = Router();

// Failure History
router.get('/failures/history', requireAuth, getFailuresHistory);

// Which version of a service is online
router.get('/:connectionId/versions', requireAuth, getVersions);
router.post('/:connectionId/rollback', requireAuth, postRollback);
router.get('/:connectionId/rollback', requireAuth, getRollback);

export default router;
