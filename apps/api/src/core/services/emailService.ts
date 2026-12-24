import { gmail as createGmail, auth as googleAuth } from 'googleapis/build/src/apis/gmail';

const CLIENT_ID = process.env.GOOGLE_CLIENT_ID || process.env.VERCEL_CLIENT_ID;
const CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || process.env.VERCEL_CLIENT_SECRET;
const REFRESH_TOKEN = process.env.GOOGLE_REFRESH_TOKEN || process.env.refresh_token;
const ACCESS_TOKEN = process.env.GOOGLE_ACCESS_TOKEN || process.env.access_token || process.env['access_token '];

function getOAuth2Client() {
  const oauth2Client = new googleAuth.OAuth2(CLIENT_ID, CLIENT_SECRET);
  oauth2Client.setCredentials({
    refresh_token: REFRESH_TOKEN,
    access_token: ACCESS_TOKEN,
  });
  return oauth2Client;
}

/**
 * Sends an HTML email via Gmail API using global credentials.
 */
export async function sendServXAlertService(to: string, subject: string, htmlBody: string): Promise<void> {
  if (!CLIENT_ID || !CLIENT_SECRET || !REFRESH_TOKEN) {
    console.warn('[Email] Skipping: Google OAuth credentials or refresh_token not set in environment');
    return;
  }

  try {
    const auth = getOAuth2Client();
    const gmail = createGmail({ version: 'v1', auth });

    const raw = Buffer.from(
      [
        'Content-Type: text/html; charset=utf-8',
        'MIME-Version: 1.0',
        `To: ${to}`,
        `Subject: ${subject}`,
        '',
        htmlBody,
      ].join('\r\n')
    ).toString('base64url');

    await gmail.users.messages.send({
      userId: 'me',
      requestBody: { raw },
    });

    console.log('[Email] Transactional email sent to:', to);
  } catch (err) {
    console.error('[Email] Failed to send:', (err as Error).message);
    throw err;
  }
}
