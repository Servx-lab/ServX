import apiClient from '@/lib/apiClient';
import type { Incident, WatchStatus } from './types';

export const getIncidents = async (): Promise<Incident[]> => (await apiClient.get('/automedic/incidents')).data.incidents;

export const getWatchStatus = async (): Promise<WatchStatus> => (await apiClient.get('/automedic/status')).data;

/** Looks for failures now. Can take as long as GitHub and the hosting accounts need to answer. */
export const checkNow = async (): Promise<Incident[]> => (await apiClient.post('/automedic/check', undefined, { timeout: 60_000 })).data.incidents;

export const setIncidentStatus = async ({ id, status }: Pick<Incident, 'id' | 'status'>): Promise<Incident> =>
  (await apiClient.patch(`/automedic/incidents/${encodeURIComponent(id)}`, { status })).data.incident;

export const readLogAgain = async (id: string): Promise<Incident> =>
  (await apiClient.post(`/automedic/incidents/${encodeURIComponent(id)}/read`, undefined, { timeout: 60_000 })).data.incident;
