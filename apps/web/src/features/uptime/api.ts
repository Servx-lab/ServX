import apiClient from '@/lib/apiClient';

/** One hour or day of checks. */
export interface Slot {
  at: string;
  checks: number;
  failures: number;
}

export interface HourSlot extends Slot {
  /** On average, of the checks that worked. */
  ms: number | null;
  slowest: number;
}

export interface Monitor {
  id: string;
  url: string;
  name: string;
  expectStatus: number | null;
  expectText: string | null;
  enabled: boolean;
  state: 'waiting' | 'up' | 'down';
  /** The last check said something else than the state, and is being repeated. */
  unsure: boolean;
  since: string | null;
  checkedAt: string | null;
  answerMs: number | null;
  status: number | null;
  reason: string | null;
  certExpires: string | null;
  hours: HourSlot[];
  days: Slot[];
}

export interface UptimeEvent {
  id: string;
  monitorId: string;
  name: string;
  kind: 'down' | 'certificate';
  startedAt: string;
  endedAt: string | null;
  endedHow: 'fixed' | 'stopped' | null;
  reason: string;
  deployment: { name: string; at: string; sha?: string | null; message?: string | null; url?: string | null; provider?: string; connectionId?: string; serviceId?: string } | null;
}

export interface Uptime {
  monitors: Monitor[];
  events: UptimeEvent[];
  limit: number;
}

export interface Suggestion {
  url: string;
  name: string;
  from: string;
}

/** What can be chosen for an address. */
export interface MonitorInput {
  url?: string;
  name?: string;
  expectStatus?: number | null;
  expectText?: string | null;
  enabled?: boolean;
}

export const getUptime = async (): Promise<Uptime> => (await apiClient.get('/uptime')).data;
export const getSuggestions = async (): Promise<Suggestion[]> => (await apiClient.get('/uptime/suggestions')).data.suggestions;
export const addMonitor = async (input: MonitorInput): Promise<Monitor> => (await apiClient.post('/uptime', input)).data.monitor;
export const updateMonitor = async ({ id, ...input }: MonitorInput & { id: string }): Promise<Monitor> => (await apiClient.patch(`/uptime/${id}`, input)).data.monitor;
export const removeMonitor = async (id: string): Promise<void> => void (await apiClient.delete(`/uptime/${id}`));
