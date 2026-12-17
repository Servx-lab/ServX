import type { Request, Response, NextFunction } from 'express';
import { supabaseAdmin } from '../../utils/supabaseAdmin';
import { auditEmitter } from '../operations/auditEmitter';
import { syncDeploymentIncidents } from '../connections/service';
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

    const deployId = await getRenderDeployId(deployData.id, matchedConnection.token);

    // Build the deployment failure record
    const failedDeployment = {
      id: deployId,
      name: serviceName,
      state: 'ERROR',
      created: Date.now(),
      commit: null,
    };

    // Sync to incidents table
    await syncDeploymentIncidents(
      matchedConnection.user_id,
      matchedConnection.id,
      'render',
      [failedDeployment]
    );

    // Emit real-time SSE notification
    const { data: profile } = await supabaseAdmin
      .from('user_profiles')
      .select('email')
      .eq('id', matchedConnection.user_id)
      .single();

    const userEmail = profile?.email || 'system@servx.dev';
    auditEmitter.log(
      userEmail,
      'incident',
      `🚨 Render deployment failed: ${serviceName} (${deployId.substring(0, 8)})`
    );

    console.log(`[Webhook:Render] Processed deploy failure for ${serviceName} (connection: ${matchedConnection.id})`);
    res.status(200).json({ received: true, processed: true });
  } catch (err: any) {
    console.error('[Webhook:Render] Error processing webhook:', err.message);
    res.status(200).json({ received: true, error: err.message });
  }
}
