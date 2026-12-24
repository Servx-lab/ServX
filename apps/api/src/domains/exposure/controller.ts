import type { Response, NextFunction } from 'express';

import {
  runScan,
  getExposureSummary,
  getFindings,
  getAssets,
  removeDomain,
} from './service';

// GET /api/exposure/summary
export async function getSummary(req: any, res: Response, next: NextFunction): Promise<void> {
  try {
    const summary = await getExposureSummary(req.user.uid);
    res.json(summary);
  } catch (err) {
    next(err);
  }
}

// GET /api/exposure/findings?category=critical
export async function listFindings(req: any, res: Response, next: NextFunction): Promise<void> {
  try {
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const findings = await getFindings(req.user.uid, category);
    res.json({ findings });
  } catch (err) {
    next(err);
  }
}

// GET /api/exposure/assets
export async function listAssets(req: any, res: Response, next: NextFunction): Promise<void> {
  try {
    const assets = await getAssets(req.user.uid);
    res.json({ assets });
  } catch (err) {
    next(err);
  }
}

// POST /api/exposure/scan  { domain }
export async function startScan(req: any, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await runScan(req.user.uid, req.user.email, req.body?.domain);
    res.status(200).json({ message: 'Scan complete', ...result });
  } catch (err) {
    next(err);
  }
}

// DELETE /api/exposure/domains/:domain
export async function deleteDomain(req: any, res: Response, next: NextFunction): Promise<void> {
  try {
    await removeDomain(req.user.uid, req.params.domain);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}
