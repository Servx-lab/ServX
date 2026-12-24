import { useRef, useState, type FormEvent } from 'react';
import { AlertTriangle, ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Database, FileJson, Loader2, Table as TableIcon, X } from 'lucide-react';
import { EmptySheet } from '@/components/drawing';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { cell, formatCount } from './format';
import { reason, useRows } from './hooks';
import type { Column, RowQuery } from './types';

const PAGE_SIZE = 50;

interface DataGridProps {
  connectionId: string;
  dbName: string;
  table: string;
  rowCount?: number;
  /** This database only finds complete values */
  exactFilter?: boolean;
}

const DataGrid = ({ connectionId, dbName, table, rowCount, exactFilter }: DataGridProps) => {
  const [viewMode, setViewMode] = useState<'table' | 'json'>('table');
  const [query, setQuery] = useState<RowQuery>({ offset: 0 });
  const [filterColumn, setFilterColumn] = useState('');
  const [filterText, setFilterText] = useState('');
  const { data, error, isPending, isFetching, isPlaceholderData, refetch } = useRows(connectionId, dbName, table, query);

  // Document databases have no fixed columns: a page without rows would otherwise leave nothing to filter by
  const known = useRef<Column[]>([]);
  if (data?.columns?.length) known.current = data.columns;
  const columns = data?.columns?.length ? data.columns : known.current;
  const rows = data?.rows ?? [];
  const chosenColumn = filterColumn || columns[0]?.name || '';

  const applyFilter = (e: FormEvent) => {
    e.preventDefault();
    const text = filterText.trim();
    setQuery((q) => ({ offset: 0, sort: q.sort, ...(text ? { filter: { column: chosenColumn, text } } : {}) }));
  };
  const clearFilter = () => {
    setFilterText('');
    setQuery((q) => ({ offset: 0, sort: q.sort }));
  };
  // Up, down, and back to the order of the table
  const toggleSort = (column: string) =>
    setQuery(({ sort, filter }) => {
      const next = sort?.column !== column ? { column, descending: false } : sort.descending ? undefined : { column, descending: true };
      return { offset: 0, ...(next ? { sort: next } : {}), ...(filter ? { filter } : {}) };
    });

  const viewButton = (mode: 'table' | 'json', label: string, Icon: typeof TableIcon) => (
    <button
      type="button"
      onClick={() => setViewMode(mode)}
      aria-pressed={viewMode === mode}
      aria-label={label}
      title={label}
      className={cn(
        'grid h-7 w-7 place-items-center rounded-sm border transition-colors duration-150',
        viewMode === mode
          ? 'border-foreground bg-primary text-primary-foreground'
          : 'border-border text-muted-foreground hover:border-line-strong hover:text-foreground',
      )}
    >
      <Icon className="h-3.5 w-3.5" />
    </button>
  );

  const about = data?.note ?? (rowCount !== undefined ? `about ${formatCount(rowCount)} rows` : '');

  return (
    <div className="flex min-w-0 flex-col">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-3">
           <span className="flex min-w-0 items-center gap-2 text-sm font-semibold">
             <Database className="h-4 w-4 shrink-0 text-muted-foreground" />
             <span className="truncate" title={table}>{table}</span>
           </span>
           <span className="whitespace-nowrap font-mono text-[11px] text-muted-foreground">{about}</span>
           {isFetching && <Loader2 className="h-3 w-3 shrink-0 animate-spin text-muted-foreground" aria-label="Loading rows" />}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {data?.searchable && columns.length > 0 && (
            <form onSubmit={applyFilter} className="flex items-center gap-1">
              <select
                aria-label="Column to filter"
                value={chosenColumn}
                onChange={(e) => setFilterColumn(e.target.value)}
                className="h-7 max-w-[8rem] rounded-sm border border-input bg-card px-1.5 font-mono text-[12px]"
              >
                {columns.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
              </select>
              <Input
                aria-label="Text to find"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder={exactFilter ? 'Equals…' : 'Contains…'}
                className="h-7 w-32 rounded-sm px-2 py-0 font-mono text-[12px] md:text-[12px]"
              />
              <Button type="submit" variant="outline" size="sm" className="h-7 px-2 text-[12px]">Filter</Button>
              {query.filter && (
                <Button type="button" variant="ghost" size="icon" className="h-7 w-7" onClick={clearFilter} aria-label="Clear filter">
                  <X className="h-3.5 w-3.5" />
                </Button>
              )}
            </form>
          )}
          <div className="flex gap-1">
            {viewButton('table', 'Table View', TableIcon)}
            {viewButton('json', 'JSON Tree View', FileJson)}
          </div>
        </div>
      </div>

      {/* Content Area */}
      {isPending ? (
        <div className="flex items-center justify-center gap-2 p-12 text-sm text-muted-foreground" role="status">
          <Loader2 className="h-4 w-4 animate-spin" /> Querying rows...
        </div>
      ) : error ? (
        <div className="p-4">
          <EmptySheet
            icon={AlertTriangle}
            title={`Could not read ${table}`}
            action={<Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>Try again</Button>}
          >
            {reason(error)}
          </EmptySheet>
        </div>
      ) : rows.length === 0 ? (
        <div className="p-4">
          <EmptySheet
            icon={Database}
            title={query.filter ? 'No rows match this filter' : query.offset ? 'No more rows' : `${table} is empty`}
            action={query.filter && <Button variant="outline" size="sm" onClick={clearFilter}>Clear filter</Button>}
          />
        </div>
      ) : (
        <div className={cn('max-h-[60vh] min-h-0 overflow-auto transition-opacity', isPlaceholderData && 'opacity-50')} aria-busy={isPlaceholderData}>
          {viewMode === 'table' ? (
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10 bg-card">
                <tr className="border-b border-line-strong">
                  {columns.map((c) => {
                    const sorted = query.sort?.column === c.name ? (query.sort.descending ? 'descending' : 'ascending') : undefined;
                    const title = [c.type, c.key && 'primary key'].filter(Boolean).join(', ');
                    return (
                      <th
                        key={c.name}
                        title={title}
                        aria-sort={sorted}
                        className="label-caps h-9 whitespace-nowrap px-4 text-left font-medium text-muted-foreground"
                      >
                        {data.searchable ? (
                          <button type="button" className="label-caps flex items-center gap-1 hover:text-foreground" onClick={() => toggleSort(c.name)}>
                            {c.name}
                            {sorted === 'ascending' && <ArrowUp className="h-3 w-3" aria-hidden />}
                            {sorted === 'descending' && <ArrowDown className="h-3 w-3" aria-hidden />}
                          </button>
                        ) : c.name}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
                  <tr key={i} className="border-b transition-colors last:border-b-0 hover:bg-accent/60">
                    {columns.map((c) => {
                      const { text, faint } = cell(row, c.name);
                      return (
                        <td
                          key={c.name}
                          title={faint ? undefined : text}
                          className={cn('max-w-[260px] truncate px-4 py-2 font-mono text-[12px] text-muted-foreground', faint && 'italic opacity-60')}
                        >
                          {text}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <pre className="m-4 overflow-x-auto rounded-sm border bg-secondary p-3 font-mono text-[12px]">
              {JSON.stringify(rows, null, 2)}
            </pre>
          )}
        </div>
      )}

      {/* Footer Status Bar */}
      <div className="flex items-center justify-between gap-3 border-t px-4 py-2 font-mono text-[11px] text-muted-foreground">
         <span>Read-only view</span>
         <span className="flex items-center gap-2">
           {rows.length > 0 && !error && `Rows ${query.offset + 1}–${query.offset + rows.length}`}
           <Button
             variant="outline" size="icon" className="h-7 w-7" aria-label="Previous page"
             disabled={query.offset === 0 || isPlaceholderData}
             onClick={() => setQuery((q) => ({ ...q, offset: Math.max(0, q.offset - PAGE_SIZE) }))}
           >
             <ChevronLeft className="h-3.5 w-3.5" />
           </Button>
           <Button
             variant="outline" size="icon" className="h-7 w-7" aria-label="Next page"
             disabled={!data?.hasMore || Boolean(error) || isPlaceholderData}
             onClick={() => setQuery((q) => ({ ...q, offset: q.offset + PAGE_SIZE }))}
           >
             <ChevronRight className="h-3.5 w-3.5" />
           </Button>
         </span>
      </div>
    </div>
  );
};

export default DataGrid;
