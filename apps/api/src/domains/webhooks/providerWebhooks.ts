import crypto from 'crypto';
import axios from 'axios';
import type { Request } from 'express';

import { decrypt } from '@servx/crypto';
import { supabaseAdmin } from '../../utils/supabaseAdmin';
import { publicApiUrl } from '../../utils/publicUrl';

const TIMEOUT_MS = 5000;
const MAX_AGE_S = 5 * 60;

type Headers = Request['headers'];
type SignatureCheck = (headers: Headers, rawBody: string, secret: string) => boolean;

interface StoredConfig {
  token?: string;
  edgeConfigId?: string;
  webhookId?: string;
  webhookSecret?: string;
}

export interface SigningConnection {
  id: string;
  user_id: string;
  token: string;
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

/** https://render.com/docs/webhooks (Standard Webhooks) */
export const isSignedByRender: SignatureCheck = (headers, rawBody, secret) => {
  const id = headers['webhook-id'];
  const timestamp = headers['webhook-timestamp'];
  const signatures = String(headers['webhook-signature'] || '').split(' ');
  const isRecent = Math.abs(Date.now() / 1000 - Number(timestamp)) <= MAX_AGE_S;
  if (!id || !isRecent) return false;

  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
  const digest = crypto.createHmac('sha256', key).update(`${id}.${timestamp}.${rawBody}`).digest('base64');
  return signatures.some((signature) => safeEqual(signature, `v1,${digest}`));
};

/** https://vercel.com/docs/webhooks/webhooks-api#securing-webhooks */
export const isSignedByVercel: SignatureCheck = (headers, rawBody, secret) =>
  safeEqual(
    String(headers['x-vercel-signature'] || ''),
    crypto.createHmac('sha1', secret).update(rawBody).digest('hex')
  );

/** What is stored about a hosting account. */
export function readVaultConfig(row: { encrypted_config: string; iv?: string | null }): StoredConfig {
  const { apiKey, ...config } = JSON.parse(row.iv ? decrypt({ iv: row.iv, content: row.encrypted_config }) : row.encrypted_config);
  return { ...config, token: config.token ?? apiKey };
}

/** The connection whose webhook secret signed this request, or null if none did. */
export async function findSigningConnection(
  req: Request,
  provider: 'Render' | 'Vercel',
  isSigned: SignatureCheck
): Promise<SigningConnection | null> {
  const { rawBody } = req as Request & { rawBody?: string };
  if (!rawBody) return null;

  const { data, error } = await supabaseAdmin
    .from('hosting_vault')
    .select('id, user_id, encrypted_config, iv')
    .eq('provider', provider);
  if (error) throw error;

  for (const row of data || []) {
    try {
      const { token = '', webhookSecret } = readVaultConfig(row);
      if (webhookSecret && isSigned(req.headers, rawBody, webhookSecret)) {
        return { id: row.id, user_id: row.user_id, token };
      }
    } catch (err: any) {
      console.warn(`[Webhooks] Unreadable config for connection ${row.id}:`, err.message);
    }
  }
  return null;
}

/** Asks the provider to report failed deploys, and returns the id and signing secret it issues. */
export async function registerProviderWebhook(
  providerKey: string,
  token: string
): Promise<Pick<StoredConfig, 'webhookId' | 'webhookSecret'>> {
  const baseUrl = publicApiUrl();
  // Without a public address there is nowhere to deliver to; Auto-Medic still reads the account every minute
  if (!baseUrl) return {};
  const options = { headers: { Authorization: `Bearer ${token}` }, timeout: TIMEOUT_MS };

  if (providerKey === 'vercel') {
    const { data } = await axios.post(
      'https://api.vercel.com/v1/webhooks',
      { url: `${baseUrl}/api/webhooks/vercel/deploy`, events: ['deployment.error'] },
      options
    );
    return { webhookId: data.id, webhookSecret: data.secret };
  }

  if (providerKey === 'render') {
    // shortcut: only the key's first workspace gets instant alerts, add one webhook per owner if users need more.
    // Auto-Medic still finds the others within 5 minutes.
    const { data: owners } = await axios.get('https://api.render.com/v1/owners?limit=1', options);
    const { data } = await axios.post(
      'https://api.render.com/v1/webhooks',
      {
        ownerId: owners[0].owner.id,
        url: `${baseUrl}/api/webhooks/render/deploy`,
        name: 'ServX deploy alerts',
        enabled: true,
        eventFilter: ['deploy_ended'],
      },
      options
    );
    return { webhookId: data.id, webhookSecret: data.secret };
  }

  return {};
}

/** Best effort: the key may already be revoked at the provider. */
export async function removeProviderWebhook(row: { encrypted_config: string; iv?: string | null; provider: string }): Promise<void> {
  try {
    const { token, webhookId } = readVaultConfig(row);
    if (!webhookId) return;
    const base = row.provider === 'Vercel' ? 'https://api.vercel.com' : 'https://api.render.com';
    await axios.delete(`${base}/v1/webhooks/${encodeURIComponent(webhookId)}`, {
      headers: { Authorization: `Bearer ${token}` },
      timeout: TIMEOUT_MS,
    });
  } catch (err: any) {
    console.warn(`[Webhooks] Could not remove the ${row.provider} webhook:`, err.message);
  }
}

/** Render reports an event id; incidents are keyed by deploy id so the poller does not add a duplicate. */
export async function getRenderDeployId(eventId: string, token: string): Promise<string> {
  try {
    const { data } = await axios.get(`https://api.render.com/v1/events/${encodeURIComponent(eventId)}`, {
      headers: { Authorization: `Bearer ${token}` },
      timeout: TIMEOUT_MS,
    });
    return data?.details?.deployId || eventId;
  } catch (err: any) {
    console.warn('[Webhooks] Could not read the Render event:', err.message);
    return eventId;
  }
}
