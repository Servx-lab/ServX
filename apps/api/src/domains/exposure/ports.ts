import { connect } from 'net';

import axios from 'axios';

import { mapWithConcurrency } from './discovery';
import { isPublicAddress } from './net';
import type { ExposureSeverity, Finding } from './types';

const CONNECT_TIMEOUT_MS = 3000;

// Services that should not answer the whole internet
const PORTS: Record<number, { name: string; severity: ExposureSeverity }> = {
  21: { name: 'FTP', severity: 'HIGH' },
  22: { name: 'SSH', severity: 'MEDIUM' },
  23: { name: 'Telnet', severity: 'HIGH' },
  445: { name: 'Windows file sharing', severity: 'CRITICAL' },
  1433: { name: 'SQL Server', severity: 'CRITICAL' },
  1521: { name: 'Oracle', severity: 'CRITICAL' },
  2375: { name: 'Docker', severity: 'CRITICAL' },
  3306: { name: 'MySQL', severity: 'CRITICAL' },
  3389: { name: 'Remote Desktop', severity: 'HIGH' },
  5432: { name: 'PostgreSQL', severity: 'CRITICAL' },
  5900: { name: 'VNC', severity: 'HIGH' },
  5984: { name: 'CouchDB', severity: 'CRITICAL' },
  6379: { name: 'Redis', severity: 'CRITICAL' },
  9200: { name: 'Elasticsearch', severity: 'CRITICAL' },
  11211: { name: 'Memcached', severity: 'CRITICAL' },
  27017: { name: 'MongoDB', severity: 'CRITICAL' },
};
// What a web server is for
const WEB_PORTS = new Set([80, 443]);

export function judgePorts(ip: string, open: number[]): Finding[] {
  return open.filter((port) => !WEB_PORTS.has(port)).map((port) => {
    const known = PORTS[port];
    return {
      asset_value: ip,
      category: 'network',
      severity: known?.severity ?? 'LOW',
      title: known ? `${known.name} (port ${port}) is open to the internet` : `Port ${port} is open to the internet`,
      description: `Anyone can connect to port ${port} on ${ip}.`,
      remediation: known
        ? `Allow port ${port} only from your own addresses or a private network, in the firewall of the server or its provider.`
        : `Check that port ${port} has to be public; otherwise close it in the firewall.`,
      dedupe_key: `port:${ip}:${port}`,
    };
  });
}

function isOpen(ip: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host: ip, port });
    const done = (open: boolean) => {
      clearTimeout(timer);
      socket.destroy();
      resolve(open);
    };
    const timer = setTimeout(() => done(false), CONNECT_TIMEOUT_MS);
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

/** Tries the ports above. Only for servers in the user's own hosting account: nobody else agreed to it. */
export async function checkOwnServer(ip: string): Promise<Finding[] | null> {
  if (!isPublicAddress(ip)) return null;
  const ports = Object.keys(PORTS).map(Number);
  const answers = await mapWithConcurrency(ports, 8, (port) => isOpen(ip, port));
  return judgePorts(ip, ports.filter((_, i) => answers[i]));
}

/** What Shodan already knows about an address, so nothing is sent to the server itself. Null when it could not be asked. */
export async function lookUpPorts(ip: string, key: string): Promise<Finding[] | null> {
  try {
    const res = await axios.get(`https://api.shodan.io/shodan/host/${ip}`, { params: { key }, timeout: 8000 });
    return judgePorts(ip, res.data?.ports ?? []);
  } catch (err: any) {
    // Shodan has never seen it
    if (err.response?.status === 404) return [];
    // Not the message: it can hold the address with the key in it
    console.warn(`[Exposure] Shodan lookup failed for ${ip}: ${err.response?.status ?? err.code}`);
    return null;
  }
}
