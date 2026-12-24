import { randomUUID } from 'crypto';
// The Gmail client alone: the full googleapis package takes half of the server's start-up time
import { gmail as createGmail, auth as googleAuth } from 'googleapis/build/src/apis/gmail';
import { decrypt, encrypt } from '@servx/crypto';
import { AppError } from '@servx/errors';

import UserConnection from './model';
import type { EmailMessage } from './types';
import { publicApiUrl } from '../../utils/publicUrl';


function getOAuth2Client() {
  const clientId = process.env.GOOGLE_CLIENT_ID || process.env.VERCEL_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET || process.env.VERCEL_CLIENT_SECRET;
  // A typed error skips Auto-Medic: missing Google keys are a server setup gap, not an incident
  if (!clientId || !clientSecret) throw new AppError('Gmail is not set up on this server yet.', 503, 'NOT_CONFIGURED');
  const apiUrl = publicApiUrl();
  const redirectUri = process.env.GOOGLE_REDIRECT_URI || (apiUrl ? `${apiUrl}/api/auth/google/callback` : undefined);
  return new googleAuth.OAuth2(clientId, clientSecret, redirectUri);
}

export function getAuthUrl(): string {
  const oauth2Client = getOAuth2Client();

  return oauth2Client.generateAuthUrl({
    access_type: 'offline',
    scope: ['https://www.googleapis.com/auth/gmail.readonly'],
    prompt: 'consent',
    state: randomUUID(),
  });
}

// The refresh token is stored encrypted as { iv, content }. Older rows hold it as plain text;
// getRefreshToken() encrypts those the next time it reads them.
export async function connectGmail(code: string, uid: string): Promise<void> {
  const oauth2Client = getOAuth2Client();
  const { tokens } = await oauth2Client.getToken(code);

  const refreshToken = tokens.refresh_token;

  if (refreshToken) {
    await (UserConnection as any).findOneAndUpdate(
      { ownerUid: uid, provider: 'Google' },
      {
        name: 'Gmail Integration',
        token: encrypt(refreshToken),
        updatedAt: new Date(),
      },
      { upsert: true, new: true, strict: false }
    );
    return;
  }

  const existing = await (UserConnection as any).findOne({ ownerUid: uid, provider: 'Google' });
  if (!existing) {
    throw new Error('no_refresh_token');
  }
}

export async function getConnectionStatus(uid: string): Promise<boolean> {
  const connection = await (UserConnection as any).findOne({ ownerUid: uid, provider: 'Google' });
  return Boolean(connection);
}

export async function getInboxMessages(uid: string): Promise<EmailMessage[]> {
  const refreshToken = await getRefreshToken(uid);

  const oauth2Client = getOAuth2Client();
  oauth2Client.setCredentials({ refresh_token: refreshToken });

  const gmail = createGmail({ version: 'v1', auth: oauth2Client });
  const response = await gmail.users.messages.list({
    userId: 'me',
    maxResults: 10,
    q: 'in:inbox',
  });

  const messages = response.data.messages || [];

  const emailDetails = await Promise.all(
    messages.map(async (msg) => {
      const msgData = await gmail.users.messages.get({
        userId: 'me',
        id: msg.id!,
        format: 'metadata',
        metadataHeaders: ['Subject', 'From', 'Date'],
      });

      const headers = msgData.data.payload?.headers || [];
      const subject = headers.find((h) => h.name === 'Subject')?.value || 'No Subject';
      const from = headers.find((h) => h.name === 'From')?.value || 'Unknown Sender';
      const date = headers.find((h) => h.name === 'Date')?.value || '';

      return {
        id: msg.id!,
        snippet: msgData.data.snippet || '',
        subject,
        from,
        date,
      };
    })
  );

  return emailDetails;
}

export async function disconnectGmail(uid: string): Promise<void> {
  await (UserConnection as any).deleteOne({ ownerUid: uid, provider: 'Google' });
}

async function getRefreshToken(uid: string): Promise<string> {
  // lean: token is not a schema path, so a hydrated document would hide it
  const connection = await (UserConnection as any).findOne({ ownerUid: uid, provider: 'Google' }).lean();
  if (!connection || !connection.token) {
    throw new Error('gmail_not_connected');
  }

  const tokenValue = connection.token as unknown;

  if (typeof tokenValue === 'string') {
    // Stored before tokens were encrypted: encrypt it now so it does not stay in plain text
    await (UserConnection as any).updateOne({ _id: connection._id }, { token: encrypt(tokenValue) }, { strict: false });
    return tokenValue;
  }

  const payload = tokenValue as { iv?: string; content?: string };
  if (!payload?.iv || !payload.content) throw new Error('gmail_not_connected');
  try {
    return decrypt({ iv: payload.iv, content: payload.content });
  } catch {
    // Early rows kept the token itself in content
    return payload.content;
  }
}
