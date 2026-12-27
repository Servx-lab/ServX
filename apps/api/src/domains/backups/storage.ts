import crypto from 'crypto';
import http from 'http';
import https from 'https';
import type { Readable } from 'stream';

import axios, { type AxiosResponse } from 'axios';
import { AppError, ValidationError } from '@servx/errors';

import { assertDatabaseAddress, databaseSocketOptions, privateDatabasesAllowed } from '../../utils/publicNetwork';
import { presignS3Url } from '../../utils/s3Upload';

export const KINDS = { s3: 'Amazon S3', r2: 'Cloudflare R2', b2: 'Backblaze B2', other: 'Another S3 storage' } as const;
export type Kind = keyof typeof KINDS;

/** Where a bucket is. Everything here may be shown. */
export interface Place {
  kind: Kind;
  /** NULL for Amazon, which has an address for each region. */
  endpoint: string | null;
  region: string;
  bucket: string;
}

/** Stored encrypted and never sent back. */
export interface Keys {
  accessKeyId: string;
  secretAccessKey: string;
}

export type Store = Place & Keys;

/** What the key may do besides writing. */
export interface Rights {
  read: boolean;
  remove: boolean;
}

/** Everything ServX writes is in this folder, and nothing outside of it is touched. */
export const FOLDER = 'servx-backups';

/** The storage refused or failed. The text is for the user; it never holds a key or a signed address. */
export class StorageError extends AppError {
  constructor(message: string, public problem: { denied?: boolean; missing?: boolean; retry?: boolean } = {}) {
    super(message, 422, 'BACKUP_STORAGE');
  }
}

// ─── The address ─────────────────────────────────────────────────────────────

