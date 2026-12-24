import axios from 'axios';
import { encrypt, encryptWithIv } from '@servx/crypto';
import { supabaseAdmin } from '../../utils/supabaseAdmin';
import { 
  logNewUserToSheetService, 
  sendServXAlert 
} from './service';
import { prefetchHostingStatuses } from '../connections/service';
import { cacheDelPattern, getRedisClient } from '../../core/services/redisCache';
import { isIP } from 'node:net';
import { userGhCachePattern } from '../github/controller';
import { getDeviceFingerprint, isDeviceApprovalPaused } from '../../core/services/deviceTrust';

function isMissingNetHttpPostError(error: unknown): boolean {
  const err = error as { code?: string; message?: string };
  return err?.code === '42883' && (err?.message || '').includes('function net.http_post');
}

function getDeviceNameFromUA(ua: string): string {
  if (/windows/i.test(ua)) {
    return 'Windows computer';
  } else if (/macintosh/i.test(ua)) {
    return 'Mac';
  } else if (/iphone|ipad/i.test(ua)) {
    return 'Mobile Device (iOS)';
  } else if (/android/i.test(ua)) {
    return 'Mobile Device (Android)';
  } else if (/linux/i.test(ua)) {
    return 'Linux computer';
  }
  return 'Web Browser';
}

