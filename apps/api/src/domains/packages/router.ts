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

router.get('/', handle((uid) => service.getPackages(uid)));
router.post('/', handle(async (uid, _id, body) => ({ watch: await service.addWatch(uid, body) })));
router.post('/:id/check', handle((uid, id) => service.checkNow(uid, id)));
router.delete('/:id', handle((uid, id) => service.removeWatch(uid, id)));
router.patch('/findings/:id', handle((uid, id, body) => service.hideFinding(uid, id, body)));

export default router;