function webAddress(input: string): URL {
  try {
    const url = new URL(/^\w+:\/\//.test(input) ? input : `https://${input}`);
    if ((url.protocol === 'https:' || (url.protocol === 'http:' && privateDatabasesAllowed())) && !url.username && !url.search && !url.hash) return url;
  } catch {
    // Same answer below
  }
  throw new ValidationError('Enter the address of the storage, beginning with https://.');
}

/** Reads what the user copied from the page of their storage. */
export function readPlace(body: Record<string, unknown>): Place {
  const text = (name: string) => String(body[name] ?? '').trim();
  const kind = text('kind') as Kind;
  if (!Object.keys(KINDS).includes(kind)) throw new ValidationError('Choose where the backups go.');
  const bucket = text('bucket');
  if (!/^[a-zA-Z0-9][\w.-]{1,62}$/.test(bucket) || bucket.includes('..')) throw new ValidationError('This is not the name of a bucket.');

  if (kind === 's3') {
    const region = text('region').toLowerCase();
    if (!/^[a-z]{2}(-[a-z]+)+-\d+$/.test(region)) throw new ValidationError('Enter the region of the bucket. It looks like eu-central-1.');
    return { kind, endpoint: null, region, bucket };
  }
  if (kind === 'r2') {
    // The account number alone, or the "S3 API" address, which can end with the bucket
    const typed = text('endpoint');
    const { hostname } = webAddress(/^[0-9a-f]{32}$/i.test(typed) ? `${typed}.r2.cloudflarestorage.com` : typed);
    if (!/^[0-9a-f]{32}(\.\w+)?\.r2\.cloudflarestorage\.com$/.test(hostname)) {
      throw new ValidationError('This is not the S3 address of Cloudflare R2. It looks like https://….r2.cloudflarestorage.com.');
    }
    return { kind, endpoint: `https://${hostname}`, region: 'auto', bucket };
  }
  if (kind === 'b2') {
    const { hostname } = webAddress(text('endpoint'));
    const region = /^s3\.([a-z]+-[a-z]+-\d+)\.backblazeb2\.com$/.exec(hostname)?.[1];
    if (!region) throw new ValidationError('This is not the endpoint of a Backblaze bucket. It looks like s3.us-east-005.backblazeb2.com.');
    return { kind, endpoint: `https://${hostname}`, region, bucket };
  }
  const url = webAddress(text('endpoint'));
  const region = text('region') || 'us-east-1';
  if (!/^[\w-]{1,40}$/.test(region)) throw new ValidationError('This is not the name of a region.');
  return { kind, endpoint: url.origin + url.pathname.replace(/\/+$/, ''), region, bucket };
}

const baseOf = ({ endpoint, region, bucket }: Place): string =>
  endpoint ? `${endpoint}/${bucket}`
  // The certificate of Amazon covers one name before its own, so a bucket with a dot goes into the path
  : bucket.includes('.') ? `https://s3.${region}.amazonaws.com/${bucket}`
  : `https://${bucket}.s3.${region}.amazonaws.com`;

// ─── Requests ────────────────────────────────────────────────────────────────

const sha256 = (data: crypto.BinaryLike) => crypto.createHash('sha256').update(data).digest('hex');
const hmac = (key: crypto.BinaryLike, data: string) => crypto.createHmac('sha256', key).update(data).digest();
const encode = (value: string) => encodeURIComponent(value).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** The headers of AWS Signature V4. The storage refuses a request that was changed on its way. */
export function sign(store: Pick<Store, 'region' | 'accessKeyId' | 'secretAccessKey'>, method: string, url: URL, body: Buffer, now = new Date()): Record<string, string> {
  const time = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const scope = `${time.slice(0, 8)}/${store.region}/s3/aws4_request`;
  const headers: Record<string, string> = { host: url.host, 'x-amz-content-sha256': sha256(body), 'x-amz-date': time };
  const names = Object.keys(headers).sort();
  const query = [...url.searchParams].map(([name, value]) => `${encode(name)}=${encode(value)}`).sort().join('&');
  const request = [method, url.pathname, query, ...names.map((name) => `${name}:${headers[name]}`), '', names.join(';'), headers['x-amz-content-sha256']].join('\n');
  const key = [time.slice(0, 8), store.region, 's3', 'aws4_request'].reduce<crypto.BinaryLike>((k, part) => hmac(k, part), `AWS4${store.secretAccessKey}`);
  const signature = hmac(key, ['AWS4-HMAC-SHA256', time, scope, sha256(request)].join('\n')).toString('hex');
  return { ...headers, authorization: `AWS4-HMAC-SHA256 Credential=${store.accessKeyId}/${scope}, SignedHeaders=${names.join(';')}, Signature=${signature}` };
}

const tag = (xml: string, name: string): string | undefined => new RegExp(`<${name}>([^<]*)</${name}>`).exec(xml)?.[1];

const VERBS: Record<string, string> = { GET: 'read files from', DELETE: 'delete files in', PUT: 'write files to', POST: 'write files to' };

/** What the storage answered, in the words of the page. */
function problemOf(store: Place, method: string, status: number, xml: string, region?: string): StorageError {
  const code = tag(xml, 'Code') ?? '';
  const say = (message: string, problem = {}) => new StorageError(message, problem);
  if (/cap exceeded|QuotaExceeded|InsufficientStorage/i.test(xml)) return say('The storage is full, or its limit is reached.');
  if (code === 'NoSuchBucket') return say(`There is no bucket "${store.bucket}" at this address.`);
  if (code === 'InvalidAccessKeyId' || status === 401) return say('The storage does not know this access key.');
  if (code === 'SignatureDoesNotMatch') return say('The secret key does not belong to this access key.');
  if (/^(PermanentRedirect|AuthorizationHeaderMalformed|IllegalLocationConstraintException)$/.test(code) || status === 301 || status === 307) {
    const right = region ?? tag(xml, 'Region');
    return say(`The bucket is in another region${right && /^[\w-]+$/.test(right) ? `: ${right}` : ''}.`);
  }
  if (status === 403) return say(`This key may not ${VERBS[method]} the bucket "${store.bucket}".`, { denied: true });
  if (status === 404) return say('The file is no longer in the storage.', { missing: true });
  if (status === 429 || status >= 500) return say(`The storage could not answer (${code || status}).`, { retry: true });
  return say(`The storage refused it (${code || status}).`);
}

const agents = { httpAgent: new http.Agent(databaseSocketOptions() as http.AgentOptions), httpsAgent: new https.Agent(databaseSocketOptions() as https.AgentOptions) };

interface Options {
  query?: Record<string, string>;
  body?: Buffer;
  signal?: AbortSignal;
  stream?: boolean;
}

async function call(store: Store, method: 'GET' | 'PUT' | 'POST' | 'DELETE', key: string, { query, body = Buffer.alloc(0), signal, stream }: Options = {}): Promise<AxiosResponse> {
  const url = new URL(`${baseOf(store)}/${key.split('/').map(encode).join('/')}`);
  for (const [name, value] of Object.entries(query ?? {})) url.searchParams.set(name, value);
  let answer: AxiosResponse;
  try {
    assertDatabaseAddress(url.hostname);
    const { host, ...headers } = sign(store, method, url, body);
    answer = await axios.request({
      method,
      url: url.href,
      headers: {
        ...headers,
        'Content-Type': 'application/octet-stream',
        'User-Agent': 'ServX-Backups/1.0',
        // Buckets that keep files unchangeable ask for it
        ...(body.length > 0 && { 'Content-MD5': crypto.createHash('md5').update(body).digest('base64') }),
      },
      ...(method !== 'GET' && { data: body }),
      ...agents,
      proxy: false,
      // The target of a redirect was never checked
      maxRedirects: 0,
      timeout: 5 * 60_000,
      signal,
      responseType: stream ? 'stream' : 'text',
      transformResponse: (data) => data,
      // A backup that is already packed must arrive as it was written
      decompress: false,
      maxBodyLength: Infinity,
      maxContentLength: stream ? Infinity : 1024 ** 2,
      validateStatus: () => true,
    });
  } catch (err: any) {
    // Not err itself: it holds the signed headers
    signal?.throwIfAborted();
    const code = String(err?.code ?? '');
    throw code === 'ENOTPUBLIC' ? new StorageError('The storage is not on the public internet.')
      : code === 'ENOTFOUND' ? new StorageError('There is no storage at this address.')
      : /CERT|SSL|TLS|ALTNAME/i.test(code) ? new StorageError('The storage has no valid certificate.')
      : new StorageError(`The storage did not answer${/^E[A-Z_]+$/.test(code) ? ` (${code})` : ''}.`, { retry: true });
  }
  if (answer.status >= 200 && answer.status < 300) return answer;
  let xml = answer.data;
  if (stream) {
    xml = '';
    for await (const chunk of (answer.data as Readable).on('error', () => undefined)) if (xml.length < 10_000) xml += chunk;
  }
  throw problemOf(store, method, answer.status, String(xml ?? ''), answer.headers['x-amz-bucket-region']);
}

/** Again after a moment, when the storage or the line had a hiccup. */
async function patiently<T>(work: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  for (let wait = 1000; ; wait *= 4) {
    try {
      return await work();
    } catch (err) {
      if (!(err instanceof StorageError) || !err.problem.retry || wait > 20_000) throw err;
      await new Promise((resolve) => setTimeout(resolve, wait));
      signal?.throwIfAborted();
    }
  }
}

// ─── Files ───────────────────────────────────────────────────────────────────

export interface Uploaded {
  bytes: number;
  sha256: string;
  /** In a bucket that keeps old versions. */
  version: string | null;
}

/** R2 wants every part but the last to have the same size; the smallest anyone accepts is 5 MB. */
const PART = 8 * 1024 ** 2;

export interface UploadOptions {
  maxBytes: number;
  signal?: AbortSignal;
  /** The storage has to be told when an upload that was started is given up. */
  onStart?: (uploadId: string) => Promise<void>;
  onProgress?: (bytes: number) => void;
}

/** Writes a file while it is made. One part is held in memory, and nothing on the disk. */
export async function upload(store: Store, key: string, source: AsyncIterable<Buffer>, { maxBytes, signal, onStart, onProgress }: UploadOptions): Promise<Uploaded> {
  const part = Buffer.allocUnsafe(PART);
  const hash = crypto.createHash('sha256');
  const etags: string[] = [];
  let id: string | undefined;
  let filled = 0;
  let bytes = 0;

  const sendPart = async () => {
    if (!id) {
      id = tag((await patiently(() => call(store, 'POST', key, { query: { uploads: '' }, signal }), signal)).data, 'UploadId');
      if (!id) throw new StorageError('The storage does not take large files in parts.');
      await onStart?.(id);
    }
    const query = { partNumber: String(etags.length + 1), uploadId: id };
    const { headers } = await patiently(() => call(store, 'PUT', key, { query, body: part.subarray(0, filled), signal }), signal);
    etags.push(String(headers.etag));
    filled = 0;
    onProgress?.(bytes);
  };

  try {
    for await (const chunk of source) {
      signal?.throwIfAborted();
      bytes += chunk.length;
      if (bytes > maxBytes) throw new AppError(`This backup is larger than ${maxBytes / 1024 ** 3} GB, the most ServX can make.`, 422, 'BACKUP_TOO_LARGE');
      hash.update(chunk);
      for (let from = 0; from < chunk.length; ) {
        const copied = chunk.copy(part, filled, from);
        from += copied;
        filled += copied;
        if (filled === PART) await sendPart();
      }
    }
    if (!bytes) throw new AppError('The backup is empty.', 422, 'BACKUP_FAILED');

    let done: AxiosResponse;
    if (!id) {
      done = await patiently(() => call(store, 'PUT', key, { body: part.subarray(0, filled), signal }), signal);
    } else {
      if (filled) await sendPart();
      const list = etags.map((etag, i) => `<Part><PartNumber>${i + 1}</PartNumber><ETag>${etag}</ETag></Part>`).join('');
      const body = Buffer.from(`<CompleteMultipartUpload xmlns="http://s3.amazonaws.com/doc/2006-03-01/">${list}</CompleteMultipartUpload>`);
      done = await patiently(async () => {
        const answer = await call(store, 'POST', key, { query: { uploadId: id! }, body, signal });
        // It can say yes first and then find out that it failed
        if (/<Error>/.test(answer.data)) throw problemOf(store, 'POST', 500, answer.data);
        return answer;
      }, signal);
    }
    onProgress?.(bytes);
    return { bytes, sha256: hash.digest('hex'), version: versionOf(done) };
  } catch (err) {
    if (id) await giveUp(store, key, id);
    throw err;
  }
}

const versionOf = ({ headers }: AxiosResponse): string | null => {
  const version = headers['x-amz-version-id'];
  return version && version !== 'null' ? String(version) : null;
};

/** Parts of an upload that never ended cost money and are not listed anywhere. */
export async function giveUp(store: Store, key: string, uploadId: string): Promise<void> {
  await call(store, 'DELETE', key, { query: { uploadId } }).catch((err) => {
    if (!err.problem?.missing) console.warn('[Backups] An unfinished upload could not be given up:', err.message);
  });
}

/** Reads a file piece by piece. A line that breaks is a StorageError, not the end of the file. */
export async function* read(store: Store, key: string, signal?: AbortSignal): AsyncGenerator<Buffer> {
  const { data, headers } = await patiently(() => call(store, 'GET', key, { stream: true, signal }), signal);
  let bytes = 0;
  try {
    for await (const chunk of data as Readable) {
      bytes += chunk.length;
      yield chunk;
    }
  } catch {
    signal?.throwIfAborted();
    throw new StorageError('The line to the storage broke.', { retry: true });
  }
  if (headers['content-length'] && bytes !== Number(headers['content-length'])) throw new StorageError('The line to the storage broke.', { retry: true });
}

/** Deletes one file, with its version where the bucket keeps those: otherwise it would only be hidden, and cost as before. */
export async function remove(store: Store, key: string, version: string | null): Promise<void> {
  try {
    await patiently(() => call(store, 'DELETE', key, version ? { query: { versionId: version } } : {}));
  } catch (err) {
    if (err instanceof StorageError && err.problem.missing) return;
    // Some keys may only hide a file
    if (!version || !(err instanceof StorageError) || !err.problem.denied) throw err;
    await call(store, 'DELETE', key);
  }
}

/** An address from which the browser takes the file directly, for five minutes. */
export const linkTo = (store: Store, key: string): string => presignS3Url('GET', `${baseOf(store)}/${key.split('/').map(encode).join('/')}`, store, 300);

/** Writes, reads and deletes a small file. Only writing has to work. */
export async function tryOut(store: Store): Promise<Rights> {
  const key = `${FOLDER}/servx-test.txt`;
  const text = `ServX tried this storage. ${crypto.randomBytes(8).toString('hex')}\n`;
  const version = versionOf(await call(store, 'PUT', key, { body: Buffer.from(text) }));
  const canRead = await call(store, 'GET', key).then(
    ({ data }) => {
      if (data !== text) throw new StorageError('The storage gave back something else than what was written.');
      return true;
    },
    (err) => {
      if (err instanceof StorageError && err.problem.denied) return false;
      throw err;
    }
  );
  // Not only a key can forbid it: some buckets keep every file for a time
  const canRemove = await call(store, 'DELETE', key, version ? { query: { versionId: version } } : {}).then(() => true, (err) => {
    if (err instanceof StorageError && !err.problem.retry) return false;
    throw err;
  });
  return { read: canRead, remove: canRemove };
}
