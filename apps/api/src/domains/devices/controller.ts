import type { Request, Response, NextFunction } from 'express';
import { supabaseAdmin } from '../../utils/supabaseAdmin';
import { getRedisClient } from '../../core/services/redisCache';
import { ValidationError, NotFoundError, AuthError, ForbiddenError } from '@servx/errors';
import {
  canDecide,
  canListRequests,
  canRevoke,
  canSetMain,
  findDevice,
  visibleDevices,
  type DeviceRow,
} from './policy';

type StoredDevice = DeviceRow & { device_name: string };

/**
 * The calling device's fingerprint. EventSource cannot set headers, so GET streams
 * may pass it as the `device` query parameter instead.
 */
function callerFingerprint(req: Request): string | undefined {
  const header = req.headers['x-device-uuid'];
  if (typeof header === 'string' && header) return header;
  if (req.method === 'GET' && typeof req.query.device === 'string') return req.query.device;
  return undefined;
}

async function loadDevices(userId: string): Promise<StoredDevice[]> {
  const { data, error } = await supabaseAdmin
    .from('user_devices')
    .select('*')
    .eq('user_uuid', userId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

/**
 * SSE Endpoint: GET /api/devices/listen-requests
 * Used by the Main Device to listen for incoming login requests from new devices.
 */
export async function listenRequests(req: Request, res: Response, next: NextFunction): Promise<void> {
  const userId = req.user?.id;
  if (!userId) {
    next(new AuthError('Authenticated user context is required.'));
    return;
  }

  try {
    const decision = canListRequests(await loadDevices(userId), callerFingerprint(req));
    if (!decision.allowed) {
      next(new ForbiddenError(decision.reason));
      return;
    }
  } catch (err) {
    next(err);
    return;
  }

  const redis = await getRedisClient();
  if (!redis) {
    res.status(500).json({ error: 'redis_error', message: 'Redis service is unavailable.' });
    return;
  }

  // Duplicate Redis client since standard client cannot issue publish/sets in subscribe mode
  const subClient = redis.duplicate();

  try {
    await subClient.connect();

    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-store',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no', // Disable buffering for Nginx
    });

    res.write('data: {"status":"connected", "stream":"requests"}\n\n');

    // Subscription block
    await subClient.subscribe(`device_approvals:${userId}`, (message) => {
      res.write(`data: ${message}\n\n`);
    });

    // Keep-alive heartbeat interval to prevent gateway timeouts
    const heartbeatInterval = setInterval(() => {
      res.write(': heartbeat\n\n');
    }, 15000);

    req.on('close', async () => {
      clearInterval(heartbeatInterval);
      try {
        await subClient.unsubscribe(`device_approvals:${userId}`);
        await subClient.disconnect();
      } catch (err: any) {
        console.error('[SSE] Error closing request listener Redis client:', err.message);
      }
      res.end();
    });

  } catch (err) {
    next(err);
  }
}

/**
 * SSE Endpoint: GET /api/devices/listen-approval/:fingerprint
 * Used by unapproved New Devices to listen for their specific approval resolution.
 */
export async function listenApproval(req: Request, res: Response, next: NextFunction): Promise<void> {
  const userId = req.user?.id;
  const { fingerprint } = req.params;

  if (!userId) {
    next(new AuthError('Authenticated user context is required.'));
    return;
  }
  if (!fingerprint) {
    next(new ValidationError('Device fingerprint parameter is required.'));
    return;
  }

  const redis = await getRedisClient();
  if (!redis) {
    res.status(500).json({ error: 'redis_error', message: 'Redis service is unavailable.' });
    return;
  }

  const subClient = redis.duplicate();

  try {
    await subClient.connect();

    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-store',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    res.write('data: {"status":"connected", "stream":"approval"}\n\n');

    // Subscribe to user channel and filter messages inside the stream callback
    await subClient.subscribe(`device_approvals:${userId}`, (message) => {
      try {
        const data = JSON.parse(message);
        if (data.event === 'device_resolved' && data.device_fingerprint === fingerprint) {
          res.write(`data: ${message}\n\n`);
        }
      } catch (err: any) {
        console.error('[SSE] Error parsing pubsub message in approval listener:', err.message);
      }
    });

    const heartbeatInterval = setInterval(() => {
      res.write(': heartbeat\n\n');
    }, 15000);

    req.on('close', async () => {
      clearInterval(heartbeatInterval);
      try {
        await subClient.unsubscribe(`device_approvals:${userId}`);
        await subClient.disconnect();
      } catch (err: any) {
        console.error('[SSE] Error closing approval listener Redis client:', err.message);
      }
      res.end();
    });

  } catch (err) {
    next(err);
  }
}

/**
 * Action Endpoint: POST /api/devices/approve
 * Invoked by the approved Main Device to approve or deny a pending device registration request.
 */
