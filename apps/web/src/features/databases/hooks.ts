import { useState, useEffect, useCallback } from 'react';
import { useToast } from '@/hooks/use-toast';
import type { ConnectionListItem, DbInfo } from './types';
import {
  getConnections,
  deleteConnection as apiDeleteConnection,
  exploreDatabases,
  exploreCollections,
  exploreDocuments,
} from './api';

/** Fetches all user connections on mount and exposes a `refetch` callback. */
export function useConnections() {
  const [connections, setConnections] = useState<ConnectionListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const refetch = useCallback(async () => {
    setLoading(true);
    try {
      setConnections(await getConnections());
      setFailed(false);
    } catch (err) {
      console.error('Failed to fetch connections', err);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refetch();
  }, [refetch]);

  return { connections, loading, failed, refetch };
}

/** Returns a function that deletes a connection by id, with toast feedback. */
export function useDeleteConnection(onSuccess: () => void) {
  const [isDeleting, setIsDeleting] = useState(false);
  const { toast } = useToast();

  const handleDelete = useCallback(
    async (id: string) => {
      setIsDeleting(true);
      try {
        await apiDeleteConnection(id);
        toast({ title: 'Connection Deleted', description: 'The database connection has been removed.' });
        onSuccess();
      } catch {
        toast({ title: 'Error', description: 'Failed to delete connection.', variant: 'destructive' });
      } finally {
        setIsDeleting(false);
      }
    },
    [onSuccess, toast],
  );

  return { deleteConnection: handleDelete, isDeleting };
}

/** Fetches MongoDB databases whenever `connectionId` is non-null. */
export function useExploreDatabases(connectionId: string | null) {
  const [databases, setDatabases] = useState<DbInfo[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!connectionId) {
      setDatabases([]);
      return;
    }
    setLoading(true);
    setDatabases([]);
    exploreDatabases(connectionId)
      .then((res) => setDatabases(res.databases))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [connectionId]);

  return { databases, loading };
}

/** Fetches collections for a given database whenever both args are non-null. */
export function useExploreCollections(connectionId: string | null, dbName: string | null) {
  const [collections, setCollections] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!connectionId || !dbName) {
      setCollections([]);
      return;
    }
    setLoading(true);
    setCollections([]);
    exploreCollections(connectionId, dbName)
      .then((res) => setCollections(res.collections))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [connectionId, dbName]);

  return { collections, loading };
}

/** Fetches documents for a given collection whenever all three args are non-null. */
export function useExploreDocuments(
  connectionId: string | null,
  dbName: string | null,
  collection: string | null,
) {
  const [documents, setDocuments] = useState<unknown[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!connectionId || !dbName || !collection) {
      setDocuments([]);
      return;
    }
    setLoading(true);
    setDocuments([]);
    exploreDocuments(connectionId, dbName, collection)
      .then((res) => setDocuments(res.documents))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [connectionId, dbName, collection]);

  return { documents, loading };
}
