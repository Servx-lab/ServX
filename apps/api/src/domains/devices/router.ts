import { Router } from 'express';
import requireAuth, { requireSession } from '../../core/middleware/requireAuth';
import {
  listenRequests,
  listenApproval,
  approveDevice,
  listDevices,
  revokeDevice,
  setMainDevice
} from './controller';

const router = Router();

// SSE Channels
router.get('/listen-requests', requireAuth, listenRequests);
router.get('/listen-approval/:fingerprint', requireSession, listenApproval);

// Standard endpoints
router.get('/', requireAuth, listDevices);
router.delete('/:id', requireAuth, revokeDevice);

// Action mutations
router.post('/approve', requireAuth, approveDevice);
router.post('/set-main', requireSession, setMainDevice);

export default router;
