import type { Request, Response, NextFunction } from 'express';

const AdminModel = require('../../../models/Admin');

export type TeamRole = 'owner' | 'editor' | 'viewer';

declare global {
  namespace Express {
    interface Request {
      admin?: Record<string, unknown>;
      id?: string;
    }
  }
}

/** The user's team record, or an owner record for addresses listed in ADMIN_EMAIL. */
export async function findTeamMember(user: { id: string; email: string }): Promise<any | null> {
  const record = await AdminModel.findOne({ id: user.id });
  if (record) return record;

  const email = (user.email || '').toLowerCase();
  const adminEmails = (process.env.ADMIN_EMAIL || '').split(',').map((e) => e.trim().toLowerCase());
  return email && adminEmails.includes(email) ? { id: user.id, email, role: 'owner' } : null;
}

/** Use after requireAuth. */
export const requireRole =
  (...roles: TeamRole[]) =>
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const member = await findTeamMember(req.user!);
      if (!member || !roles.includes(member.role)) {
        res.status(403).json({
          error: 'FORBIDDEN',
          message: member ? `Only a team ${roles.join(' or ')} can do this.` : 'Team access required.',
        });
        return;
      }
      req.admin = member;
      req.id = req.user!.id;
      next();
    } catch (error) {
      next(error);
    }
  };

const isAdmin = requireRole('owner', 'editor', 'viewer');

export default isAdmin;
