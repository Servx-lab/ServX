import { Router } from 'express';
import multer from 'multer';

import requireAuth from '../../core/middleware/requireAuth';

import {
  createConnection,
  listConnections,
  deleteConnection,
  updateConnectionAlias,
  getHostingStatus,
  getHostingConnectionsList,
  getHostingEnvForService,
  saveHostingConnection,
  deleteHostingConnection,
  uploadAvatar,
  getHostingServiceLogs,
  getHostingDeploymentLogs,
} from './controller';

const upload = multer({ 
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 }
});

const router = Router();

// Generic connections
router.post('/', requireAuth, createConnection);
router.get('/', requireAuth, listConnections);
router.delete('/:id', requireAuth, deleteConnection);
router.put('/:id/alias', requireAuth, updateConnectionAlias);
router.post('/:id/avatar', requireAuth, upload.single('avatar'), uploadAvatar);

// Hosting provider routes (generic)
router.get('/hosting/:provider/env/:serviceId', requireAuth, getHostingEnvForService);
router.get('/hosting/:provider/logs/:serviceId', requireAuth, getHostingServiceLogs);
router.get('/hosting/:provider/deployments/:deploymentId/logs', requireAuth, getHostingDeploymentLogs);
router.get('/hosting/:provider/list', requireAuth, getHostingConnectionsList);
router.get('/hosting/:provider/status', requireAuth, getHostingStatus);
router.post('/hosting/:provider', requireAuth, saveHostingConnection);
router.delete('/hosting/:provider', requireAuth, deleteHostingConnection);

export default router;
