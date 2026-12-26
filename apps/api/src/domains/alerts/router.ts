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

router.get('/', handle(async (uid) => ({ channels: await service.listChannels(uid) })));
router.post('/', handle(async (uid, _id, body) => ({ channel: await service.addChannel(uid, body) })));
router.patch('/:id', handle(async (uid, id, body) => ({ channel: await service.updateChannel(uid, id, body) })));
router.post('/:id/test', handle(async (uid, id) => ({ channel: await service.testChannel(uid, id) })));
router.delete('/:id', handle((uid, id) => service.removeChannel(uid, id)));

export default router;
