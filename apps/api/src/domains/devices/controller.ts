import type { Request, Response, NextFunction } from 'express';
import { supabaseAdmin } from '../../utils/supabaseAdmin';
import { getRedisClient } from '../../core/services/redisCache';
import { ValidationError, NotFoundError, AuthError, ForbiddenError } from '@servx/errors';
import { getRequestToken } from '../../core/middleware/requireAuth';
import { forgetDevice, getDeviceFingerprint, hasRecentEmailProof, isDeviceApprovalPaused } from '../../core/services/deviceTrust';

interface DeviceRow {
  id: string;
  device_fingerprint: string;
  device_name: string;
  is_main_device: boolean;
  status: string;
}

async function getUserDevices(userId: string): Promise<DeviceRow[]> {
  const { data, error } = await supabaseAdmin
    .from('user_devices')
    .select('id, device_fingerprint, device_name, is_main_device, status')
    .eq('user_uuid', userId);
  if (error) throw error;
  return data || [];
}

/** The main device decides. Without one, any approved device can, so the user is never stuck. */
function canManageDevices(devices: DeviceRow[], callerFingerprint: string): boolean {
  const approved = devices.filter((d) => d.status === 'APPROVED');
  const deciders = approved.some((d) => d.is_main_device) ? approved.filter((d) => d.is_main_device) : approved;
  return deciders.some((d) => d.device_fingerprint === callerFingerprint);
}

async function publishDeviceEvent(userId: string, event: Record<string, unknown>): Promise<void> {
  const redis = await getRedisClient();
  if (redis) await redis.publish(`device_approvals:${userId}`, JSON.stringify(event));
}

/**
 * SSE Endpoint: GET /api/devices/listen-requests
 * Used by approved Main Devices to listen for incoming login requests from new devices.
 */
export async function listenRequests(req: Request, res: Response, next: NextFunction): Promise<void> {
  const userId = req.user?.id;
  if (!userId) {
    next(new AuthError('Authenticated user context is required.'));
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
        if (data.event === 'main_device_set' || (data.event === 'device_resolved' && data.device_fingerprint === fingerprint)) {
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
    const devices = await getUserDevices(userId);
    if (!canManageDevices(devices, getDeviceFingerprint(req))) {
      throw new ForbiddenError('Only your main device can approve or deny devices.');
    }
    const target = devices.find((d) => d.device_fingerprint === device_fingerprint);
    if (!target) throw new NotFoundError('The target device registration was not found.');
    if (target.is_main_device) throw new ValidationError('The main device is always approved.');

    const { data: updatedDevice, error: updateError } = await supabaseAdmin
      .from('user_devices')
      .update({
        status,
        ...(status === 'APPROVED' && device_name ? { device_name } : {})
      })
      .eq('id', target.id)
      .select()
      .single();

    if (updateError) throw updateError;

    forgetDevice(userId, device_fingerprint);
    await publishDeviceEvent(userId, {
      event: 'device_resolved',
      device_fingerprint,
      status,
      device_name: updatedDevice.device_name
    });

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
 * Fetch all devices for the authenticated user.
 */
export async function listDevices(req: Request, res: Response, next: NextFunction): Promise<void> {
  const userId = req.user?.id;
  if (!userId) {
    next(new AuthError('Authenticated user context is required.'));
    return;
  }
  try {
    const { data: devices, error } = await supabaseAdmin
      .from('user_devices')
      .select('*')
      .eq('user_uuid', userId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    const approval_paused = isDeviceApprovalPaused();
    res.json(devices.map((device) => ({ ...device, approval_paused })));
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
    const devices = await getUserDevices(userId);
    const target = devices.find((d) => d.id === id);
    if (!target) throw new NotFoundError('Device not found.');
    if (!canManageDevices(devices, getDeviceFingerprint(req))) {
      throw new ForbiddenError('Only your main device can remove devices.');
    }
    if (target.is_main_device) {
      throw new ValidationError('Make another device the main device before removing this one.');
    }

    const { error } = await supabaseAdmin.from('user_devices').delete().eq('id', target.id);
    if (error) throw error;

    forgetDevice(userId, target.device_fingerprint);
    await publishDeviceEvent(userId, {
      event: 'device_resolved',
      device_fingerprint: target.device_fingerprint,
      status: 'DENIED',
      device_name: target.device_name
    });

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
    const devices = await getUserDevices(userId);
    const target = devices.find((d) => d.device_fingerprint === device_fingerprint);
    if (!target) throw new NotFoundError('Device not found.');

    const caller = getDeviceFingerprint(req);
    if (!canManageDevices(devices, caller)) {
      // Any other device may only promote itself: as the first one, or with proof of the account's email
      if (caller !== device_fingerprint) {
        throw new ForbiddenError('Only your main device can choose a new main device.');
      }
      const isFirstDevice = !devices.some((d) => d.status === 'APPROVED');
      if (!isFirstDevice && !hasRecentEmailProof(getRequestToken(req)!)) {
        res.status(403).json({
          error: 'email_confirmation_required',
          message: 'Open the sign-in link sent to your email on this device, then try again.'
        });
        return;
      }
    } else if (target.status !== 'APPROVED') {
      throw new ValidationError('Approve this device before making it the main device.');
    }

    // 1. Set the target first, so a failure cannot leave the user with no main device
    const { data: updatedDevice, error: updateError } = await supabaseAdmin
      .from('user_devices')
      .update({ is_main_device: true, status: 'APPROVED' })
      .eq('id', target.id)
      .select()
      .single();

    if (updateError) throw updateError;

    // 2. Then clear the flag on every other device
    const { error: resetError } = await supabaseAdmin
      .from('user_devices')
      .update({ is_main_device: false })
      .eq('user_uuid', userId)
      .neq('id', target.id);

    if (resetError) throw resetError;

    await publishDeviceEvent(userId, { event: 'main_device_set' });

    res.json({ success: true, device: updatedDevice });
  } catch (err) {
    next(err);
  }
}
