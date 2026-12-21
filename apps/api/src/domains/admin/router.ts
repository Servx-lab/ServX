import { Router } from 'express';

import requireAuth from '../../core/middleware/requireAuth';
import isAdmin, { requireRole } from '../../core/middleware/isAdmin';
import {
  getMyRole,
  inviteAdmin,
  listAdmins,
  revokeAdmin,
  getPermissions,
  updatePermissions,
  getResources,
} from './controller';

const router = Router();

const ownerOnly = requireRole('owner');

router.use(requireAuth, isAdmin);

router.get('/me', getMyRole);
router.get('/list', listAdmins);
router.get('/permissions/:userId', getPermissions);

router.post('/invite', ownerOnly, inviteAdmin);
router.delete('/revoke/:id', ownerOnly, revokeAdmin);
router.post('/permissions/update', ownerOnly, updatePermissions);
router.get('/resources', ownerOnly, getResources);

export default router;
