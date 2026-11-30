import {
  canDecide,
  canListRequests,
  canRevoke,
  canSetMain,
  visibleDevices,
  type DeviceRow,
} from '../src/domains/devices/policy';

const device = (name: string, status: string, main = false): DeviceRow => ({
  id: name,
  device_fingerprint: name,
  status,
  is_main_device: main,
});

const main = device('main', 'APPROVED', true);
const laptop = device('laptop', 'APPROVED');
const intruder = device('intruder', 'PENDING');
const blocked = device('blocked', 'DENIED');
const devices = [main, laptop, intruder, blocked];

describe('device management policy', () => {
  it('stops a pending device from approving itself', () => {
    expect(canDecide(devices, 'intruder', intruder, 'APPROVED').allowed).toBe(false);
  });

  it('stops a pending device from making itself the main device', () => {
    expect(canSetMain(devices, 'intruder', intruder).allowed).toBe(false);
  });

  it('lets only the main device approve, even over other approved devices', () => {
    expect(canDecide(devices, 'laptop', intruder, 'APPROVED').allowed).toBe(false);
    expect(canDecide(devices, 'main', intruder, 'APPROVED').allowed).toBe(true);
  });

  it('rejects callers with no or unknown fingerprint', () => {
    expect(canDecide(devices, undefined, intruder, 'APPROVED').allowed).toBe(false);
    expect(canDecide(devices, 'nobody', intruder, 'APPROVED').allowed).toBe(false);
  });

  it('protects the main device from being denied or revoked', () => {
    expect(canDecide(devices, 'main', main, 'DENIED').allowed).toBe(false);
    expect(canRevoke(devices, 'main', main).allowed).toBe(false);
    expect(canRevoke(devices, 'main', laptop).allowed).toBe(true);
    expect(canRevoke(devices, 'intruder', laptop).allowed).toBe(false);
  });

  it('moves the main role only from the main device to an approved device', () => {
    expect(canSetMain(devices, 'main', laptop).allowed).toBe(true);
    expect(canSetMain(devices, 'main', intruder).allowed).toBe(false);
    expect(canSetMain(devices, 'laptop', laptop).allowed).toBe(false);
  });

  it('allows first-time setup for the calling device only', () => {
    const first = device('first', 'PENDING_SETUP');
    const second = device('second', 'PENDING_SETUP');
    expect(canSetMain([first, second], 'first', first).allowed).toBe(true);
    expect(canSetMain([first, second], 'first', second).allowed).toBe(false);
    expect(canSetMain([first, blocked], 'blocked', blocked).allowed).toBe(false);
  });

  it('requires an approved device to claim the main role when approved devices exist', () => {
    expect(canSetMain([laptop, intruder], 'intruder', intruder).allowed).toBe(false);
    expect(canSetMain([laptop, intruder], 'laptop', laptop).allowed).toBe(true);
  });

  it('sends approval requests to the main device only', () => {
    expect(canListRequests(devices, 'main').allowed).toBe(true);
    expect(canListRequests(devices, 'laptop').allowed).toBe(false);
  });

  it('hides other fingerprints from untrusted devices', () => {
    expect(visibleDevices(devices, 'intruder')).toEqual([intruder]);
    expect(visibleDevices(devices, undefined)).toEqual([]);
    expect(visibleDevices(devices, 'laptop')).toHaveLength(4);
  });
});
