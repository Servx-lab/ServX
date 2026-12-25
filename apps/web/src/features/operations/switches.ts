import type { AccessPermissions } from '../admin/types';
import type { MaintenanceSwitch } from './types';

/** The sites that asked for a switch, the latest first. */
export const sitesOf = (repo: Pick<MaintenanceSwitch, 'seen_origins'>): [origin: string, time: string][] =>
  Object.entries(repo.seen_origins ?? {}).sort(([, a], [, b]) => b.localeCompare(a));

const isLocal = (origin: string) => {
  try {
    const { hostname } = new URL(origin);
    if (/^[\d.]+$/.test(hostname)) return /^(127|10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(hostname);
    return hostname === '[::1]' || /(^|\.)(localhost|local)$/.test(hostname);
  } catch {
    return false;
  }
};

/** Nobody but a developer would notice this switch. */
export const onlyLocal = (sites: [string, string][]): boolean => sites.every(([origin]) => isLocal(origin));

/** Same rule as `canSwitch` on the server: a missing list means no. */
export const mayFlip = ({ global, granularAllow }: AccessPermissions, pin: string): boolean =>
  global.isFullControl || !!granularAllow?.maintenancePins?.includes(pin);
