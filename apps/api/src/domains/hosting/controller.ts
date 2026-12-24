import type { Response, NextFunction } from 'express';

import { getGlobalFailureHistory } from './service';

// GET /api/hosting/failures/history
export async function getFailuresHistory(req: any, res: Response, next: NextFunction) {
  try {
    const history = await getGlobalFailureHistory(req.user.uid);
    res.json({ history });
  } catch (err) {
    next(err);
  }
}
