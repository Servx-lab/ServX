import http from 'http';
import https from 'https';
import { isIP } from 'net';
import type { TLSSocket } from 'tls';

import { AppError } from '@servx/errors';

import { isPublicAddress, publicLookup } from '../../utils/publicNetwork';

export { isPublicAddress };

const TIMEOUT_MS = 8000;
const MAX_BODY_BYTES = 512 * 1024;
const MAX_REDIRECTS = 5;
export const USER_AGENT = 'ServX-Exposure-Scanner/1.0 (+https://servx.vercel.app)';
/** Sent with every page request: a site that answers "allowed" to it allows everyone. */
export const PROBE_ORIGIN = 'https://servx-scan.example';

// ─── HTTP ────────────────────────────────────────────────────────────────────

export interface WebResponse {
  url: URL;
  status: number;
  headers: http.IncomingHttpHeaders;
  body: string;
  /** Only for https. `error` is why browsers would refuse the certificate. */
  certificate?: { error: string | null; expires: Date | null };
}

/** One GET without following redirects. The certificate is judged afterwards, so a broken one can be reported. */
export function get(target: URL, allowInternal = false): Promise<WebResponse> {
  return new Promise((resolve, reject) => {
    const host = target.hostname.replace(/^\[|\]$/g, '');
    if (!allowInternal && isIP(host) && !isPublicAddress(host)) {
      reject(Object.assign(new Error(`${host} is not a public address`), { code: 'ENOTPUBLIC' }));
      return;
    }
    const secure = target.protocol === 'https:';
    let certificate: WebResponse['certificate'];
    const req = (secure ? https : http).get(
      target,
      {
        agent: false,
        headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,*/*;q=0.8', Origin: PROBE_ORIGIN },
        ...(allowInternal ? {} : { lookup: publicLookup }),
        ...(secure ? { rejectUnauthorized: false } : {}),
      },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        const finish = () => {
          clearTimeout(timer);
          resolve({ url: target, status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks).toString('utf8'), certificate });
        };
        res.on('data', (chunk: Buffer) => {
          chunks.push(chunk);
          size += chunk.length;
          if (size > MAX_BODY_BYTES) {
            finish();
            req.destroy();
          }
        });
        res.on('end', finish);
        res.on('error', reject);
      }
    );
    // Covers the whole exchange; the socket's own timeout restarts with every byte
    const timer = setTimeout(() => req.destroy(Object.assign(new Error('timed out'), { code: 'ETIMEDOUT' })), TIMEOUT_MS);
    req.on('socket', (socket) => {
      if (!secure) return;
      socket.once('secureConnect', () => {
        const tls = socket as TLSSocket;
        const expires = Date.parse(tls.getPeerCertificate()?.valid_to ?? '');
        const problem = tls.authorizationError as unknown;
        certificate = {
          error: tls.authorized ? null : String((problem as any)?.code ?? problem ?? 'invalid'),
          expires: Number.isNaN(expires) ? null : new Date(expires),
        };
      });
    });
    req.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

/** Follows redirects and returns every step, last one the page itself. */
export async function follow(start: string, allowInternal = false): Promise<WebResponse[]> {
  const steps: WebResponse[] = [];
  let next: URL | null = new URL(start);
  while (next && steps.length <= MAX_REDIRECTS) {
    let step: WebResponse;
    try {
      step = await get(next, allowInternal);
    } catch (err) {
      // A redirect that leads nowhere still says something about the first host
      if (steps.length) return steps;
      throw err;
    }
    steps.push(step);
    const location = step.status >= 300 && step.status < 400 ? step.headers.location : undefined;
    next = null;
    if (location) {
      try {
        const url = new URL(location, step.url);
        if (url.protocol === 'http:' || url.protocol === 'https:') next = url;
      } catch {
        // Not an address; treat this step as the page
      }
    }
  }
  return steps;
}

// ─── DNS ─────────────────────────────────────────────────────────────────────

const RECORD_TYPES = { A: 1, NS: 2, CNAME: 5, MX: 15, TXT: 16, AAAA: 28, DS: 43, CAA: 257 } as const;
export type RecordType = keyof typeof RECORD_TYPES;
const RESOLVERS = ['https://cloudflare-dns.com/dns-query', 'https://dns.google/resolve'];

export interface DnsAnswer {
  /** The name does not exist at all, as opposed to having no record of this type. */
  missing: boolean;
  records: string[];
  /** Aliases followed on the way, in order. */
  aliases: string[];
}

const trimDot = (name: string) => name.replace(/\.$/, '').toLowerCase();

/** TXT data arrives as one or more quoted strings that belong together. */
export const joinTxt = (data: string) =>
  /^"/.test(data) ? [...data.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1].replace(/\\(.)/g, '$1')).join('') : data;

/**
 * Asks a public resolver over HTTPS. The system resolver cannot tell "no such name" from "no answer"
 * and has no DS records, and both matter here.
 */
export async function queryDns(name: string, type: RecordType): Promise<DnsAnswer> {
  let lastError: unknown;
  for (const resolver of RESOLVERS) {
    try {
      const res = await fetch(`${resolver}?name=${encodeURIComponent(name)}&type=${type}`, {
        headers: { accept: 'application/dns-json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`resolver answered ${res.status}`);
      const body = (await res.json()) as { Status: number; Answer?: { type: number; data: string }[] };
      // 0 = answered, 3 = no such name; anything else is a failed lookup
      if (body.Status !== 0 && body.Status !== 3) throw new Error(`DNS status ${body.Status}`);
      const answers = body.Answer ?? [];
      return {
        missing: body.Status === 3,
        records: answers
          .filter((a) => a.type === RECORD_TYPES[type])
          .map((a) => (type === 'TXT' ? joinTxt(a.data) : trimDot(a.data))),
        aliases: answers.filter((a) => a.type === RECORD_TYPES.CNAME).map((a) => trimDot(a.data)),
      };
    } catch (err) {
      lastError = err;
    }
  }
  throw new AppError(`DNS lookup of ${name} failed: ${(lastError as Error)?.message}`, 502, 'DNS_UNAVAILABLE');
}
