import { Router } from 'express';

import requireAuth from '../../core/middleware/requireAuth';

import { 
  listDatabases, 
  listCollections, 
  listDocuments, 
  testConnection, 
  getStats 
} from './controller';

const router = Router();

router.get('/explore/databases', requireAuth, listDatabases);
router.get('/explore/collections', requireAuth, listCollections);
router.post('/explore/documents', requireAuth, listDocuments);

router.post('/test-connection', requireAuth, testConnection);
router.get('/stats', requireAuth, getStats);

export default router;