export async function approveDevice(req: Request, res: Response, next: NextFunction): Promise<void> {
  const userId = req.user?.id;
  const { device_fingerprint, status, device_name } = req.body;

  if (!userId) {
    next(new AuthError('Authenticated user context is required.'));
    return;
  }
  if (!device_fingerprint || !status) {
    next(new ValidationError('Both device_fingerprint and status parameters are required.'));
    return;
  }
  if (status !== 'APPROVED' && status !== 'DENIED') {
    next(new ValidationError('Status must be either APPROVED or DENIED.'));
    return;
  }

  try {
    // 1. Verify the target belongs to this user and the calling device may decide
    const devices = await loadDevices(userId);
    const targetDevice = findDevice(devices, device_fingerprint);
    if (!targetDevice) {
      next(new NotFoundError('The target device registration was not found.'));
      return;
    }

    const decision = canDecide(devices, callerFingerprint(req), targetDevice, status);
    if (!decision.allowed) {
      next(new ForbiddenError(decision.reason));
      return;
    }

    // 2. Perform database update in Supabase
    const { data: updatedDevice, error: updateError } = await supabaseAdmin
      .from('user_devices')
      .update({
        status,
        ...(status === 'APPROVED' && device_name ? { device_name } : {})
      })
      .eq('user_uuid', userId)
      .eq('device_fingerprint', device_fingerprint)
      .select()
      .single();

    if (updateError) throw updateError;

    // 3. Publish real-time event to Redis PubSub to alert the waiting device
    const redis = await getRedisClient();
    if (redis) {
      await redis.publish(
        `device_approvals:${userId}`,
        JSON.stringify({
          event: 'device_resolved',
          device_fingerprint,
          status,
          device_name: updatedDevice?.device_name || device_name || targetDevice.device_name
        })
      );
    }

    res.json({
      success: true,
      message: `Device successfully ${status.toLowerCase()}`,
      device: updatedDevice
    });

  } catch (err) {
    next(err);
  }
}

/**
 * Fetch the user's devices. Untrusted devices receive only their own record.
 */
export async function listDevices(req: Request, res: Response, next: NextFunction): Promise<void> {
  const userId = req.user?.id;
  if (!userId) {
    next(new AuthError('Authenticated user context is required.'));
    return;
  }
  try {
    res.json(visibleDevices(await loadDevices(userId), callerFingerprint(req)));
  } catch (err) {
    next(err);
  }
}

/**
 * Revoke (delete) a device registration.
 */
export async function revokeDevice(req: Request, res: Response, next: NextFunction): Promise<void> {
  const userId = req.user?.id;
  const { id } = req.params;
  if (!userId) {
    next(new AuthError('Authenticated user context is required.'));
    return;
  }
  try {
    const devices = await loadDevices(userId);
    const target = devices.find((d) => d.id === id);
    if (!target) {
      next(new NotFoundError('The target device registration was not found.'));
      return;
    }

    const decision = canRevoke(devices, callerFingerprint(req), target);
    if (!decision.allowed) {
      next(new ForbiddenError(decision.reason));
      return;
    }

    const { data, error } = await supabaseAdmin
      .from('user_devices')
      .delete()
      .eq('id', id)
      .eq('user_uuid', userId)
      .select()
      .single();

    if (error) throw error;

    if (data) {
      // Trigger Redis PubSub event to notify the device to log out
      const redis = await getRedisClient();
      if (redis) {
        await redis.publish(
          `device_approvals:${userId}`,
          JSON.stringify({
            event: 'device_resolved',
            device_fingerprint: data.device_fingerprint,
            status: 'DENIED',
            device_name: data.device_name
          })
        );
      }
    }

    res.json({ success: true, message: 'Device revoked successfully' });
  } catch (err) {
    next(err);
  }
}

/**
 * Action Endpoint: POST /api/devices/set-main
 * Marks a specific device as the Main Device (is_main_device: true) and all others as false.
 */
export async function setMainDevice(req: Request, res: Response, next: NextFunction): Promise<void> {
  const userId = req.user?.id;
  const { device_fingerprint } = req.body;

  if (!userId) {
    next(new AuthError('Authenticated user context is required.'));
    return;
  }
  if (!device_fingerprint) {
    next(new ValidationError('device_fingerprint parameter is required.'));
    return;
  }

  try {
    const devices = await loadDevices(userId);
    const target = findDevice(devices, device_fingerprint);
    if (!target) {
      next(new NotFoundError('Device not found.'));
      return;
    }

    const decision = canSetMain(devices, callerFingerprint(req), target);
    if (!decision.allowed) {
      next(new ForbiddenError(decision.reason));
      return;
    }

    // 1. Promote the target first, so a failure never leaves the account without a main device
    const { data: updatedDevice, error: updateError } = await supabaseAdmin
      .from('user_devices')
      .update({ is_main_device: true, status: 'APPROVED' })
      .eq('user_uuid', userId)
      .eq('device_fingerprint', device_fingerprint)
      .select()
      .single();

    if (updateError) throw updateError;

    // 2. Demote every other device
    const { error: resetError } = await supabaseAdmin
      .from('user_devices')
      .update({ is_main_device: false })
      .eq('user_uuid', userId)
      .neq('device_fingerprint', device_fingerprint);

    if (resetError) throw resetError;

    // 3. Unlock the device if it is waiting for approval
    const redis = await getRedisClient();
    if (redis) {
      await redis.publish(
        `device_approvals:${userId}`,
        JSON.stringify({
          event: 'device_resolved',
          device_fingerprint,
          status: 'APPROVED',
          device_name: updatedDevice.device_name
        })
      );
    }

    res.json({ success: true, device: updatedDevice });
  } catch (err) {
    next(err);
  }
}
