import { Router } from 'express';

import requireAuth from '../../core/middleware/requireAuth';

import { getFailuresHistory, getPlaces, getRollback, getVersions, postCompare, postRollback } from './controller';

const router = Router();

// Failure History
router.get('/failures/history', requireAuth, getFailuresHistory);

// Environment variables of two places side by side
router.get('/settings/places', requireAuth, getPlaces);
router.post('/settings/compare', requireAuth, postCompare);

// Which version of a service is online
router.get('/:connectionId/versions', requireAuth, getVersions);
router.post('/:connectionId/rollback', requireAuth, postRollback);
router.get('/:connectionId/rollback', requireAuth, getRollback);

export default router;
