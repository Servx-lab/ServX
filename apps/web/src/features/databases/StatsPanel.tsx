import { Activity } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatBytes, formatUptime } from './format';
import { useStats } from './hooks';

export function StatsPanel({ connectionId }: { connectionId: string }) {
  const { data: stats, isPending, isError } = useStats(connectionId);

  if (isPending) {
    return (
      <div className="flex items-center gap-2 border-b px-4 py-2.5 text-[13px] text-muted-foreground" role="status">
        <Activity className="h-3.5 w-3.5" aria-hidden /> Fetching server metrics…
      </div>
    );
  }

  if (!stats) {
    return (
      <div className="border-b px-4 py-2.5 text-[13px] text-muted-foreground">Could not load server metrics.</div>
    );
  }

  const metrics: { label: string; value: string; title: string }[] = [];
  const add = (label: string, value: string | false | undefined, title: string) => value && metrics.push({ label, value, title });
  add('Version', stats.version, 'Database version');
  add('Uptime', stats.uptime !== undefined && formatUptime(stats.uptime), 'Time since the server started');
  add('Connections', stats.totalConnections !== undefined && String(stats.totalConnections), 'Open connections to the server');
  add('Memory', stats.memoryUsedBytes !== undefined && formatBytes(stats.memoryUsedBytes), 'Memory used by the server');
  add('Storage', stats.storageUsedBytes !== undefined && formatBytes(stats.storageUsedBytes), 'Size of this database on disk');
  add('Queries', stats.queryCount !== undefined && stats.queryCount.toLocaleString(), 'Queries since the server started');

  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b bg-secondary/40 px-4 py-2.5">
      {/* Firebase and Supabase only return a note: there are no numbers to call live */}
      {metrics.length > 0 && (
        <span className="flex items-center gap-2 text-[13px] font-medium">
          <span aria-hidden className={cn('h-2 w-2', isError ? 'bg-hold-mark' : 'bg-approved')} />
          {isError ? 'Last refresh failed' : 'Server metrics'}
        </span>
      )}

      {metrics.map((m) => (
        <span key={m.label} className="flex items-baseline gap-2" title={m.title}>
          <span className="label-caps text-muted-foreground">{m.label}</span>
          <span className="font-mono text-[12px]">{m.value}</span>
        </span>
      ))}

      {stats.extra?.note && (
        <span className="text-[13px] text-muted-foreground">{stats.extra.note}</span>
      )}
    </div>
  );
}
