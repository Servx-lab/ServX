import type { Request, Response, NextFunction } from 'express';

import { findTeamMember } from './isAdmin';

const AdminModel = require('../../../models/Admin');

/**
 * After requireAuth: allow if the user is in the Admin collection, or if there are
 * no admins yet (bootstrap — first deployment so someone can search/invite the first team).
 */
const requireAdminOrBootstrap = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const member = await findTeamMember(req.user!);
    if (!member && (await AdminModel.countDocuments()) > 0) {
      res.status(403).json({ message: 'Forbidden: Admin access required' });
      return;
    }
    if (member) req.admin = member;
    req.id = req.user!.id;
    next();
  } catch (error) {
    next(error);
  }
};

export default requireAdminOrBootstrap;
