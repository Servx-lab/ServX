import type { Request, Response, NextFunction } from 'express';

import { ConflictError, ValidationError, NotFoundError } from '@servx/errors';
import { HOSTING_PROVIDERS } from '@servx/config';
import type { UserConnectionProvider } from '@servx/types';

import * as svc from './service';
import { resolveAdapter } from '../databases/adapters';
import { canSeeConnection, getTeamGrant, resolveConnectionOwner } from '../admin/service';
import { ForbiddenError } from '@servx/errors';



function getSingleParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) {
    return value[0] ?? '';
  }
  return value ?? '';
}

// POST /api/connections
export async function createConnection(
  req: any,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { name, provider, config } = req.body as {
      name?: string;
      provider?: UserConnectionProvider;
      config?: Record<string, unknown>;
    };

    if (!name || !provider || !config) {
      throw new ValidationError('name, provider, and config are required');
    }

    // An address that can never work is refused here, with the reason, and not on every later visit
    if (!Object.values(HOSTING_PROVIDERS).some((p) => p.dbName === provider)) resolveAdapter(provider, config);

    const result = await svc.saveConnection(req.user.uid, req.user.email, name, provider, config);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
}

// GET /api/connections
export async function listConnections(
  req: any,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const uid = req.user.uid;
    const own = await svc.getUserConnections(uid);

    // Teammates also see what a team owner shared with them, and nothing else of theirs
    const grant = await getTeamGrant(uid);
    const shared = grant
      ? (await svc.getUserConnections(grant.ownerId))
          .filter((c) =>
            canSeeConnection(
              grant.permissions,
              c._id,
              HOSTING_PROVIDERS[c.provider.toLowerCase()] != null ? 'hosting' : 'database'
            )
          )
          .map((c) => ({ ...c, shared: true }))
      : [];

    const filtered = [...own, ...shared];
    res.json(filtered);
  } catch (err) {
    next(err);
  }
}

// DELETE /api/connections/:id
export async function deleteConnection(
  req: any,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const id = getSingleParam(req.params.id as string | string[] | undefined);
    await svc.deleteConnection(id, req.user.uid);
    res.json({ message: 'Connection deleted successfully' });
  } catch (err) {
    if (err instanceof NotFoundError) {
      res.status(404).json({ code: err.code, message: err.message });
      return;
    }
    next(err);
  }
}

// PUT /api/connections/:id/alias
export async function updateConnectionAlias(
  req: any,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const id = getSingleParam(req.params.id as string | string[] | undefined);
    const { alias } = req.body;
    
    if (!alias) {
        throw new ValidationError('Alias is required');
    }

    await svc.updateConnectionAlias(id, req.user.uid, alias);
    res.json({ message: 'Alias updated successfully' });
  } catch (err) {
    if (err instanceof NotFoundError) {
      res.status(404).json({ code: err.code, message: err.message });
      return;
    }
    next(err);
  }
}

// POST /api/connections/hosting/:id/avatar
export async function uploadAvatar(
  req: any,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const id = getSingleParam(req.params.id as string | string[] | undefined);
    
    if (!req.file || !req.file.buffer) {
      throw new ValidationError('No image file provided');
    }

    const result = await svc.uploadAvatar(id, req.user.uid, req.file.buffer);
    res.json({ message: 'Avatar updated successfully', avatarUrl: result.avatarUrl });
  } catch (err) {
    next(err);
  }
}

// GET /api/connections/hosting/:provider/list
export async function getHostingConnectionsList(
  req: any,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const providerKey = getSingleParam(req.params.provider as string | string[] | undefined).toLowerCase();
    if (!HOSTING_PROVIDERS[providerKey]) {
      throw new ValidationError(`Unknown hosting provider: ${providerKey}`);
    }
    const uid = req.user.uid;
    const accounts = await svc.getHostingProviderAccountsList(uid, providerKey);
    const grant = await getTeamGrant(uid);
    if (grant) {
      const theirs = await svc.getHostingProviderAccountsList(grant.ownerId, providerKey);
      accounts.push(
        ...theirs
          .filter((a) => canSeeConnection(grant.permissions, a.connectionId, 'hosting'))
          .map((a) => ({ ...a, shared: true }))
      );
    }
    res.json({ connected: accounts.length > 0, accounts });
  } catch (err) {
    next(err);
  }
}

