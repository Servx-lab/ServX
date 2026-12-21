import React, { useState } from 'react';
import { EmptySheet } from '@/components/drawing';
import { Database, FileJson, Table as TableIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

interface DataGridProps {
  data: any[];
  collectionName: string;
}

const DataGrid: React.FC<DataGridProps> = ({ data, collectionName }) => {
  const [viewMode, setViewMode] = useState<'table' | 'json'>('table');

  if (!data || data.length === 0) {
    return (
      <div className="p-4">
        <EmptySheet icon={Database} title={`No documents found in ${collectionName}`} />
      </div>
    );
  }

  // Extract all unique keys from the first few documents to build columns
  const flatKeys = new Set<string>();
  data.slice(0, 50).forEach(doc => {
      Object.keys(doc).forEach(key => flatKeys.add(key));
  });
  const columns = Array.from(flatKeys);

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

  return (
    <div className="flex min-w-0 flex-col">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-3">
           <span className="flex min-w-0 items-center gap-2 text-sm font-semibold">
             <Database className="h-4 w-4 shrink-0 text-muted-foreground" />
             <span className="truncate">{collectionName}</span>
           </span>
           <span className="whitespace-nowrap font-mono text-[11px] text-muted-foreground">
             {data.length} docs (limited to 50)
           </span>
        </div>
        <div className="flex gap-1">
          {viewButton('table', 'Table View', TableIcon)}
          {viewButton('json', 'JSON Tree View', FileJson)}
        </div>
      </div>

      {/* Content Area */}
      <div className="max-h-[60vh] min-h-0 overflow-auto">
        {viewMode === 'table' ? (
          <table className="w-full text-sm">
            <thead className="sticky top-0 z-10 bg-card">
              <tr className="border-b border-line-strong">
                {columns.map(col => (
                  <th key={col} className="label-caps h-9 whitespace-nowrap px-4 text-left font-medium text-muted-foreground">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.map((doc, i) => (
                <tr key={i} className="border-b transition-colors last:border-b-0 hover:bg-accent/60">
                  {columns.map(col => (
                    <td key={`${i}-${col}`} className="max-w-[200px] truncate px-4 py-2 font-mono text-[12px] text-muted-foreground">
                      {doc[col] && typeof doc[col] === 'object' ? JSON.stringify(doc[col]) : String(doc[col] ?? '')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <pre className="m-4 overflow-x-auto rounded-sm border bg-secondary p-3 font-mono text-[12px]">
            {JSON.stringify(data, null, 2)}
          </pre>
        )}
      </div>

      {/* Footer Status Bar */}
      <div className="flex items-center justify-between border-t px-4 py-2 font-mono text-[11px] text-muted-foreground">
         <span>Read-only view</span>
         <span>JSON Size: {new Blob([JSON.stringify(data)]).size} bytes</span>
      </div>
    </div>
  );
};

export default DataGrid;
