import apiClient from '@/lib/apiClient';
import type {
  ConnectHostingBody,
  ConnectionListItem,
  ConnectionResponse,
  HostingEnvVariable,
  HostingStatusResponse,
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
): Promise<HostingEnvVariable[]> {
  const res = await apiClient.get<{ variables: HostingEnvVariable[] }>(
    `/connections/hosting/${encodeURIComponent(provider)}/env/${encodeURIComponent(serviceId)}`,
    { params: { connectionId } },
  );
  return res.data.variables ?? [];
}

/**
 * Fetches the unified historical failure log across all providers.
 * PHASE 2: Data Binding for Critical Failures column.
 */
export async function getGlobalFailureHistory(): Promise<{ history: any[] }> {
  const res = await apiClient.get<{ history: any[] }>('/hosting/failures/history');
  return res.data;
}
