import { Router } from 'express';

import requireAuth from '../../core/middleware/requireAuth';
import { requireRole } from '../../core/middleware/isAdmin';
import { getUserSearch } from './controller';

const router = Router();

// Names and addresses of every account: only for those who may invite someone
router.get('/search', requireAuth, requireRole('owner'), getUserSearch);

export default router;
