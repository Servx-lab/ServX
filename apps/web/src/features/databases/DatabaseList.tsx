import { useState, useMemo, useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { DatabaseType } from './types';
import { isHostingProvider } from '@/features/hosting/providers';
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogDescription } from "@/components/ui/dialog";
import { 
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Plus, Database, RefreshCw, Table as TableIcon, Loader2, Trash2, AlertTriangle, HardDrive } from 'lucide-react';
import { useToast } from "@/hooks/use-toast";
import AddDatabaseForm from './AddDatabaseForm';
import { DatabaseLogo } from './DatabaseLogo';
import DataGrid from './DataGrid';
import { StatsPanel } from './StatsPanel';
import apiClient from '@/lib/apiClient';
import { EmptySheet, Panel } from '@/components/drawing';
import { cn } from '@/lib/utils';

interface DatabaseControllerProps {
    initialSource?: DatabaseType;
}

/** Databases every server has; skipped when choosing one to open first */
const SYSTEM_DATABASES = new Set(["admin", "config", "local", "postgres", "template0", "template1", "information_schema", "mysql", "performance_schema", "sys"]);

export const DatabaseController = ({ initialSource }: DatabaseControllerProps) => {
  const [selectedSource, setSelectedSource] = useState<string | null>(initialSource || null);
  const [selectedProvider, setSelectedProvider] = useState<string | null>(null);
  
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [connections, setConnections] = useState<any[]>([]);
  const [loadingConnections, setLoadingConnections] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const queryClient = useQueryClient();

  // Explorer State
  const [databases, setDatabases] = useState<{name: string; sizeOnDisk: number}[]>([]);
  const [selectedDatabase, setSelectedDatabase] = useState<string | null>(null);
  const [collections, setCollections] = useState<{name: string; type: string; rowCount?: number}[]>([]);
  const [selectedCollection, setSelectedCollection] = useState<string | null>(null);
  const [explorerDocuments, setExplorerDocuments] = useState<any[]>([]);
  
  const [loadingDatabases, setLoadingDatabases] = useState(false);
  const [loadingCollections, setLoadingCollections] = useState(false);
  const [loadingDocuments, setLoadingDocuments] = useState(false);

  // Delete Connection State
  const [deleteTarget, setDeleteTarget] = useState<any>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const { toast } = useToast();

  const initiateDelete = (e: React.MouseEvent, option: any) => {
      e.stopPropagation(); 
      setDeleteTarget(option);
      setConfirmDelete(false);
  };

  const executeDelete = async () => {
      if (!deleteTarget || !confirmDelete) return;
      setIsDeleting(true);
      try {
          await apiClient.delete(`/connections/${deleteTarget.id}`);
          toast({ title: "Connection Deleted" });
          refreshConnections();
          if (selectedSource === deleteTarget.id) {
              setSelectedSource(null);
          }
          setDeleteTarget(null);
      } catch (err) {
          toast({ title: "Error", description: "Failed to delete connection.", variant: "destructive" });
      } finally {
          setIsDeleting(false);
      }
  };

  const loadDatabases = async (connectionId: string) => {
      setLoadingDatabases(true);
      setDatabases([]);
      setSelectedDatabase(null);
      setCollections([]); 
      setSelectedCollection(null);
      setExplorerDocuments([]);

      try {
        const res = await apiClient.get(`/db/explore/databases?connectionId=${connectionId}`);
        const dbs: { name: string; sizeOnDisk: number }[] = res.data.databases || [];
        setDatabases(dbs);
        // Open the first database of your own instead of a prompt
        const first = dbs.find((d) => !SYSTEM_DATABASES.has(d.name));
        if (first) handleDatabaseSelect(first.name, connectionId);
      } catch(err: any) {
          toast({ title: "Error", description: err.response?.data?.message || "Failed to explore databases.", variant: "destructive" });
      } finally {
          setLoadingDatabases(false);
      }
  };

  const handleSourceSelect = async (option: any) => {
      setSelectedSource(option.id);
      setSelectedProvider(option.provider);
      loadDatabases(option.id);
  };

  // State still holds the previous connection while a new one loads, so a caller can pass it
  const handleDatabaseSelect = async (dbName: string, connectionId: string | null = selectedSource) => {
      setSelectedDatabase(dbName);
      setCollections([]);
      setSelectedCollection(null);
      setExplorerDocuments([]);
      setLoadingCollections(true);
      try {
          const res = await apiClient.get(`/db/explore/collections?connectionId=${connectionId}&dbName=${encodeURIComponent(dbName)}`);
          // Adapters return an array of objects or strings, map to object here
          const normalized = (res.data.collections || []).map((c: any) => 
            typeof c === 'string' ? { name: c, type: 'table' } : c
          );
          setCollections(normalized);
      } catch(err: any) {
          toast({ title: "Error", description: err.response?.data?.message || "Failed to list collections.", variant: "destructive" });
      } finally {
          setLoadingCollections(false);
      }
  };

  const handleCollectionSelect = async (colName: string) => {
      if (!selectedSource || !selectedDatabase) return;
      
      setSelectedCollection(colName);
      setExplorerDocuments([]);
      setLoadingDocuments(true);
      try {
          const res = await apiClient.post(`/db/explore/documents`, { 
              connectionId: selectedSource,
              dbName: selectedDatabase, 
              collectionName: colName 
          });
          setExplorerDocuments(res.data.documents || []);
      } catch(err: any) {
          toast({ title: "Error", description: err.response?.data?.message || "Failed to query rows.", variant: "destructive" });
      } finally {
          setLoadingDocuments(false);
      }
  };

  const fetchConnections = async () => {
    try {
        setLoadingConnections(true);
        const res = await apiClient.get('/connections');
        setConnections(res.data);
        setLoadFailed(false);
    } catch (err) {
        setLoadFailed(true);
        console.error("Failed to fetch connections", err);
    } finally {
        setLoadingConnections(false);
    }
  };

  useEffect(() => {
    fetchConnections();
  }, []);

  // The sidebar and the dashboard list the same connections
  const refreshConnections = () => {
      fetchConnections();
      queryClient.invalidateQueries({ queryKey: ['connections'] });
  };

  const handleConnectionAdded = () => {
      setIsAddDialogOpen(false);
      refreshConnections();
  };

  const connectionOptions = useMemo(() => {
      const options: { id: string, label: string, provider: string, shared?: boolean }[] = [];

      connections
          .filter(conn => !isHostingProvider(conn.provider))
          .forEach(conn => {
              options.push({ 
                  id: conn._id, 
                  label: conn.name, 
                  provider: conn.provider,
                  shared: conn.shared,
              });
          });

      return options;
  }, [connections]);

  // Open the first connection instead of an empty explorer; only once, so a cleared selection stays cleared
  const autoPicked = useRef(false);
  useEffect(() => {
      if (autoPicked.current || selectedSource || connectionOptions.length === 0) return;
      autoPicked.current = true;
      handleSourceSelect(connectionOptions[0]);
  }, [connectionOptions, selectedSource]);


  return (
    <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[16rem_minmax(0,1fr)]">
      {/* Connections */}
      <Panel
        title="Connections"
        bodyClassName="p-0"
        actions={
          <>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-muted-foreground"
              onClick={refreshConnections}
              disabled={loadingConnections}
              aria-label="Refresh connections"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', loadingConnections && 'animate-spin')} />
            </Button>
            <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
                <DialogTrigger asChild>
                    <Button variant="default" size="sm" aria-label="Add Connection">
                        <Plus />
                        Add
                    </Button>
                </DialogTrigger>
                <DialogContent className="sm:max-w-[500px] max-h-[85vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>Connect New Database</DialogTitle>
                        <DialogDescription>
                            Enter connection details to add a new database source.
                        </DialogDescription>
                    </DialogHeader>
                    <AddDatabaseForm onSuccess={handleConnectionAdded} />
                </DialogContent>
            </Dialog>
          </>
        }
      >
        {loadFailed && connectionOptions.length === 0 ? (
          <div className="p-4">
            <EmptySheet
              icon={AlertTriangle}
              title="Could not load your connections"
              action={<Button variant="outline" size="sm" onClick={fetchConnections} disabled={loadingConnections}>Try again</Button>}
            >
              Your saved connections are safe. The server did not answer.
            </EmptySheet>
          </div>
        ) : connectionOptions.length === 0 && !loadingConnections ? (
          <div className="p-4">
            <EmptySheet icon={Database} title="No databases connected">
              Add a connection to explore its schemas and rows here.
            </EmptySheet>
          </div>
        ) : (
          <ul>
            {connectionOptions.map((option) => {
              const active = selectedSource === option.id;
              return (
                <li
                  key={option.id}
                  className={cn(
                    'group/item flex items-center border-b border-l-2 transition-colors duration-150 last:border-b-0',
                    active ? 'border-l-foreground bg-accent' : 'border-l-transparent hover:bg-accent/60',
                  )}
                >
                  <button
                    type="button"
                    aria-pressed={active}
                    className="flex min-w-0 flex-1 items-center gap-3 px-4 py-2.5 text-left"
                    onClick={() => handleSourceSelect(option)}
                  >
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-sm border bg-background">
                      <DatabaseLogo type={option.provider} className="h-4 w-4" />
                    </span>
                    <span className="min-w-0">
                      <span className={cn('block truncate text-sm', active ? 'font-semibold' : 'text-muted-foreground group-hover/item:text-foreground')}>{option.label}</span>
                      <span className="block truncate font-mono text-[11px] text-muted-foreground">{option.provider}</span>
                    </span>
                  </button>

                  {option.shared ? (
                    <span className="label-caps shrink-0 pr-3 text-muted-foreground" title="A team owner shared this database with you">
                      Shared
                    </span>
                  ) : (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="mr-2 h-7 w-7 shrink-0 text-muted-foreground hover:bg-redline/10 hover:text-redline focus-visible:opacity-100 md:opacity-0 md:group-hover/item:opacity-100"
                      onClick={(e) => initiateDelete(e, option)}
                      aria-label={`Delete connection ${option.label}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      {/* Explorer */}
      <Panel bodyClassName="p-0" className="min-w-0">
         {selectedSource ? (
             <>
                 {/* Stats Panel */}
                 <StatsPanel key={selectedSource} connectionId={selectedSource} />
                 
                 {/* Database Selection Bar */}
                 <div className="flex items-center gap-2 overflow-x-auto border-b px-4 py-2.5">
                     <span className="label-caps flex shrink-0 items-center gap-1.5 text-muted-foreground">
                        <HardDrive className="h-3 w-3" /> Databases
                        {loadingDatabases && <Loader2 className="h-3 w-3 animate-spin" aria-label="Loading databases" />}
                     </span>
                     {databases.map(db => (
                         <Button 
                            key={db.name} 
                            variant="outline"
                            size="sm" 
                            aria-pressed={selectedDatabase === db.name}
                            className={cn(
                              'h-7 shrink-0 px-3 font-mono text-[12px]',
                              selectedDatabase === db.name ? 'border-foreground bg-accent' : 'border-border text-muted-foreground',
                            )}
                            onClick={() => handleDatabaseSelect(db.name)}
                         >
                             {db.name}
                         </Button>
                     ))}
                     {databases.length === 0 && !loadingDatabases && (
                         <span className="text-[13px] text-muted-foreground">No schemas/databases found.</span>
                     )}
                 </div>

                 <div className="flex flex-col md:flex-row">
                     {/* Collections Sidebar */}
                     {selectedDatabase && (
                         <div className="max-h-60 flex-none overflow-y-auto border-b md:max-h-[60vh] md:w-56 md:border-b-0 md:border-r">
                             <div className="label-caps flex items-center justify-between px-4 py-2.5 text-muted-foreground">
                                <span>Tables / Collections</span>
                                {loadingCollections && <Loader2 className="h-3 w-3 animate-spin" aria-label="Loading collections" />}
                             </div>
                             <ul>
                                 {collections.map(col => {
                                     const active = selectedCollection === col.name;
                                     return (
                                       <li key={col.name}>
                                         <button
                                            type="button"
                                            aria-pressed={active}
                                            className={cn(
                                              'flex w-full items-center gap-2 border-l-2 px-4 py-2 text-left text-[13px] transition-colors duration-150',
                                              active
                                                ? 'border-l-foreground bg-accent font-medium'
                                                : 'border-l-transparent text-muted-foreground hover:bg-accent/60 hover:text-foreground',
                                            )}
                                            onClick={() => handleCollectionSelect(col.name)}
                                         >
                                             <TableIcon className="h-3.5 w-3.5 shrink-0" aria-hidden />
                                             <span className="truncate" title={col.name}>{col.name}</span>
                                             {col.rowCount !== undefined && (
                                                <span className="ml-auto font-mono text-[11px] text-muted-foreground">{col.rowCount}</span>
                                             )}
                                         </button>
                                       </li>
                                     );
                                 })}
                             </ul>
                             {collections.length === 0 && !loadingCollections && (
                                 <div className="px-4 py-2 text-[13px] text-muted-foreground">No collections.</div>
                             )}
                         </div>
                     )}

                     {/* Documents Viewer */}
                     <div className="min-w-0 flex-1">
                         {selectedCollection ? (
                             loadingDocuments ? (
                                 <div className="flex items-center justify-center gap-2 p-12 text-sm text-muted-foreground" role="status">
                                     <Loader2 className="h-4 w-4 animate-spin"/> Querying rows...
                                 </div>
                             ) : (
                                 <DataGrid data={explorerDocuments} collectionName={selectedCollection} />
                             )
                         ) : (
                             <div className="p-4">
                                 <EmptySheet icon={Database} title={!selectedDatabase ? 'Select a database' : 'Select a table to view data'} />
                             </div>
                         )}
                     </div>
                 </div>
             </>
         ) : (
             <div className="p-4">
                 <EmptySheet icon={Database} title="Select a connection">
                     Pick a connection to see its live stats, schemas and rows. Data is read-only.
                 </EmptySheet>
             </div>
         )}
      </Panel>

        <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
            <AlertDialogContent className="sm:max-w-[425px]">
                <AlertDialogHeader>
                    <AlertDialogTitle className="flex items-center gap-2 text-redline">
                        <AlertTriangle className="h-5 w-5" />
                        Delete Connection?
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                        This will permanently delete the connection "<strong>{deleteTarget?.label}</strong>".
                    </AlertDialogDescription>
                </AlertDialogHeader>
                
                <div className="flex items-start space-x-2 py-4">
                    <Checkbox id="confirm-delete" checked={confirmDelete} onCheckedChange={(c) => setConfirmDelete(c as boolean)} />
                    <div className="grid gap-1.5 leading-none">
                         <Label htmlFor="confirm-delete" className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">
                            I understand that this action is permanent.
                         </Label>
                    </div>
                </div>

                <AlertDialogFooter>
                    <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
                    <AlertDialogAction
                        onClick={(e) => { e.preventDefault(); executeDelete(); }} 
                        disabled={!confirmDelete || isDeleting}
                        className="bg-destructive hover:bg-destructive/90 text-destructive-foreground"
                    >
                        {isDeleting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Trash2 className="h-4 w-4 mr-2" />}
                        Delete Connection
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    </div>
  );
};
