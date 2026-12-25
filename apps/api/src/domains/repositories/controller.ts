import type { NextFunction, Request, Response } from 'express';
import { ValidationError } from '@servx/errors';
import * as repoService from './service';
import { checkMaintenance, noteSite } from './status';

const handle =
  (work: (req: Request, res: Response) => Promise<unknown>) =>
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      res.json(await work(req, res));
    } catch (err) {
      next(err);
    }
  };

export const registerRepository = handle(async (req) => ({
  success: true,
  ...(await repoService.registerRepository(req.user!.id, String(req.body?.githubRepoId ?? ''))),
}));

export const getUserRepositories = handle(async (req) => ({
  success: true,
  repositories: await repoService.getUserRepositories(req.user!.id),
}));

export const toggleMaintenance = handle(async (req) => {
  const isMaintenance = req.body?.isMaintenance;
  if (typeof isMaintenance !== 'boolean') throw new ValidationError('isMaintenance must be true or false.');
  return { success: true, repository: await repoService.toggleMaintenance(req.user!, String(req.params.pin), isMaintenance) };
});

export const removeRepository = handle(async (req) => {
  await repoService.removeRepository(req.user!.id, String(req.params.pin));
  return { success: true };
});

/** Public: apps ask this from the browsers of their visitors. A database error becomes a 500, never "off". */
export const getSdkMaintenanceStatus = handle(async (req, res) => {
  const pin = String(req.params.pin);
  const status = await checkMaintenance(pin);
  if (status !== null) noteSite(pin, req.get('origin'));
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  // An app with an unknown PIN runs normally, and is told why its switch does nothing
  return { isMaintenance: status === true, known: status !== null };
});
