import { lookup as systemLookup } from 'dns';
import { BlockList, isIP, Socket, type LookupFunction } from 'net';

/**
 * Users tell ServX which hosts to connect to. These guards keep those connections on the public internet:
 * without them a name that points at 127.0.0.1 or a cloud metadata address would reach ServX's own network.
 */

const internal = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) internal.addSubnet(net, bits, 'ipv4');
for (const [net, bits] of [
  ['::', 96], ['64:ff9b::', 96], ['100::', 64], ['2001:db8::', 32], ['2002::', 16], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8],
] as const) internal.addSubnet(net, bits, 'ipv6');

/** False for private, local and reserved addresses, and for anything that is not an address. */
export function isPublicAddress(address: string): boolean {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  const ip = mapped ? mapped[1] : address;
  const family = isIP(ip);
  if (family === 6 && /^::ffff:/i.test(ip)) return false;
  return family !== 0 && !internal.check(ip, family === 6 ? 'ipv6' : 'ipv4');
}

const notPublic = (host: string) => Object.assign(new Error(`${host} is not a public address`), { code: 'ENOTPUBLIC' });

/** Checked at connection time, so a name that changes its address between check and use gains nothing. */
export const publicLookup: LookupFunction = (hostname, options, callback) => {
  systemLookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, '', 0);
    const allowed = addresses.filter((a) => isPublicAddress(a.address));
    if (!allowed.length) return callback(notPublic(hostname), '', 0);
    if (options.all) return callback(null, allowed as any);
    return callback(null, allowed[0].address, allowed[0].family);
  });
};

// ─── Databases ───────────────────────────────────────────────────────────────

/** Databases on the own machine or network are normal in development, and for a self-hosted ServX that asks for it. */
export const privateDatabasesAllowed = () =>
  process.env.NODE_ENV !== 'production' || process.env.ALLOW_PRIVATE_DATABASES === 'true';

/** Socket options for drivers that open the connection themselves. */
export const databaseSocketOptions = (): { lookup?: LookupFunction } =>
  privateDatabasesAllowed() ? {} : { lookup: publicLookup };

/** Refuses a host written as a private address. Sockets never look those up, so `lookup` does not see them. */
export function assertDatabaseAddress(host: string): void {
  const address = host.replace(/^\[|\]$/g, '');
  if (!privateDatabasesAllowed() && isIP(address) && !isPublicAddress(address)) throw notPublic(address);
}

/** For drivers and tools without a `lookup` option: the address to connect to, so they do not look the name up again. */
export async function databaseAddress(host: string): Promise<string> {
  assertDatabaseAddress(host);
  if (privateDatabasesAllowed() || isIP(host)) return host;
  return new Promise((resolve, reject) => publicLookup(host, {}, (err, address) => (err ? reject(err) : resolve(String(address)))));
}

/** A socket for drivers that call `connect(port, host)` on one they are given. */
export function databaseSocket(): Socket {
  const socket = new Socket();
  const connect = socket.connect.bind(socket) as (options: object) => Socket;
  socket.connect = ((port: unknown, host: unknown) => {
    try {
      // A string is the path of a local socket file
      if (typeof port !== 'number') throw notPublic(String(port));
      const name = String(host || 'localhost');
      assertDatabaseAddress(name);
      return connect({ port, host: name, ...databaseSocketOptions() });
    } catch (err) {
      return socket.destroy(err as Error);
    }
  }) as typeof socket.connect;
  return socket;
}
