import { describe, it, expect, jest } from '@jest/globals';

jest.mock('../src/utils/supabaseAdmin', () => ({ supabaseAdmin: {} }));
jest.mock('../src/domains/github/controller', () => ({ syncRepoDetails: jest.fn() }));

import { buildDumpCommand } from '../src/domains/operations/remoteTasks';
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

  it('rejects providers without a dump tool', () => {
    expect(() => buildDumpCommand('Redis', {})).toThrow('not supported');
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
