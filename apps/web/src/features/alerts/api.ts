import apiClient from '@/lib/apiClient';

export type Kind = 'slack' | 'discord' | 'telegram' | 'webhook';

export interface AlertChannel {
  id: string;
  kind: Kind;
  name: string;
  /** The end of the address, or the name of the bot. The address itself stays on the server. */
  hint: string;
  tellFixed: boolean;
  tellPreviews: boolean;
  enabled: boolean;
  error: string | null;
  lastSentAt: string | null;
}

export interface NewChannel {
  kind: Kind;
  name?: string;
  url?: string;
  token?: string;
  chat?: string;
}

// Connecting and testing wait for Slack, Discord or Telegram
const SLOW = { timeout: 45_000 };

export const getChannels = async (): Promise<AlertChannel[]> => (await apiClient.get('/alerts')).data.channels;
export const addChannel = async (channel: NewChannel): Promise<AlertChannel> => (await apiClient.post('/alerts', channel, SLOW)).data.channel;
export const updateChannel = async ({ id, ...change }: Partial<AlertChannel> & { id: string }): Promise<AlertChannel> =>
  (await apiClient.patch(`/alerts/${id}`, change)).data.channel;
export const testChannel = async (id: string): Promise<AlertChannel> => (await apiClient.post(`/alerts/${id}/test`, undefined, SLOW)).data.channel;
export const removeChannel = async (id: string): Promise<void> => void (await apiClient.delete(`/alerts/${id}`));
