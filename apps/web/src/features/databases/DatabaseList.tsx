import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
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
import { Plus, Database, RefreshCw, Loader2, Trash2, AlertTriangle } from 'lucide-react';
import { useToast } from "@/hooks/use-toast";
import AddDatabaseForm from './AddDatabaseForm';
import { DatabaseLogo } from './DatabaseLogo';
import { deleteConnection } from './api';
import { Explorer } from './Explorer';
import { reason, useConnections } from './hooks';
import type { ConnectionListItem } from './types';
import { EmptySheet, Panel } from '@/components/drawing';
import { cn } from '@/lib/utils';

export const DatabaseController = () => {
  const { connections, loading, fetching, failed, refetch } = useConnections();
  const databases = connections.filter((c) => !isHostingProvider(c.provider));
  const [picked, setPicked] = useState<string | null>(null);
  // Open the first connection instead of an empty explorer
  const selected = databases.find((c) => c._id === picked) ?? databases[0];

  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ConnectionListItem | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const initiateDelete = (connection: ConnectionListItem) => {
      setDeleteTarget(connection);
      setConfirmDelete(false);
  };

  const executeDelete = async () => {
      if (!deleteTarget || !confirmDelete) return;
      setIsDeleting(true);
      try {
          await deleteConnection(deleteTarget._id);
          toast({ title: "Connection Deleted" });
          queryClient.removeQueries({ queryKey: ['db', deleteTarget._id] });
          await refetch();
          setDeleteTarget(null);
      } catch (err) {
          toast({ title: "Could not delete the connection", description: reason(err), variant: "destructive" });
      } finally {
          setIsDeleting(false);
      }
  };

  // Reads the open connection again as well, not only the list
  const refresh = () => {
      refetch();
      if (selected) queryClient.invalidateQueries({ queryKey: ['db', selected._id] });
  };

  const handleConnectionAdded = () => {
      setIsAddDialogOpen(false);
      refetch();
  };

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
              onClick={refresh}
              disabled={fetching}
              aria-label="Refresh connections"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', fetching && 'animate-spin')} />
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
                    <AddDatabaseForm onSaved={handleConnectionAdded} onCancel={() => setIsAddDialogOpen(false)} />
                </DialogContent>
            </Dialog>
          </>
        }
      >
        {failed && databases.length === 0 ? (
          <div className="p-4">
            <EmptySheet
              icon={AlertTriangle}
              title="Could not load your connections"
              action={<Button variant="outline" size="sm" onClick={() => refetch()} disabled={fetching}>Try again</Button>}
            >
              Your saved connections are safe. The server did not answer.
            </EmptySheet>
          </div>
        ) : databases.length === 0 && !loading ? (
          <div className="p-4">
            <EmptySheet icon={Database} title="No databases connected">
              Add a connection to explore its schemas and rows here.
            </EmptySheet>
          </div>
        ) : (
          <ul>
            {databases.map((option) => {
              const active = selected?._id === option._id;
              return (
                <li
                  key={option._id}
                  className={cn(
                    'group/item flex items-center border-b border-l-2 transition-colors duration-150 last:border-b-0',
                    active ? 'border-l-foreground bg-accent' : 'border-l-transparent hover:bg-accent/60',
                  )}
                >
                  <button
                    type="button"
                    aria-pressed={active}
                    className="flex min-w-0 flex-1 items-center gap-3 px-4 py-2.5 text-left"
                    onClick={() => setPicked(option._id)}
                  >
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-sm border bg-background">
                      <DatabaseLogo type={option.provider} className="h-4 w-4" />
                    </span>
                    <span className="min-w-0">
                      <span className={cn('block truncate text-sm', active ? 'font-semibold' : 'text-muted-foreground group-hover/item:text-foreground')}>{option.name}</span>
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
                      onClick={() => initiateDelete(option)}
                      aria-label={`Delete connection ${option.name}`}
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
         {selected ? (
             <Explorer key={selected._id} connectionId={selected._id} provider={selected.provider} />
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
                        This will permanently delete the connection "<strong>{deleteTarget?.name}</strong>" from ServX. The database itself is not touched.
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
