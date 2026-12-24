import type { Request, Response, NextFunction } from 'express';

import { isAppError } from '@servx/errors';

const autoMedicMiddleware = require('../../../middleware/autoMedicMiddleware');

const errorHandler = async (
  err: unknown,
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  if (isAppError(err)) {
    res.status(err.statusCode).json({ error: err.code, message: err.message });
    return;
  }

  // Bad input that express itself refused (broken JSON, a too large upload, a foreign origin) is not an incident
  // `expose` marks http errors raised for this request; a GitHub or Google error also has a status, but not that
  const refused = err as { status?: number; expose?: boolean; name?: string; code?: string; message?: string };
  if (refused?.name === 'MulterError' || refused?.expose) {
    const status = refused.name === 'MulterError' ? 400 : refused.status || 400;
    const message = refused.code === 'LIMIT_FILE_SIZE' || status === 413 ? 'This upload is too large.' : 'The request could not be read.';
    res.status(status).json({ error: 'BAD_REQUEST', message: status === 403 ? refused.message : message });
    return;
  }

  // Non-operational error: run Auto-Medic analysis pipeline, then fall back to 500
  console.error('[errorHandler] Unhandled error:', err);

  try {
    await new Promise<void>((resolve, reject) => {
      autoMedicMiddleware(err, req, res, (passedErr: unknown) => {
        if (passedErr) {
          reject(passedErr);
        } else {
          resolve();
        }
      });
    });
  } catch {
    // autoMedicMiddleware failed or called next(err) — send plain 500
    if (!res.headersSent) {
      res.status(500).json({ error: 'INTERNAL_ERROR' });
    }
  }
};

export default errorHandler;
