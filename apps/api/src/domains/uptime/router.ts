import { Router, type NextFunction, type Request, type Response } from 'express';

import requireAuth from '../../core/middleware/requireAuth';
import * as service from './service';

const handle = (answer: (uid: string, id: string, body: Record<string, unknown>) => Promise<object | void>) => async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    res.json((await answer(req.user!.id, String(req.params.id), req.body ?? {})) ?? { ok: true });
  } catch (error) {
    next(error);
  }
};

const router = Router();
router.use(requireAuth);

router.get('/', handle((uid) => service.getUptime(uid)));
router.get('/suggestions', handle(async (uid) => ({ suggestions: await service.getSuggestions(uid) })));
router.post('/', handle(async (uid, _id, body) => ({ monitor: await service.addMonitor(uid, body) })));
router.patch('/:id', handle(async (uid, id, body) => ({ monitor: await service.updateMonitor(uid, id, body) })));
router.delete('/:id', handle((uid, id) => service.removeMonitor(uid, id)));

export default router;
