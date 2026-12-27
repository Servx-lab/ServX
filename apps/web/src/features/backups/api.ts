import apiClient from '@/lib/apiClient';

export type StoreKind = 's3' | 'r2' | 'b2' | 'other';

export interface Store {
  id: string;
  kind: StoreKind;
  name: string;
  endpoint: string | null;
  region: string;
  bucket: string;
  /** The last characters of the access key. */
  hint: string;
  canRead: boolean;
  canRemove: boolean;
}

export interface Run {
  id: string;
  state: 'running' | 'ok' | 'failed' | 'stopped';
  phase: 'copy' | 'test';
  startedAt: string;
  endedAt: string | null;
  bytes: number;
  tables: number | null;
  rows: number | null;
  test: 'passed' | 'broken' | 'untested' | null;
  note: string | null;
  key: string;
  deleted: boolean;
}

export interface Schedule {
  every: 'day' | 'week';
  /** 0 is Sunday. */
  weekday: number;
  hour: number;
  timeZone: string;
  keep: number;
}

export interface Plan extends Schedule {
  id: string;
  connectionId: string;
  storeId: string;
  paused: boolean;
  nextAt: string;
  waiting: boolean;
  running: boolean;
  /** The newest first. */
  runs: Run[];
}

export interface Backups {
  stores: Store[];
  plans: Plan[];
  /** The databases that can be backed up. */
  databases: { id: string; name: string; provider: string }[];
  limits: { plans: number; gigabytes: number };
}

export interface Keys {
  accessKeyId: string;
  secretAccessKey: string;
}

export type StoreInput = Keys & { kind: StoreKind; endpoint?: string; region?: string; bucket: string };
export type PlanInput = Schedule & { connectionId: string; storeId: string };
export type PlanChange = { id: string } & Partial<Schedule & { paused: boolean }>;

export const getBackups = async (): Promise<Backups> => (await apiClient.get('/backups')).data;
export const addStore = async (input: StoreInput): Promise<Store> => (await apiClient.post('/backups/stores', input)).data.store;
export const changeKeys = async ({ id, ...keys }: Keys & { id: string }): Promise<Store> => (await apiClient.put(`/backups/stores/${id}/keys`, keys)).data.store;
export const removeStore = async (id: string): Promise<void> => void (await apiClient.delete(`/backups/stores/${id}`));
export const addPlan = async (input: PlanInput): Promise<Plan> => (await apiClient.post('/backups/plans', input)).data.plan;
export const changePlan = async ({ id, ...change }: PlanChange): Promise<void> => void (await apiClient.patch(`/backups/plans/${id}`, change));
export const backUpNow = async (id: string): Promise<void> => void (await apiClient.post(`/backups/plans/${id}/run`));
export const removePlan = async (id: string): Promise<void> => void (await apiClient.delete(`/backups/plans/${id}`));
/** An address at the storage itself that works for five minutes. */
export const linkToRun = async (id: string): Promise<string> => (await apiClient.post(`/backups/runs/${id}/link`)).data.url;
