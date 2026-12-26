import apiClient from '@/lib/apiClient';
import { supabase } from '@/lib/supabase';
import { SyncUserPayload } from './types';

export const syncUser = async (payload: SyncUserPayload, accessToken: string): Promise<{ message: string; userId: string; error?: string }> => {
  const res = await apiClient.post('/auth/sync', payload, { retryWhenAwake: true, accessToken });
  return res.data;
};

export const setMainDevice = async (device_fingerprint: string): Promise<void> => {
  await apiClient.post('/devices/set-main', { device_fingerprint });
};

/**
 * Makes this device the main one when the old main device is lost. The API allows it only in a
 * session opened from an emailed link, so a stolen password is not enough: without one, send the link.
 */
export const claimMainDevice = async (device_fingerprint: string, email: string): Promise<'done' | 'email_sent'> => {
  try {
    await setMainDevice(device_fingerprint);
    return 'done';
  } catch (err: any) {
    if (err.response?.data?.error !== 'email_confirmation_required') throw err;
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false, emailRedirectTo: `${window.location.origin}/dashboard` },
    });
    if (error) throw error;
    return 'email_sent';
  }
};