const PRIVATE_IP = /^(::1$|::ffff:|f[cd]|fe80|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i;

/** Best-effort city and ISP for the approval prompt. */
async function lookUpLocation(clientIp: string): Promise<{ location?: string; isp?: string }> {
  try {
    // For a private address the service would answer with this server's own city
    if (!isIP(clientIp) || PRIVATE_IP.test(clientIp)) return {};
    const { data } = await axios.get(`http://ip-api.com/json/${clientIp}`, { timeout: 3000 });
    if (data?.status !== 'success') return {};
    return {
      location: data.city && data.regionName ? `${data.city}, ${data.regionName}` : undefined,
      isp: data.isp || undefined,
    };
  } catch (geoErr: any) {
    console.error('[GeoLocation] Failed to fetch IP data:', geoErr.message);
    return {};
  }
}

export async function syncUser(req: any, res: any, next: any): Promise<void> {
  try {
    const { id, email } = req.user;
    const fingerprint = getDeviceFingerprint(req);

    if (!fingerprint) {
      res.status(400).json({ error: 'zero_trust_error', message: 'x-device-uuid header is required for zero-trust authorization.' });
      return;
    }

    const { 
      name, 
      avatarUrl, 
      githubAccessToken, 
      githubRefreshToken,
      githubTokenExpiry,
      githubId 
    } = req.body as {
      name?: string;
      avatarUrl?: string;
      githubAccessToken?: string;
      githubRefreshToken?: string;
      githubTokenExpiry?: number | string | Date;
      githubId?: string;
    };

    // ─── Zero-Trust Device Authorization Check ───
    const { data: devices, error: deviceError } = await supabaseAdmin
      .from('user_devices')
      .select('device_fingerprint, device_name, status')
      .eq('user_uuid', id);

    if (deviceError) throw deviceError;

    const device = devices.find((d: any) => d.device_fingerprint === fingerprint);
    // Render puts Cloudflare in front of the API, and Cloudflare sets this header itself.
    // shortcut: anywhere without Cloudflare a caller could fake it, switch to `trust proxy` if the API moves.
    const clientIp = String(req.headers['cf-connecting-ip'] || req.ip || req.socket.remoteAddress || 'Unknown IP');

    if (device?.status === 'DENIED') {
      res.status(403).json({ error: 'device_denied', message: 'Access from this device has been explicitly denied.' });
      return;
    }

    const isApproved = device?.status === 'APPROVED';
    const deviceName = device?.device_name || getDeviceNameFromUA(req.headers['user-agent'] || '');

    const { error: upsertError } = await supabaseAdmin
      .from('user_devices')
      .upsert({
        user_uuid: id,
        device_fingerprint: fingerprint,
        device_name: deviceName,
        status: isApproved ? 'APPROVED' : 'PENDING',
        last_ip: clientIp,
        last_login: new Date()
      }, { onConflict: 'user_uuid,device_fingerprint' });

    if (upsertError) throw upsertError;

    if (!isApproved && !isDeviceApprovalPaused()) {
      if (!devices.some((d: any) => d.status === 'APPROVED')) {
        // The user's first device: nothing can approve it, so they set it up themselves
        res.status(202).json({ error: 'device_setup_required' });
        return;
      }

      const redis = await getRedisClient();
      if (redis) {
        await redis.publish(
          `device_approvals:${id}`,
          JSON.stringify({
            event: 'login_request',
            device_fingerprint: fingerprint,
            device_name: deviceName,
            last_ip: clientIp,
            ...(await lookUpLocation(clientIp))
          })
        );
      }
      res.status(202).json({ error: 'device_pending_approval' });
      return;
    }

    // Check if user is new BEFORE upsert
    const { data: existingProfile } = await supabaseAdmin
        .from('user_profiles')
        .select('id')
        .eq('id', id)
        .single();
    
    const isNewUser = !existingProfile;

    // 1. Sync User Profile
    const { error: profileError } = await supabaseAdmin
        .from('user_profiles')
        .upsert({
            id: id,
            email: email,
            display_name: name || email.split('@')[0],
            avatar_url: avatarUrl || '',
        });

    if (profileError && !isMissingNetHttpPostError(profileError)) {
      throw profileError;
    }

    const profileDegradedByMissingNet = Boolean(profileError && isMissingNetHttpPostError(profileError));
    if (profileDegradedByMissingNet) {
      console.warn('[Auth] user_profiles upsert skipped due to missing net.http_post extension.');
    }

    let vaultDegradedByMissingNet = false;

    // 2. Sync GitHub Vault if tokens are provided
    if (githubAccessToken) {
        const { iv, content: encryptedAccess } = encrypt(githubAccessToken);

        const { error: vaultError } = await supabaseAdmin
            .from('github_vault')
            .upsert({
                user_id: id,
                github_id: githubId,
                encrypted_access_token: encryptedAccess,
                encrypted_refresh_token: githubRefreshToken ? encryptWithIv(githubRefreshToken, iv).content : null,
                iv,
                token_expiry: githubTokenExpiry ? new Date(githubTokenExpiry) : undefined,
            });

        if (vaultError && !isMissingNetHttpPostError(vaultError)) {
          throw vaultError;
        }

        if (vaultError && isMissingNetHttpPostError(vaultError)) {
          vaultDegradedByMissingNet = true;
          console.warn('[Auth] github_vault upsert skipped due to missing net.http_post extension.');
        }
        await cacheDelPattern(userGhCachePattern(id));
    }

    const degradedByMissingNet = profileDegradedByMissingNet || vaultDegradedByMissingNet;

    // 3. Pre-fetch hosting statuses in the background if Redis is available
    prefetchHostingStatuses(id).catch(err => {
        console.error('[Auth] Background pre-fetch failed:', err.message);
    });

    res.json({
      message: degradedByMissingNet
        ? 'Profile sync completed in degraded mode'
        : 'Profile synced successfully',
      isNewUser,
      degradedByMissingNet,
      uid: id,
    });
  } catch (error) {
    next(error);
  }
}

export async function disconnectGitHub(req: any, res: any, next: any): Promise<void> {
  try {
    const ownerId = req.user.id;
    const { error } = await supabaseAdmin
        .from('github_vault')
        .delete()
        .eq('user_id', ownerId);

    if (error) throw error;
    await cacheDelPattern(userGhCachePattern(ownerId));

    res.json({ message: 'GitHub connection removed successfully' });
  } catch (error) {
    next(error);
  }
}
