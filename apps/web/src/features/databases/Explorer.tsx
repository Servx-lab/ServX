import { useEffect, useState } from 'react';
import { AlertTriangle, Database, HardDrive, Loader2, Stethoscope, Table as TableIcon } from 'lucide-react';
import { EmptySheet } from '@/components/drawing';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { Checkup } from './Checkup';
import { CAN_CHECK } from './checkupWords';
import DataGrid from './DataGrid';
import { formatCount } from './format';
import { reason, useDatabases, useTables } from './hooks';
import { StatsPanel } from './StatsPanel';

/** Databases every server has; skipped when choosing one to open first */
const SYSTEM_DATABASES = new Set(['admin', 'config', 'local', 'postgres', 'information_schema', 'mysql', 'performance_schema', 'sys']);

/** Short lists need no search box */
const SEARCH_FROM = 10;

/** What one connection holds. Mount it anew for another connection. */
export function Explorer({ connectionId, provider }: { connectionId: string; provider: string }) {
  const databases = useDatabases(connectionId);
  const [picked, setPicked] = useState<string | null>(null);
  const [selectedTable, setSelectedTable] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [sentSearch, setSentSearch] = useState('');
  const [checking, setChecking] = useState(false);

  // Open the database of the address, or the first of your own, instead of a prompt
  const names = databases.data?.map((d) => d.name) ?? [];
  const selectedDatabase = picked ?? databases.data?.find((d) => d.isDefault)?.name ?? names.find((n) => !SYSTEM_DATABASES.has(n)) ?? (names.length === 1 ? names[0] : null);

  const list = useTables(connectionId, selectedDatabase, sentSearch);
  const all = list.data?.tables ?? [];
  const tables = all.filter((t) => t.name.toLowerCase().includes(search.trim().toLowerCase()));
  const truncated = list.data?.truncated ?? false;

  // A complete list is searched here; only a cut one needs the database to look through the rest
  const askServer = truncated || sentSearch !== '';
  useEffect(() => {
    if (!askServer) return;
    const timer = setTimeout(() => setSentSearch(search.trim()), 400);
    return () => clearTimeout(timer);
  }, [search, askServer]);

  const openDatabase = (name: string) => {
    setPicked(name);
    setSelectedTable(null);
    setSearch('');
    setSentSearch('');
  };

  if (databases.isError) {
    return (
      <div className="p-4">
        <EmptySheet
          icon={AlertTriangle}
          title="Could not open this database"
          action={<Button variant="outline" size="sm" onClick={() => databases.refetch()} disabled={databases.isFetching}>Try again</Button>}
        >
          {reason(databases.error)}
        </EmptySheet>
      </div>
    );
  }

  return (
    <>
      <StatsPanel connectionId={connectionId} />

      {/* Database Selection Bar */}
      <div className="flex items-center border-b">
        <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto px-4 py-2.5">
          <span className="label-caps flex shrink-0 items-center gap-1.5 text-muted-foreground">
            <HardDrive className="h-3 w-3" /> Databases
            {databases.isFetching && <Loader2 className="h-3 w-3 animate-spin" aria-label="Loading databases" />}
          </span>
          {names.map((name) => (
            <Button
              key={name}
              variant="outline"
              size="sm"
              aria-pressed={selectedDatabase === name}
              className={cn(
                'h-7 shrink-0 px-3 font-mono text-[12px]',
                selectedDatabase === name ? 'border-foreground bg-accent' : 'border-border text-muted-foreground',
              )}
              onClick={() => openDatabase(name)}
            >
              {name}
            </Button>
          ))}
          {databases.data?.length === 0 && (
            <span className="text-[13px] text-muted-foreground">This user can see no databases.</span>
          )}
        </div>
        {selectedDatabase !== null && CAN_CHECK.has(provider) && (
          <Button variant="outline" size="sm" aria-pressed={checking} className={cn('mx-4 h-7 shrink-0 px-3', checking && 'border-foreground bg-accent')} onClick={() => setChecking(!checking)}>
            <Stethoscope className="h-3.5 w-3.5" aria-hidden /> Check-up
          </Button>
        )}
      </div>

      {checking && selectedDatabase !== null ? (
        <Checkup key={selectedDatabase} connectionId={connectionId} dbName={selectedDatabase} onClose={() => setChecking(false)} />
      ) : (
        <div className="flex flex-col md:flex-row">
          {/* Collections Sidebar */}
          {selectedDatabase !== null && (
            <div className="max-h-60 flex-none overflow-y-auto border-b md:max-h-[60vh] md:w-56 md:border-b-0 md:border-r">
              <div className="label-caps flex items-center justify-between px-4 py-2.5 text-muted-foreground">
                <span>{provider === 'Redis' ? 'Keys' : 'Tables / Collections'}</span>
                {list.isFetching && <Loader2 className="h-3 w-3 animate-spin" aria-label="Loading tables" />}
              </div>
              {(all.length > SEARCH_FROM || askServer) && (
                <div className="px-3 pb-2">
                  <Input
                    type="search"
                    aria-label="Find a table"
                    placeholder="Find…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="h-7 rounded-sm px-2 py-0 font-mono text-[12px] md:text-[12px]"
                  />
                </div>
              )}
              <ul>
                {tables.map((t) => {
                  const active = selectedTable === t.name;
                  return (
                    <li key={t.name}>
                      <button
                        type="button"
                        aria-pressed={active}
                        className={cn(
                          'flex w-full items-center gap-2 border-l-2 px-4 py-2 text-left text-[13px] transition-colors duration-150',
                          active
                            ? 'border-l-foreground bg-accent font-medium'
                            : 'border-l-transparent text-muted-foreground hover:bg-accent/60 hover:text-foreground',
                        )}
                        onClick={() => setSelectedTable(t.name)}
                      >
                        <TableIcon className="h-3.5 w-3.5 shrink-0" aria-hidden />
                        <span className="truncate" title={t.name}>{t.name}</span>
                        {t.type === 'view' ? (
                          <span className="ml-auto font-mono text-[11px] text-muted-foreground">view</span>
                        ) : t.rowCount !== undefined && (
                          <span className="ml-auto font-mono text-[11px] text-muted-foreground" title="Number of rows, estimated by the database">
                            {formatCount(t.rowCount)}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
              {list.isError ? (
                <div className="space-y-2 px-4 py-2 text-[13px]">
                  <p role="alert" className="text-redline">{reason(list.error)}</p>
                  <Button variant="outline" size="sm" className="h-7" onClick={() => list.refetch()}>Try again</Button>
                </div>
              ) : truncated ? (
                <div className="px-4 py-2 text-[12px] text-muted-foreground">There are more. Search to find them.</div>
              ) : list.data && tables.length === 0 && !list.isPlaceholderData && (
                <div className="px-4 py-2 text-[13px] text-muted-foreground">
                  {search ? 'Nothing found.' : provider === 'Redis' ? 'No keys.' : 'No tables.'}
                </div>
              )}
            </div>
          )}

          {/* Documents Viewer */}
          <div className="min-w-0 flex-1">
            {selectedDatabase !== null && selectedTable !== null ? (
              <DataGrid
                key={JSON.stringify([selectedDatabase, selectedTable])}
                connectionId={connectionId}
                dbName={selectedDatabase}
                table={selectedTable}
                rowCount={all.find((t) => t.name === selectedTable)?.rowCount}
                exactFilter={provider === 'Firebase'}
              />
            ) : (
              <div className="p-4">
                <EmptySheet icon={Database} title={selectedDatabase === null ? 'Select a database' : 'Select a table to view data'} />
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
