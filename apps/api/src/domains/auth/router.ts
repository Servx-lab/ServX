import { Router } from 'express';

import requireAuth, { requireSession } from '../../core/middleware/requireAuth';
import { disconnectGitHub, syncUser } from './controller';

const router = Router();

router.post('/sync', requireSession, syncUser);
router.post('/github/disconnect', requireAuth, disconnectGitHub);

export default router;
