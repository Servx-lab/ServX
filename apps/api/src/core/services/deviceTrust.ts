import type { Request } from 'express';
import { supabaseAdmin } from '../../utils/supabaseAdmin';

// Same window as the token cache in requireAuth: a revoked device loses access within it.
const APPROVED_TTL_MS = 30_000;
const approvedUntil = new Map<string, number>();

/** EventSource cannot send headers, so SSE requests carry the device id in the query. */
export function getDeviceFingerprint(req: Request): string {
  return String(req.headers['x-device-uuid'] || req.query.device || '').trim();
}

/**
 * DEVICE_APPROVAL=off pauses the approval step: any device may sign in unless it was denied.
 * Devices keep their real status, so turning it back on asks for approval again.
 */
export function isDeviceApprovalPaused(): boolean {
  return process.env.DEVICE_APPROVAL?.trim().toLowerCase() === 'off';
}

export async function isDeviceApproved(userId: string, fingerprint: string): Promise<boolean> {
  if (!fingerprint) return false;

  const key = `${userId}:${fingerprint}`;
  if ((approvedUntil.get(key) ?? 0) > Date.now()) return true;

  const { data, error } = await supabaseAdmin
    .from('user_devices')
    .select('status')
    .eq('user_uuid', userId)
    .eq('device_fingerprint', fingerprint)
    .maybeSingle();
  if (error) throw error;
  if (isDeviceApprovalPaused()) return data?.status !== 'DENIED';
  if (data?.status !== 'APPROVED') return false;

  if (approvedUntil.size > 5000) approvedUntil.clear();
  approvedUntil.set(key, Date.now() + APPROVED_TTL_MS);
  return true;
}

export function forgetDevice(userId: string, fingerprint: string): void {
  approvedUntil.delete(`${userId}:${fingerprint}`);
}

const EMAIL_PROOF_WINDOW_S = 15 * 60;

/**
 * True when this session was opened from an emailed sign-in link in the last 15 minutes.
 * Expects a token Supabase has already verified.
 */
export function hasRecentEmailProof(token: string, now = Date.now()): boolean {
  const { amr } = decodeTokenPayload(token);
  return (Array.isArray(amr) ? amr : []).some(
    (entry) =>
      ['otp', 'magiclink'].includes(entry?.method) && now / 1000 - Number(entry.timestamp) < EMAIL_PROOF_WINDOW_S
  );
}

export function decodeTokenPayload(token: string): Record<string, any> {
  return JSON.parse(Buffer.from(token.split('.')[1] || '', 'base64url').toString('utf8'));
}
