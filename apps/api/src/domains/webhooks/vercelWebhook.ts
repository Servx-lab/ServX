import type { Request, Response, NextFunction } from 'express';
import { getHostingProviderStatus } from '../connections/service';
import { syncDeployments } from '../automedic/hostingWatch';
import { findSigningConnection, isSignedByVercel } from './providerWebhooks';

/**
 * POST /api/webhooks/vercel/deploy
 * Receives Vercel deployment status change notifications.
 */
export async function handleVercelDeployWebhook(
  req: Request,
  res: Response,
  _next: NextFunction
): Promise<void> {
  try {
    const payload = req.body;
    const eventType = payload?.type;

    console.log(`[Webhook:Vercel] Received event: ${eventType}`);

    // Only process deployment failure events
    if (eventType !== 'deployment.error') {
      res.status(200).json({ received: true, skipped: true });
      return;
    }

    const deploymentData = payload?.payload?.deployment;
    const projectData = payload?.payload?.project;

    if (!deploymentData?.id) {
      res.status(200).json({ received: true, skipped: true, reason: 'no_deployment_data' });
      return;
    }

    const deployId = deploymentData.id;
    const projectName = projectData?.name || deploymentData.name || 'Unknown Project';

    const matchedConnection = await findSigningConnection(req, 'Vercel', isSignedByVercel);
    if (!matchedConnection) {
      console.warn('[Webhook:Vercel] Rejected: no connection matches the signature');
      res.status(401).json({ error: 'invalid_signature' });
      return;
    }

    // The provider waits for an answer, not for the log to be read
    res.status(200).json({ received: true, processed: true });
    await getHostingProviderStatus(matchedConnection.user_id, 'vercel', true, matchedConnection.id);
    // Should the account be unreadable right now, the failure is still known
    await syncDeployments(matchedConnection.user_id, matchedConnection.id, 'vercel', [
      { id: deployId, serviceId: projectData?.id, name: projectName, state: 'ERROR', created: payload.createdAt || Date.now() },
    ]);
  } catch (err: any) {
    console.error('[Webhook:Vercel] Error processing webhook:', err.message);
    if (!res.headersSent) res.status(200).json({ received: true, error: err.message });
  }
}
