import { Router } from 'express';

import requireAuth from '../../core/middleware/requireAuth';
import {
  getGoogleAuthUrl,
  handleGoogleCallback,
  connectGmail,
  getGmailStatus,
  getInbox,
} from './controller';

const router = Router();

router.get('/auth/google/url', requireAuth, getGoogleAuthUrl);
router.get('/auth/google/callback', handleGoogleCallback);
router.post('/gmail/connect', requireAuth, connectGmail);
router.get('/gmail/status', requireAuth, getGmailStatus);
router.get('/gmail/inbox', requireAuth, getInbox);

export default router;