// GET /api/connections/hosting/:provider/status
export async function getHostingStatus(
  req: any,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const providerKey = getSingleParam(req.params.provider as string | string[] | undefined).toLowerCase();
    if (!HOSTING_PROVIDERS[providerKey]) {
      throw new ValidationError(`Unknown hosting provider: ${providerKey}`);
    }
    const forceRefresh = req.query.refresh === 'true';
    const connectionId = getSingleParam(req.query.connectionId as string | string[] | undefined);
    const ownerUid = await resolveConnectionOwner(req.user.uid, connectionId, 'hosting');
    const result = await svc.getHostingProviderStatus(ownerUid, providerKey, forceRefresh, connectionId);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

// GET /api/connections/hosting/:provider/env/:serviceId
export async function getHostingEnvForService(
  req: any,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const providerKey = getSingleParam(req.params.provider as string | string[] | undefined).toLowerCase();
    const serviceId = getSingleParam(req.params.serviceId as string | string[] | undefined);
    const connectionId = getSingleParam(req.query.connectionId as string | string[] | undefined);
    // These are secrets: sharing an account with a teammate shares its services and logs, not its keys
    if (connectionId && (await resolveConnectionOwner(req.user.uid, connectionId, 'hosting')) !== req.user.uid) {
      throw new ForbiddenError('Only the owner of this account can see its environment variables.');
    }
    const variables = await svc.getHostingEnvironmentVariables(req.user.uid, providerKey, serviceId, connectionId);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ variables });
  } catch (err) {
    next(err);
  }
}

// GET /api/connections/hosting/:provider/logs/:serviceId
export async function getHostingServiceLogs(
  req: any,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const providerKey = getSingleParam(req.params.provider as string | string[] | undefined).toLowerCase();
    const serviceId = getSingleParam(req.params.serviceId as string | string[] | undefined);
    const connectionId = getSingleParam(req.query.connectionId as string | string[] | undefined);
    const ownerUid = await resolveConnectionOwner(req.user.uid, connectionId, 'hosting');
    const logs = await svc.getHostingLogs(ownerUid, providerKey, serviceId, connectionId);
    res.json({ logs });
  } catch (err) {
    next(err);
  }
}

// GET /api/connections/hosting/:provider/deployments/:deploymentId/logs
export async function getHostingDeploymentLogs(req: any, res: Response, next: NextFunction): Promise<void> {
  try {
    const connectionId = getSingleParam(req.query.connectionId);
    const ownerUid = await resolveConnectionOwner(req.user.uid, connectionId, 'hosting');
    const logs = await svc.getDeploymentLogs(
      ownerUid,
      getSingleParam(req.params.provider).toLowerCase(),
      getSingleParam(req.params.deploymentId),
      getSingleParam(req.query.serviceId),
      connectionId
    );
    res.json({ logs });
  } catch (err) {
    next(err);
  }
}

// POST /api/connections/hosting/:provider
export async function saveHostingConnection(
  req: any,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const providerKey = getSingleParam(req.params.provider as string | string[] | undefined).toLowerCase();
    if (!HOSTING_PROVIDERS[providerKey]) {
      throw new ValidationError(`Unknown hosting provider: ${providerKey}`);
    }

    const { name, alias, token, edgeConfigId } = req.body as {
      name?: string;
      alias?: string;
      token?: string;
      edgeConfigId?: string;
    };
    const providerLabel = HOSTING_PROVIDERS[providerKey].label;

    if (typeof token !== 'string' || !token.trim()) {
      throw new ValidationError(`${providerLabel} API key is required.`);
    }

    try {
      const result = await svc.saveHostingToken(
        req.user.uid, req.user.email, providerKey, name || providerLabel, alias?.trim() || undefined, token.trim(), { edgeConfigId }
      );
      res.status(201).json(result);
    } catch (dbErr: any) {
      // Two requests at once: the database lets only one of them have the name
      if (dbErr.code === '23505') throw new ConflictError('You already have an account with this name. Choose another one.');
      throw dbErr;
    }
  } catch (err) {
    next(err);
  }
}

// DELETE /api/connections/hosting/:provider
export async function deleteHostingConnection(
  req: any,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const providerKey = getSingleParam(req.params.provider as string | string[] | undefined).toLowerCase();
    if (!HOSTING_PROVIDERS[providerKey]) {
      throw new ValidationError(`Unknown hosting provider: ${providerKey}`);
    }
    
    await svc.deleteHostingToken(req.user.uid, providerKey);
    res.json({ message: 'Hosting connection deleted successfully' });
  } catch (err) {
    next(err);
  }
}
