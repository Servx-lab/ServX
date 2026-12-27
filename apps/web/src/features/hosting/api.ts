import apiClient from '@/lib/apiClient';
import type {
  ConnectHostingBody,
  ConnectionListItem,
  ConnectionResponse,
  HostingStatusResponse,
  HostingVariables,
  HostingVersions,
  RollbackProgress,
  SettingsComparison,
  SettingsPlace,
  SettingsPlaceInfo,
} from './types';

export async function getHostingStatus(provider: string): Promise<HostingStatusResponse> {
  const res = await apiClient.get<HostingStatusResponse>(
    `/connections/hosting/${provider}/status`,
  );
  return res.data;
}

export async function connectHostingProvider(
  provider: string,
  body: ConnectHostingBody,
): Promise<ConnectionResponse> {
  const res = await apiClient.post<ConnectionResponse>(
    `/connections/hosting/${provider}`,
    body,
  );
  return res.data;
}

export async function getConnections(): Promise<ConnectionListItem[]> {
  const res = await apiClient.get<ConnectionListItem[]>('/connections');
  return res.data;
}

/** What happened while a deployment was built and started. */
export async function getDeploymentLogs(provider: string, deploymentId: string, serviceId: string, connectionId: string): Promise<string[]> {
  const res = await apiClient.get<{ logs: string[] }>(
    `/connections/hosting/${provider}/deployments/${encodeURIComponent(deploymentId)}/logs`,
    { params: { serviceId, connectionId } },
  );
  return res.data.logs ?? [];
}

/** Environment variables of one service, read with the stored key of the account. */
export async function fetchHostingEnvVariables(
  provider: string,
  serviceId: string,
  connectionId: string,
): Promise<HostingVariables> {
  const res = await apiClient.get<HostingVariables>(
    `/connections/hosting/${encodeURIComponent(provider)}/env/${encodeURIComponent(serviceId)}`,
    { params: { connectionId } },
  );
  return { ...res.data, variables: res.data.variables ?? [] };
}

/** Every service of the user's own accounts whose variables can be compared. */
export async function getSettingsPlaces(): Promise<{ places: SettingsPlaceInfo[]; unread: string[] }> {
  return (await apiClient.get('/hosting/settings/places')).data;
}

const pick = ({ provider, connectionId, serviceId, environment }: SettingsPlace): SettingsPlace => ({ provider, connectionId, serviceId, environment });

/** Which variables are missing or different. The answer holds no values. */
export async function compareSettings(left: SettingsPlace, right: SettingsPlace): Promise<SettingsComparison> {
  return (await apiClient.post('/hosting/settings/compare', { left: pick(left), right: pick(right) })).data;
}

/**
 * Fetches the unified historical failure log across all providers.
 * PHASE 2: Data Binding for Critical Failures column.
 */
export async function getGlobalFailureHistory(): Promise<{ history: any[] }> {
  const res = await apiClient.get<{ history: any[] }>('/hosting/failures/history');
  return res.data;
}

/** One service of a connected account. */
export interface ServiceRef {
  connectionId: string;
  serviceId: string;
  name: string;
}

export async function getVersions({ connectionId, serviceId }: ServiceRef): Promise<HostingVersions> {
  return (await apiClient.get(`/hosting/${connectionId}/versions`, { params: { serviceId } })).data;
}

/** Puts a version online again. The answer is what `getRollback` needs to follow it. */
export async function startRollback({ connectionId, ...body }: ServiceRef & { versionId: string }): Promise<string> {
  return (await apiClient.post(`/hosting/${connectionId}/rollback`, body)).data.ref;
}

export async function getRollback({ connectionId, serviceId }: ServiceRef, versionId: string, ref: string): Promise<RollbackProgress> {
  return (await apiClient.get(`/hosting/${connectionId}/rollback`, { params: { serviceId, versionId, ref } })).data;
}
