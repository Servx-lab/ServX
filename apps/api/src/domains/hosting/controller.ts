import type { Response, NextFunction } from 'express';

import { ValidationError } from '@servx/errors';

import { followRollback, listVersions, startRollback } from './rollback';
import { getGlobalFailureHistory } from './service';
import { comparePlaces, listPlaces } from './settings';

/** Reads these texts from a query or body. All of them have to be there. */
function texts<K extends string>(from: any, ...names: K[]): Record<K, string> {
  const wrong = names.find((name) => typeof from?.[name] !== 'string' || !from[name] || from[name].length > 300);
  if (wrong) throw new ValidationError(`Missing ${wrong}`);
  return from;
}

// GET /api/hosting/failures/history
export async function getFailuresHistory(req: any, res: Response, next: NextFunction) {
  try {
    const history = await getGlobalFailureHistory(req.user.uid);
    res.json({ history });
  } catch (err) {
    next(err);
  }
}

// GET /api/hosting/settings/places
export async function getPlaces(req: any, res: Response, next: NextFunction) {
  try {
    res.json(await listPlaces(req.user.uid));
  } catch (err) {
    next(err);
  }
}

const place = (from: any) => ({
  ...texts(from, 'provider', 'connectionId', 'serviceId'),
  environment: typeof from.environment === 'string' ? from.environment.slice(0, 100) : '',
});

// POST /api/hosting/settings/compare { left, right }: each { provider, connectionId, serviceId, environment }
export async function postCompare(req: any, res: Response, next: NextFunction) {
  try {
    res.setHeader('Cache-Control', 'no-store');
    res.json(await comparePlaces(req.user.uid, place(req.body?.left), place(req.body?.right)));
  } catch (err) {
    next(err);
  }
}

// GET /api/hosting/:connectionId/versions?serviceId=
export async function getVersions(req: any, res: Response, next: NextFunction) {
  try {
    const { serviceId } = texts(req.query, 'serviceId');
    res.json(await listVersions(req.user.uid, req.params.connectionId, serviceId));
  } catch (err) {
    next(err);
  }
}

// POST /api/hosting/:connectionId/rollback { serviceId, versionId, name? }
export async function postRollback(req: any, res: Response, next: NextFunction) {
  try {
    const { serviceId, versionId } = texts(req.body, 'serviceId', 'versionId');
    const name = typeof req.body.name === 'string' ? req.body.name.slice(0, 100) : '';
    res.json({ ref: await startRollback(req.user.uid, req.params.connectionId, serviceId, versionId, name) });
  } catch (err) {
    next(err);
  }
}

// GET /api/hosting/:connectionId/rollback?serviceId=&versionId=&ref=
export async function getRollback(req: any, res: Response, next: NextFunction) {
  try {
    const { serviceId, versionId } = texts(req.query, 'serviceId', 'versionId');
    res.json(await followRollback(req.user.uid, req.params.connectionId, serviceId, versionId, String(req.query.ref ?? '')));
  } catch (err) {
    next(err);
  }
}
