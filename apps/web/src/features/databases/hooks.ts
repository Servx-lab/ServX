import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import type { ConnectionListItem, RowQuery } from './types';
import { getCheckup, getConnections, getDatabases, getRows, getStats, getTables } from './api';

const NONE: ConnectionListItem[] = [];

/** All connections of the user: one request, shared by the sidebar, the dashboard and the hosting pages. */
export function useConnections() {
  const { user } = useAuth();
  const { data = NONE, isPending, isFetching, isError, refetch } = useQuery({
    queryKey: ['connections', user?.id],
    queryFn: getConnections,
    enabled: !!user,
  });

  return { connections: data, loading: isPending, fetching: isFetching, failed: isError, refetch };
}

// Every key holds all that was asked for, so an answer that comes late never shows under a newer selection.
// No second try by itself: the database already answered, and the user can ask again.

export const useDatabases = (connectionId: string) =>
  useQuery({
    queryKey: ['db', connectionId, 'databases'],
    queryFn: ({ signal }) => getDatabases(connectionId, signal),
    retry: false,
  });

export const useTables = (connectionId: string, dbName: string | null, search: string) =>
  useQuery({
    queryKey: ['db', connectionId, 'tables', dbName, search],
    queryFn: ({ signal }) => getTables(connectionId, dbName!, search, signal),
    enabled: dbName !== null,
    // While a search runs, the list of the same database stays
    placeholderData: (previous, query) => (query?.queryKey[3] === dbName && query?.queryKey[1] === connectionId ? previous : undefined),
    retry: false,
  });

/** Use it in a component that is mounted anew for every table: it shows the old page while the next one loads. */
export const useRows = (connectionId: string, dbName: string, table: string, query: RowQuery) =>
  useQuery({
    queryKey: ['db', connectionId, 'rows', dbName, table, query],
    queryFn: ({ signal }) => getRows(connectionId, dbName, table, query, signal),
    placeholderData: keepPreviousData,
    // Rows change all the time: opening a table again reads it again
    staleTime: 0,
    retry: false,
  });

export const useStats = (connectionId: string) =>
  useQuery({
    queryKey: ['db', connectionId, 'stats'],
    queryFn: ({ signal }) => getStats(connectionId, signal),
    // Each refresh opens a connection to the user's database; none while the tab is in the background
    refetchInterval: 60_000,
    retry: false,
  });

export const useCheckup = (connectionId: string, dbName: string) =>
  useQuery({
    queryKey: ['db', connectionId, 'checkup', dbName],
    queryFn: ({ signal }) => getCheckup(connectionId, dbName, signal),
    // Asked again only when the user wants it
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });

/** The reason the server gave, written for the user. */
export const reason = (err: unknown): string =>
  (err as { response?: { data?: { message?: string } } } | null)?.response?.data?.message || 'The ServX server did not answer. Try again in a moment.';
