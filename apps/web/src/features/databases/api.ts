import apiClient from '@/lib/apiClient';
import type { CreateConnectionBody } from '@servx/types';
import type {
  ConnectionListItem,
  ConnectionResponse,
  DbInfo,
  DatabaseType,
} from './types';

export async function getConnections(): Promise<ConnectionListItem[]> {
  const res = await apiClient.get('/connections');
  return res.data;
}

export async function addConnection(payload: CreateConnectionBody): Promise<ConnectionResponse> {
  const res = await apiClient.post('/connections', payload);
  return res.data;
}

export async function deleteConnection(id: string): Promise<void> {
  await apiClient.delete(`/connections/${id}`);
}

export async function exploreDatabases(connectionId: string): Promise<{ databases: DbInfo[] }> {
  const res = await apiClient.get(`/db/explore/databases?connectionId=${connectionId}`);
  return res.data;
}

export async function exploreCollections(
  connectionId: string,
  dbName: string,
): Promise<{ collections: string[] }> {
  const res = await apiClient.get(
    `/db/explore/collections?connectionId=${connectionId}&dbName=${encodeURIComponent(dbName)}`,
  );
  return res.data;
}

export async function exploreDocuments(
  connectionId: string,
  dbName: string,
  collectionName: string,
): Promise<{ documents: unknown[] }> {
  const res = await apiClient.post('/db/explore/documents', {
    connectionId,
    dbName,
    collectionName,
  });
  return res.data;
}

export async function testConnection(payload: { connectionId?: string; provider?: DatabaseType; config?: any }): Promise<{ ok: boolean; latencyMs?: number; message?: string }> {
  const res = await apiClient.post('/db/test-connection', payload);
  return res.data;
}

export async function getStats(connectionId: string): Promise<{ stats: any }> {
  const res = await apiClient.get(`/db/stats?connectionId=${connectionId}`);
  return res.data;
}
