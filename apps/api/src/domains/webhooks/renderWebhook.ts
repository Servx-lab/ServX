import type { Request, Response, NextFunction } from 'express';
import { getHostingProviderStatus } from '../connections/service';
import { syncDeployments } from '../automedic/hostingWatch';
import { findSigningConnection, getRenderDeployId, isSignedByRender } from './providerWebhooks';

/**
 * POST /api/webhooks/render/deploy
 * Receives Render deployment status change notifications.
 */
export async function handleRenderDeployWebhook(
  req: Request,
  res: Response,
  _next: NextFunction
): Promise<void> {
  try {
    const payload = req.body;
    const eventType = payload?.type;
    
    console.log(`[Webhook:Render] Received event: ${eventType}`);

    if (eventType !== 'deploy_ended') {
      res.status(200).json({ received: true, skipped: true });
      return;
    }

    const deployData = payload?.data;
    if (!deployData) {
      res.status(200).json({ received: true, skipped: true, reason: 'no data' });
      return;
    }

    if (deployData.status !== 'failed') {
      res.status(200).json({ received: true, skipped: true, reason: 'not_failed' });
      return;
    }

    const serviceName = deployData.serviceName || 'Unknown Service';

    if (!deployData.id) {
      console.warn('[Webhook:Render] Missing event ID in payload');
      res.status(200).json({ received: true, error: 'missing_ids' });
      return;
    }

    const matchedConnection = await findSigningConnection(req, 'Render', isSignedByRender);
    if (!matchedConnection) {
      console.warn('[Webhook:Render] Rejected: no connection matches the signature');
      res.status(401).json({ error: 'invalid_signature' });
      return;
    }

    // The provider waits for an answer, not for the log to be read
    res.status(200).json({ received: true, processed: true });
    await getHostingProviderStatus(matchedConnection.user_id, 'render', true, matchedConnection.id);
    // Should the account be unreadable right now, the failure is still known
    const deployId = await getRenderDeployId(deployData.id, matchedConnection.token);
    await syncDeployments(matchedConnection.user_id, matchedConnection.id, 'render', [
      { id: deployId, serviceId: deployData.serviceId, name: serviceName, state: 'ERROR', created: Date.now() },
    ]);
  } catch (err: any) {
    console.error('[Webhook:Render] Error processing webhook:', err.message);
    if (!res.headersSent) res.status(200).json({ received: true, error: err.message });
  }
}
