import { useState, useEffect } from 'react';
import { Activity } from 'lucide-react';
import { cn } from '@/lib/utils';
import { getStats } from './api';

interface StatsPanelProps {
  connectionId: string;
}

export function StatsPanel({ connectionId }: StatsPanelProps) {
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let mounted = true;
    const fetchStats = async () => {
      setLoading(true);
      try {
        const { stats: resStats } = await getStats(connectionId);
        if (mounted) {
          setStats(resStats);
          setFailed(false);
        }
      } catch (err) {
        console.error('Failed to fetch stats', err);
        if (mounted) setFailed(true);
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    };

    fetchStats();
    // Refresh every 30 seconds
    const interval = setInterval(fetchStats, 30000);
    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, [connectionId]);

  if (loading && !stats) {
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

  // Firebase and Supabase only return a note: there are no numbers to call live
  const hasNumbers = [stats.uptime, stats.totalConnections, stats.memoryUsedBytes, stats.storageUsedBytes, stats.queryCount].some(
    (v) => v !== undefined && v !== null
  );

  const formatUptime = (seconds?: number) => {
    if (!seconds) return '-';
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    return days > 0 ? `${days}d ${hours}h` : `${hours}h`;
  };

  const formatBytes = (bytes?: number) => {
    if (!bytes) return '-';
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
    if (bytes === 0) return '0 Byte';
    const i = Math.floor(Math.log(bytes) / Math.log(1024));
    return parseFloat((bytes / Math.pow(1024, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const metrics: { label: string; value: string; title: string }[] = [];
  if (stats.version) metrics.push({ label: 'Version', value: stats.version, title: 'Database Version' });
  if (stats.uptime !== undefined) metrics.push({ label: 'Uptime', value: formatUptime(stats.uptime), title: 'Server Uptime' });
  if (stats.totalConnections !== undefined) metrics.push({ label: 'Connections', value: String(stats.totalConnections), title: 'Active Connections' });
  if (stats.memoryUsedBytes !== undefined || stats.storageUsedBytes !== undefined) {
    metrics.push({
      label: stats.memoryUsedBytes ? 'Memory' : 'Storage',
      value: formatBytes(stats.memoryUsedBytes || stats.storageUsedBytes),
      title: 'Storage / Memory Used',
    });
  }
  if (stats.queryCount !== undefined) metrics.push({ label: 'Queries', value: stats.queryCount.toLocaleString(), title: 'Queries Processed' });

  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b bg-secondary/40 px-4 py-2.5">
      {hasNumbers && (
        <span className="flex items-center gap-2 text-[13px] font-medium">
          <span aria-hidden className={cn('h-2 w-2', failed ? 'bg-hold-mark' : 'bg-approved')} />
          {failed ? 'Last refresh failed' : 'Server metrics'}
        </span>
      )}

      {metrics.map((m) => (
        <span key={m.label} className="flex items-baseline gap-2" title={m.title}>
          <span className="label-caps text-muted-foreground">{m.label}</span>
          <span className="font-mono text-[12px]">{m.value}</span>
        </span>
      ))}

      {/* Show extra note if this provider doesn't have live numeric stats */}
      {stats.extra?.note && (
        <span className="ml-auto text-[13px] text-muted-foreground">{stats.extra.note}</span>
      )}
    </div>
  );
}
