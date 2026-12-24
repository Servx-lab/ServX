import type { Request, Response, NextFunction } from 'express';

import { AppError, AuthError, ValidationError } from '@servx/errors';
import { FRONTEND_URL } from '@servx/config';

import * as gmailService from './service';
import type { GmailStatusResponse } from './types';



export function getGoogleAuthUrl(req: any, res: Response): void {
  const url = gmailService.getAuthUrl();
  res.json({ url });
}

/**
 * Google redirects here without our auth token, so nothing is linked yet. The Emails page
 * checks that it started this request, then finishes it signed in through connectGmail.
 */
export function handleGoogleCallback(req: Request, res: Response): void {
  const { code, state, error } = req.query as Record<string, string | undefined>;

  if (error || !code || !state) {
    res.redirect(`${FRONTEND_URL}/emails?gmail_error=${error ? 'oauth_failed' : 'missing_code_or_state'}`);
    return;
  }

  // Not named "code": supabase-js treats that as its own sign-in redirect
  res.redirect(`${FRONTEND_URL}/emails?${new URLSearchParams({ google_code: code, google_state: state })}`);
}

export async function connectGmail(req: any, res: Response, next: NextFunction): Promise<void> {
  try {
    const { code } = req.body;
    if (!code || typeof code !== 'string') throw new ValidationError('code is required');

    await gmailService.connectGmail(code, req.user.uid);
    res.json({ connected: true });
  } catch (err) {
    const message = (err as Error).message || '';
    if (message === 'no_refresh_token') {
      next(new ValidationError('Google did not grant offline access. Remove ServX from your Google account permissions, then connect again.'));
      return;
    }
    if (message.includes('invalid_grant')) {
      next(new ValidationError('The Google sign-in expired. Connect again.'));
      return;
    }
    next(err);
  }
}

export async function getGmailStatus(
  req: any,
  res: Response<GmailStatusResponse>,
  next: NextFunction
): Promise<void> {
  try {
    const connected = await gmailService.getConnectionStatus(req.user.uid);
    res.json({ connected });
  } catch (err) {
    next(err);
  }
}

export async function getInbox(
  req: any,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const emails = await gmailService.getInboxMessages(req.user.uid);
    res.json(emails);
  } catch (err) {
    const message = (err as Error).message || '';

    if (message === 'gmail_not_connected') {
      next(new AuthError('Gmail not connected'));
      return;
    }

    if (message.includes('invalid_grant')) {
      await gmailService.disconnectGmail(req.user.uid);
      next(new AuthError('Gmail authentication expired. Please reconnect.'));
      return;
    }

    // e.g. the Gmail API is switched off in the Google Cloud project
    if (Number((err as any)?.code) === 403) {
      next(new AppError(`Google refused access to this inbox: ${message}`, 502, 'GMAIL_REFUSED'));
      return;
    }

    if (Number((err as any)?.code) === 401) {
      await gmailService.disconnectGmail(req.user.uid);
      next(new AuthError('Gmail authentication expired. Please reconnect.'));
      return;
    }

    next(err);
  }
}
