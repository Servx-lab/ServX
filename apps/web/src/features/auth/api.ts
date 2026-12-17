import apiClient from '@/lib/apiClient';
import { SyncUserPayload } from './types';

export const syncUser = async (payload: SyncUserPayload): Promise<{ message: string; userId: string; error?: string }> => {
  const res = await apiClient.post('/auth/sync', payload);
  return res.data;
};

export const setMainDevice = async (device_fingerprint: string): Promise<void> => {
  await apiClient.post('/devices/set-main', { device_fingerprint });
};
