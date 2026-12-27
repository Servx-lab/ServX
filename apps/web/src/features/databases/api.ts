import apiClient from '@/lib/apiClient';
import type { UserConnectionProvider } from '@servx/types';
import type { CheckupResult, ConnectionListItem, DbInfo, DbStats, RowPage, RowQuery, TableList, TestResult } from './types';

export async function getConnections(): Promise<ConnectionListItem[]> {
  return (await apiClient.get('/connections')).data;
}

export async function saveConnection(payload: { name: string; provider: UserConnectionProvider; config: Record<string, string> }): Promise<void> {
  await apiClient.post('/connections', payload);
}

export async function deleteConnection(id: string): Promise<void> {
  await apiClient.delete(`/connections/${id}`);
}

export async function getDatabases(connectionId: string, signal?: AbortSignal): Promise<DbInfo[]> {
  return (await apiClient.get('/db/explore/databases', { params: { connectionId }, signal })).data.databases;
}

export async function getTables(connectionId: string, dbName: string, search: string, signal?: AbortSignal): Promise<TableList> {
  const { data } = await apiClient.get('/db/explore/collections', { params: { connectionId, dbName, search: search || undefined }, signal });
  return { tables: data.collections, truncated: Boolean(data.truncated) };
}

export async function getRows(connectionId: string, dbName: string, table: string, query: RowQuery, signal?: AbortSignal): Promise<RowPage> {
  const { data } = await apiClient.post(
    '/db/explore/documents',
    { connectionId, dbName, collectionName: table, ...query },
    // It only reads, so sending it again after the server woke up is harmless
    { signal, retryWhenAwake: true },
  );
  const { documents, ...page } = data;
  return { rows: documents, ...page };
}

export async function getStats(connectionId: string, signal?: AbortSignal): Promise<DbStats> {
  return (await apiClient.get('/db/stats', { params: { connectionId }, signal })).data.stats;
}

export async function getCheckup(connectionId: string, dbName: string, signal?: AbortSignal): Promise<CheckupResult> {
  return (await apiClient.get('/db/checkup', { params: { connectionId, dbName }, signal })).data;
}

export async function testConnection(payload: { provider: UserConnectionProvider; config: Record<string, string> }): Promise<TestResult> {
  return (await apiClient.post('/db/test-connection', payload, { retryWhenAwake: true })).data;
}
