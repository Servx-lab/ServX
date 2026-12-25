import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { webhookSecret } from '../../domains/automedic/githubApp';

/**
 * Middleware to verify GitHub Webhook signatures using HMAC-SHA256.
 * It compares the computed digest of the raw request body with the
 * x-hub-signature-256 header.
 */
export function verifyGitHubSignature(req: Request, res: Response, next: NextFunction) {
  const signature = req.headers['x-hub-signature-256'] as string;
  const secret = webhookSecret();

  if (!secret) {
    console.error('[Webhooks] CRITICAL: neither GITHUB_WEBHOOK_SECRET nor ENCRYPTION_KEY is configured.');
    return res.status(500).json({ error: 'Webhook secret not configured' });
  }

  if (!signature) {
    console.warn('[Webhooks] Missing signature header');
    return res.status(401).json({ error: 'No signature provided' });
  }

  // The signature covers the exact bytes GitHub sent, which re-serialized JSON may not match
  const rawBody = (req as Request & { rawBody?: string }).rawBody ?? '';
  const digest = 'sha256=' + crypto.createHmac('sha256', secret).update(rawBody).digest('hex');

  // Use timingSafeEqual to prevent timing attacks
  try {
    const isMatch = crypto.timingSafeEqual(
      Buffer.from(signature),
      Buffer.from(digest)
    );

    if (!isMatch) {
      console.warn('[Webhooks] Signature mismatch');
      return res.status(401).json({ error: 'Invalid signature' });
    }
  } catch (err) {
    console.warn('[Webhooks] Comparison failed');
    return res.status(401).json({ error: 'Verification failed' });
  }

  next();
}
