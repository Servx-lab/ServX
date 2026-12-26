import http from 'http';
import https from 'https';
import { isIP } from 'net';
import type { TLSSocket } from 'tls';

import { isPublicAddress, publicLookup } from '../../utils/publicNetwork';

export interface Expected {
  url: string;
  expect_status: number | null;
  expect_text: string | null;
}

export interface Result {
  ok: boolean;
  /** Until the answer began, redirects included. */
  ms: number;
  status: number | null;
  /** Why it does not count as working, for the user. */
  reason: string | null;
  /** The connection failed, which can also be the fault of ServX's own network. */
  network: boolean;
  /** When the certificate of the address ends. */
  certExpires: Date | null;
  /** How many days it is made for. */
  certDays: number;
}

const TIMEOUT_MS = 10_000;
const MAX_REDIRECTS = 5;
const MAX_BODY_BYTES = 1024 * 1024;
const USER_AGENT = 'ServX-Uptime/1.0 (+https://servx.vercel.app)';

interface Answer {
  status: number;
  location?: string;
  body: string;
  certificate?: { problem: string | null; expires: Date | null; days: number };
}

/** One GET. The body is only read when a text is looked for. */
function request(url: URL, withBody: boolean, signal: AbortSignal): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const host = url.hostname.replace(/^\[|\]$/g, '');
    // Addresses written as numbers are never looked up, so `lookup` does not see them
    if (isIP(host) && !isPublicAddress(host)) return reject(Object.assign(new Error('not public'), { code: 'ENOTPUBLIC' }));
    const secure = url.protocol === 'https:';
    const options: https.RequestOptions & { autoSelectFamilyAttemptTimeout: number } = {
      agent: false,
      signal,
      lookup: publicLookup,
      // Judged below, so that a bad certificate can be named
      rejectUnauthorized: false,
      // Node gives each address of a name 250 ms; one on the other side of the world needs longer
      autoSelectFamilyAttemptTimeout: 2500,
      headers: { 'User-Agent': USER_AGENT, Accept: '*/*', 'Cache-Control': 'no-cache' },
    };
    const req = (secure ? https : http).get(url, options, (res) => {
      const answer: Answer = { status: res.statusCode ?? 0, location: res.headers.location, body: '' };
      if (secure) {
        const tls = res.socket as TLSSocket;
        const { valid_from, valid_to } = tls.getPeerCertificate() ?? {};
        const expires = Date.parse(valid_to);
        const problem = tls.authorizationError as unknown;
        answer.certificate = {
          problem: tls.authorized ? null : String((problem as any)?.code ?? problem),
          expires: Number.isNaN(expires) ? null : new Date(expires),
          days: (expires - Date.parse(valid_from)) / 86_400_000,
        };
      }
      if (!withBody) {
        resolve(answer);
        res.destroy();
        return;
      }
      const parts: Buffer[] = [];
      let size = 0;
      const done = () => resolve({ ...answer, body: Buffer.concat(parts).toString('utf8') });
      res.on('data', (part: Buffer) => {
        parts.push(part);
        size += part.length;
        if (size > MAX_BODY_BYTES) {
          done();
          res.destroy();
        }
      });
      res.on('end', done);
      res.on('error', reject);
    });
    req.on('error', reject);
  });
}

export const day = (date: Date) => date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Why a browser would refuse the certificate. A missing link in the chain is not here: most browsers find it themselves. */
function certificateProblem(certificate: Answer['certificate'], host: string): string | null {
  switch (certificate?.problem) {
    case 'CERT_HAS_EXPIRED':
      return certificate.expires && certificate.expires.getTime() < Date.now() ? `The certificate ended on ${day(certificate.expires)}.` : 'The certificate has ended.';
    case 'CERT_NOT_YET_VALID':
      return 'The certificate is not valid yet.';
    case 'ERR_TLS_CERT_ALTNAME_INVALID':
      return `The certificate is not made for ${host}.`;
    case 'DEPTH_ZERO_SELF_SIGNED_CERT':
    case 'SELF_SIGNED_CERT_IN_CHAIN':
      return 'The certificate is signed by nobody browsers trust.';
    default:
      return null;
  }
}

