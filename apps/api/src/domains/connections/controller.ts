import type { Request, Response, NextFunction } from 'express';

import { ValidationError, NotFoundError } from '@servx/errors';
import { HOSTING_PROVIDERS } from '@servx/config';
import type { UserConnectionProvider } from '@servx/types';

import * as svc from './service';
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

    // Firebase-specific input validation
    if (provider === 'Firebase') {
      const raw = config.serviceAccountJson as string | undefined;
      if (!raw) {
        throw new ValidationError('Service Account JSON is required for Firebase.');
      }
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        throw new ValidationError('Invalid Service Account JSON format.');
      }
      if (!parsed.project_id || !parsed.private_key || !parsed.client_email) {
        throw new ValidationError(
          'Service Account JSON missing required fields: project_id, private_key, client_email.'
        );
      }
    }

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
    // svc.getHostingProviderStatus handles cache internal to service, 
    // but we can infer MISS if the service logs a fetch. 
    // For now, we mark as HIT if it returns promptly and contains data, 
    // but better would be the service returning the status.
    // However, since service already logs hits/misses, we add a generic header.
    res.setHeader('X-Cache-Status', 'BYPASS_OR_HIT'); // Hosting status is multi-layered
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

    if (!token) {
      throw new ValidationError(`${providerLabel} API key is required.`);
    }

    const connectionName = name || providerLabel;
    const connectionAlias = alias ? alias.trim() : 'Default';

    try {
      const result = await svc.saveHostingToken(req.user.uid, req.user.email, providerKey, connectionName, connectionAlias, token, {
        edgeConfigId,
      });
      const statusCode = result.message.includes('updated') ? 200 : 201;
      res.status(statusCode).json(result);
    } catch (dbErr: any) {
      if (dbErr.code === '23505') { // Postgres duplicate key error
        throw new ValidationError(`An account with the name '${connectionAlias}' already exists. Please rename your existing key in the sidebar first.`);
      }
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
