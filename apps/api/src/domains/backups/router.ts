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

router.get('/', handle((uid) => service.getBackups(uid)));
router.post('/stores', handle(async (uid, _id, body) => ({ store: await service.addStore(uid, body) })));
router.put('/stores/:id/keys', handle(async (uid, id, body) => ({ store: await service.changeKeys(uid, id, body) })));
router.delete('/stores/:id', handle((uid, id) => service.removeStore(uid, id)));
router.post('/plans', handle(async (uid, _id, body) => ({ plan: await service.addPlan(uid, body) })));
router.patch('/plans/:id', handle((uid, id, body) => service.changePlan(uid, id, body)));
router.post('/plans/:id/run', handle((uid, id) => service.backUpNow(uid, id)));
router.delete('/plans/:id', handle((uid, id) => service.removePlan(uid, id)));
router.post('/runs/:id/link', handle((uid, id) => service.linkToRun(uid, id)));

export default router;
