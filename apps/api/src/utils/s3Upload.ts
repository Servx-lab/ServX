import crypto from 'crypto';
import { createReadStream } from 'fs';
import { stat } from 'fs/promises';

import axios from 'axios';

interface S3Credentials {
  accessKeyId: string;
  secretAccessKey: string;
  region: string;
}

const hmac = (key: crypto.BinaryLike, data: string) => crypto.createHmac('sha256', key).update(data).digest();

// encodeURIComponent leaves these characters alone; SigV4 requires them encoded
const encode = (value: string) =>
  encodeURIComponent(value).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** AWS Signature V4 presigned URL. `url` must have no query string. */
export function presignS3Url(
  method: 'GET' | 'PUT',
  url: string,
  creds: S3Credentials,
  expiresSeconds: number,
  now = new Date()
): string {
  const { host, pathname } = new URL(url);
  const timestamp = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const date = timestamp.slice(0, 8);
  const scope = `${date}/${creds.region}/s3/aws4_request`;

  // Already in the alphabetical order SigV4 requires
  const query = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${creds.accessKeyId}/${scope}`],
    ['X-Amz-Date', timestamp],
    ['X-Amz-Expires', String(expiresSeconds)],
    ['X-Amz-SignedHeaders', 'host'],
  ].map(([k, v]) => `${k}=${encode(v)}`).join('&');

  const canonicalRequest = [method, pathname, query, `host:${host}`, '', 'host', 'UNSIGNED-PAYLOAD'].join('\n');
  const hash = crypto.createHash('sha256').update(canonicalRequest).digest('hex');
  const stringToSign = ['AWS4-HMAC-SHA256', timestamp, scope, hash].join('\n');

  const signingKey = [date, creds.region, 's3', 'aws4_request'].reduce<crypto.BinaryLike>(
    (key, part) => hmac(key, part),
    `AWS4${creds.secretAccessKey}`
  );
  return `${url}?${query}&X-Amz-Signature=${hmac(signingKey, stringToSign).toString('hex')}`;
}

export interface BackupStorage extends S3Credentials {
  bucket: string;
  endpoint?: string;
}

/** Returns null when backup storage is not configured. */
export function getBackupStorage(): BackupStorage | null {
  const {
    BACKUP_S3_BUCKET: bucket,
    BACKUP_S3_ACCESS_KEY_ID: accessKeyId,
    BACKUP_S3_SECRET_ACCESS_KEY: secretAccessKey,
    BACKUP_S3_REGION: region,
    BACKUP_S3_ENDPOINT: endpoint,
  } = process.env;
  if (!bucket || !accessKeyId || !secretAccessKey) return null;
  return { bucket, accessKeyId, secretAccessKey, region: region || 'us-east-1', endpoint: endpoint || undefined };
}

// shortcut: one PUT, which S3 caps at 5 GB; switch to multipart upload when a dump gets close to that
export async function uploadBackup(storage: BackupStorage, key: string, filePath: string): Promise<void> {
  const base = storage.endpoint
    ? `${storage.endpoint.replace(/\/+$/, '')}/${storage.bucket}`
    : `https://${storage.bucket}.s3.${storage.region}.amazonaws.com`;
  const { size } = await stat(filePath);

  await axios.put(presignS3Url('PUT', `${base}/${key}`, storage, 3600), createReadStream(filePath), {
    headers: { 'Content-Length': size, 'Content-Type': 'application/octet-stream' },
    maxBodyLength: Infinity,
    maxRedirects: 0,
  });
}