function statusProblem(status: number, expected: number | null): string | null {
  if (expected) return status === expected ? null : `The site answers with ${status} instead of ${expected}.`;
  if (status >= 200 && status < 400) return null;
  if (status === 404) return 'The page was not found (404).';
  if (status === 401 || status === 403 || status === 429) return `The site answers, but refuses ServX (${status}). If that is right, expect status ${status}.`;
  return `The site answers with error ${status}.`;
}

/** What a failed connection means, or null for a fault of ServX itself. */
function connectionProblem(code: string, host: string): string | null {
  switch (code) {
    case 'ENOTFOUND': return `The name ${host} was not found.`;
    case 'EAI_AGAIN': return `The name ${host} could not be looked up.`;
    case 'ENOTPUBLIC': return `${host} does not lead to an address on the public internet.`;
    case 'ECONNREFUSED': return 'The server refuses the connection.';
    case 'ECONNRESET':
    case 'EPIPE': return 'The server ended the connection without an answer.';
    case 'ETIMEDOUT':
    case 'EHOSTUNREACH':
    case 'ENETUNREACH': return 'The server cannot be reached.';
    default: return /^(ERR_SSL|EPROTO|ERR_TLS)/.test(code) ? 'No secure connection could be made.' : null;
  }
}

/** Looks at an address once, the way a visitor would. Never throws. */
export async function checkAddress({ url, expect_status, expect_text }: Expected): Promise<Result> {
  const started = performance.now();
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const result: Result = { ok: false, ms: 0, status: null, reason: null, network: false, certExpires: null, certDays: 0 };
  let target = new URL(url);
  try {
    for (let step = 0; ; step++) {
      const answer = await request(target, Boolean(expect_text), signal);
      result.ms = Math.round(performance.now() - started);
      result.status = answer.status;
      if (!result.certExpires && answer.certificate?.expires) {
        result.certExpires = answer.certificate.expires;
        result.certDays = answer.certificate.days;
      }
      result.reason = certificateProblem(answer.certificate, target.hostname);
      if (result.reason) return result;

      const next = answer.status >= 300 && answer.status < 400 && answer.status !== expect_status && answer.location ? new URL(answer.location, target) : null;
      if (next && /^https?:$/.test(next.protocol)) {
        if (step === MAX_REDIRECTS) return { ...result, reason: `The site forwards more than ${MAX_REDIRECTS} times.` };
        target = next;
        continue;
      }
      result.reason = statusProblem(answer.status, expect_status);
      if (!result.reason && expect_text && !answer.body.includes(expect_text)) result.reason = `The page does not contain "${expect_text}".`;
      return { ...result, ok: !result.reason };
    }
  } catch (err: any) {
    const code = String(err.code ?? '');
    const known = connectionProblem(code, target.hostname);
    if (!signal.aborted && !known) console.warn(`[Uptime] ${target.hostname}:`, code, err.message);
    return {
      ...result,
      ms: Math.round(performance.now() - started),
      status: null,
      reason: signal.aborted ? `No answer within ${TIMEOUT_MS / 1000} seconds.` : known ?? 'The answer of the site could not be read.',
      network: code !== 'ENOTPUBLIC',
    };
  }
}

const WELL_KNOWN = ['https://1.1.1.1/', 'https://www.google.com/generate_204'];

/** Whether ServX itself reaches the internet. Without this, a cut cable here would look like everyone being down. */
export async function online(): Promise<boolean> {
  const seen = await Promise.all(WELL_KNOWN.map((url) => checkAddress({ url, expect_status: null, expect_text: null })));
  return seen.some((result) => !result.network);
}
