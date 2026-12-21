import { beforeEach, describe, expect, it, jest } from '@jest/globals';

process.env.ENCRYPTION_KEY = 'a'.repeat(64);
process.env.GOOGLE_CLIENT_ID = 'client-id';
process.env.GOOGLE_CLIENT_SECRET = 'client-secret';

let stored: Record<string, unknown> | null = null;
let credentials: { refresh_token?: string } = {};

jest.mock('../src/domains/gmail/model', () => ({
  __esModule: true,
  default: {
    findOneAndUpdate: async (_q: unknown, update: Record<string, unknown>) => (stored = { _id: 'row-1', ...update }),
    findOne: () => ({ lean: async () => stored }),
    updateOne: async (_q: unknown, update: Record<string, unknown>) => (stored = { ...stored, ...update }),
  },
}));
jest.mock('googleapis', () => ({
  google: {
    auth: {
      OAuth2: class {
        getToken = async () => ({ tokens: { refresh_token: 'refresh-secret' } });
        setCredentials = (c: { refresh_token?: string }) => (credentials = c);
      },
    },
    gmail: () => ({ users: { messages: { list: async () => ({ data: { messages: [] } }) } } }),
  },
}));

import { connectGmail, getInboxMessages } from '../src/domains/gmail/service';

describe('gmail refresh token', () => {
  beforeEach(() => {
    stored = null;
    credentials = {};
  });

  it('is stored encrypted and read back', async () => {
    await connectGmail('code', 'user-1');
    expect(JSON.stringify(stored)).not.toContain('refresh-secret');
    await getInboxMessages('user-1');
    expect(credentials.refresh_token).toBe('refresh-secret');
  });

  it('encrypts a token saved in plain text before this change', async () => {
    stored = { _id: 'row-1', token: 'old-plain' };
    await getInboxMessages('user-1');
    expect(credentials.refresh_token).toBe('old-plain');
    expect(typeof stored!.token).toBe('object');
  });

  it('says Gmail is not set up when the server has no Google keys', async () => {
    const id = process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_ID;
    stored = { _id: 'row-1', token: 'old-plain' };
    try {
      await expect(getInboxMessages('user-1')).rejects.toMatchObject({ statusCode: 503, code: 'NOT_CONFIGURED' });
    } finally {
      process.env.GOOGLE_CLIENT_ID = id;
    }
  });
});
