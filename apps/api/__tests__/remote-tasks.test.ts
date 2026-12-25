import { describe, it, expect, jest } from '@jest/globals';

jest.mock('../src/utils/supabaseAdmin', () => ({ supabaseAdmin: {} }));
jest.mock('../src/domains/github/controller', () => ({ syncRepoDetails: jest.fn() }));

import { buildDumpCommand } from '../src/domains/operations/remoteTasks';
import { findBackup, keepBackup } from '../src/domains/operations/backups';
import { presignS3Url } from '../src/utils/s3Upload';

describe('buildDumpCommand', () => {
  it('keeps credentials out of argv', () => {
    const uris: Record<string, string> = {
      PostgreSQL: 'postgresql://user:s3cret@db.example:5432/shop',
      MySQL: 'mysql://user:s3cret@db.example:3306/shop',
      MongoDB: 'mongodb://user:s3cret@db.example:27017/shop',
    };
    for (const [provider, connectionUri] of Object.entries(uris)) {
      expect(buildDumpCommand(provider, { connectionUri }).args.join(' ')).not.toContain('s3cret');
    }
  });

  it('decodes credentials and accepts the AWS RDS form fields', () => {
    const { env } = buildDumpCommand('AWS RDS', { endpoint: 'db.example', username: 'ad@min', password: 'p/w:1', dbName: 'shop' });
    expect(env).toMatchObject({ PGHOST: 'db.example', PGPORT: '5432', PGUSER: 'ad@min', PGPASSWORD: 'p/w:1', PGDATABASE: 'shop' });

    const mysql = buildDumpCommand('AWS RDS', { engine: 'mysql', endpoint: 'db.example', username: 'ad@min', password: 'p/w:1', dbName: 'shop' });
    expect(mysql.command).not.toBe('pg_dump');
    expect(mysql.args).toContain('shop');
  });

  it('does not let a database name become a mysqldump option', () => {
    const { args } = buildDumpCommand('MySQL', { connectionUri: 'mysql://u:p@h/--result-file=x' });
    expect(args.slice(-2)).toEqual(['--', '--result-file=x']);
  });

  it('keeps the encryption the connection asks for', () => {
    const pg = (query: string) => buildDumpCommand('PostgreSQL', { connectionUri: `postgresql://u:p@h/db${query}` }).env;
    expect(pg('')).toMatchObject({ PGSSLMODE: 'prefer' });
    expect(pg('?sslmode=require')).toMatchObject({ PGSSLMODE: 'require' });
    expect(pg('?sslmode=verify-full')).toMatchObject({ PGSSLMODE: 'verify-full', PGSSLROOTCERT: 'system' });

    const mysql = (query: string) => buildDumpCommand('MySQL', { connectionUri: `mysql://u:p@h/db${query}` }).args;
    expect(mysql('?ssl-mode=REQUIRED')).toContain('--loose-ssl-mode=REQUIRED');
    expect(mysql('?sslaccept=strict')).toEqual(expect.arrayContaining(['--loose-ssl-mode=VERIFY_IDENTITY', '--ssl-ca=/etc/ssl/certs/ca-certificates.crt']));
  });

  it('rejects providers without a dump tool', () => {
    expect(() => buildDumpCommand('Redis', {})).toThrow('not supported');
  });
});

describe('a backup to download', () => {
  it('is found by its key only, until the next one or its time is up', () => {
    jest.useFakeTimers();
    const first = keepBackup('me', '/nonexistent/1', '/nonexistent/1/dump', 'a.dump');
    const other = keepBackup('someone', '/nonexistent/2', '/nonexistent/2/dump', 'b.dump');
    expect(first).toMatch(/^[0-9a-f]{64}$/);
    expect(findBackup(first)?.name).toBe('a.dump');
    expect(findBackup('undefined')).toBeUndefined();

    const second = keepBackup('me', '/nonexistent/3', '/nonexistent/3/dump', 'c.dump');
    expect(findBackup(first)).toBeUndefined();
    expect(findBackup(other)?.name).toBe('b.dump');
    jest.advanceTimersByTime(15 * 60_000);
    expect(findBackup(second)).toBeUndefined();
    jest.useRealTimers();
  });
});

// Published example: docs.aws.amazon.com/AmazonS3/latest/API/sigv4-query-string-auth.html
it('signs S3 URLs the way AWS documents', () => {
  const url = presignS3Url(
    'GET',
    'https://examplebucket.s3.amazonaws.com/test.txt',
    { accessKeyId: 'AKIAIOSFODNN7EXAMPLE', secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY', region: 'us-east-1' },
    86400,
    new Date('2013-05-24T00:00:00Z')
  );
  expect(url).toContain('X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404');
});
