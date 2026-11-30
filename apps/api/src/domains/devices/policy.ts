/**
 * Who may manage a user's devices.
 *
 * A valid session token is not enough: the calling device must also be trusted.
 * These rules are pure so they can be tested without Express, Supabase or Redis.
 */

export interface DeviceRow {
  id: string;
  device_fingerprint: string;
  is_main_device: boolean;
  status: string;
}

export type Decision = { allowed: true } | { allowed: false; reason: string };

const allow: Decision = { allowed: true };
const deny = (reason: string): Decision => ({ allowed: false, reason });

export function findDevice<T extends DeviceRow>(devices: T[], fingerprint?: string): T | undefined {
  if (!fingerprint) return undefined;
  return devices.find((d) => d.device_fingerprint === fingerprint);
}

export function isMainDevice(device?: DeviceRow): boolean {
  return Boolean(device && device.is_main_device && device.status !== 'DENIED');
}

export function isTrustedDevice(device?: DeviceRow): boolean {
  return isMainDevice(device) || device?.status === 'APPROVED';
}

/** Trusted devices see every record. Anyone else sees only their own, so fingerprints do not leak. */
export function visibleDevices<T extends DeviceRow>(devices: T[], caller?: string): T[] {
  const own = findDevice(devices, caller);
  if (isTrustedDevice(own)) return devices;
  return own ? [own] : [];
}

export function canListRequests(devices: DeviceRow[], caller?: string): Decision {
  return isMainDevice(findDevice(devices, caller))
    ? allow
    : deny('Only the main device can receive approval requests.');
}

export function canDecide(
  devices: DeviceRow[],
  caller: string | undefined,
  target: DeviceRow,
  status: 'APPROVED' | 'DENIED'
): Decision {
  if (!isMainDevice(findDevice(devices, caller))) {
    return deny('Only the main device can approve or deny devices.');
  }
  if (target.is_main_device && status === 'DENIED') {
    return deny('The main device cannot be denied. Move the main role to another device first.');
  }
  return allow;
}

export function canRevoke(devices: DeviceRow[], caller: string | undefined, target: DeviceRow): Decision {
  if (!isMainDevice(findDevice(devices, caller))) {
    return deny('Only the main device can revoke devices.');
  }
  if (target.is_main_device) {
    return deny('The main device cannot be revoked. Move the main role to another device first.');
  }
  return allow;
}

/**
 * Two cases:
 * - First-time setup (no main device yet): a device may claim the role for itself only.
 *   If the account already has approved devices, the claimant must be one of them.
 * - Transfer: only the current main device, and only to an approved device.
 */
export function canSetMain(devices: DeviceRow[], caller: string | undefined, target: DeviceRow): Decision {
  const own = findDevice(devices, caller);
  if (!own || own.status === 'DENIED') {
    return deny('This device is not allowed to change the main device.');
  }
  if (target.status === 'DENIED') {
    return deny('A denied device cannot become the main device.');
  }

  if (!devices.some((d) => d.is_main_device)) {
    if (target.device_fingerprint !== own.device_fingerprint) {
      return deny('During first-time setup a device can only choose itself.');
    }
    if (devices.some((d) => d.status === 'APPROVED') && own.status !== 'APPROVED') {
      return deny('Choose the main device from an approved device.');
    }
    return allow;
  }

  if (!isMainDevice(own)) {
    return deny('Only the current main device can move the main role.');
  }
  if (target.status !== 'APPROVED' && !target.is_main_device) {
    return deny('Approve the device before making it the main device.');
  }
  return allow;
}
