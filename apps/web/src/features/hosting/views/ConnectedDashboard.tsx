import { RefreshCw, Unplug, ExternalLink, Clock } from 'lucide-react';
import { HoldToConfirm } from '@/components/vendor/arc/hold-to-confirm';
import { Button } from '@/components/ui/button';
import { Figure, Panel, Status } from '@/components/drawing';
import { cn } from '@/lib/utils';
import { ProviderConfig, ProviderUser, ServiceItem, DeploymentItem } from '../types';
import { HostingCharts, type StateTone } from '../components/HostingCharts';
import { ServicesTable } from '../components/ServicesTable';
import { DeploymentsTable } from '../components/DeploymentsTable';
import { CriticalFailuresSection } from '../components/CriticalFailuresSection';

interface ConnectedDashboardProps {
  config: ProviderConfig;
  providerUser: ProviderUser | null;
  services: ServiceItem[];
  deployments: DeploymentItem[];
  refreshing: boolean;
  disconnecting: boolean;
  onRefresh: () => void;
  onDisconnect: () => void;
  timeAgo: (ts: number) => string;
  getStateTone: (state: string) => StateTone;
  accounts?: any[];
  selectedAccountId?: string;
  activeAccountError?: string | null;
}

export const ConnectedDashboard: React.FC<ConnectedDashboardProps> = ({
  config,
  providerUser,
  services,
  deployments,
  refreshing,
  disconnecting,
  onRefresh,
  onDisconnect,
  timeAgo,
  getStateTone,
  accounts,
  selectedAccountId,
  activeAccountError,
}) => {
  const readyCount = [...services, ...deployments].filter(i => {
    const s = (('state' in i ? (i as DeploymentItem).state : (i as ServiceItem).status) || '').toUpperCase();
    return ['READY', 'ACTIVE', 'RUNNING', 'LIVE', 'DEPLOYED'].includes(s) || s.includes('SUCC');
  }).length;
  
  const errorCount = [...services, ...deployments].filter(i => {
    const s = (('state' in i ? (i as DeploymentItem).state : (i as ServiceItem).status) || '').toUpperCase();
    return ['ERROR', 'FAILED', 'CRASHED'].includes(s) || s.includes('FAIL') || s.includes('ERR');
  }).length;

  // Process timeline data for charts (sorted ascending by date so time runs left -> right)
  const timelineMap: Record<string, { date: string; count: number; timestamp: number }> = {};
  deployments.forEach(d => {
    const createdDate = new Date(d.created);
    const dStr = createdDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const dayTimestamp = new Date(createdDate.getFullYear(), createdDate.getMonth(), createdDate.getDate()).getTime();
    if (!timelineMap[dStr]) {
      timelineMap[dStr] = { date: dStr, count: 1, timestamp: dayTimestamp };
    } else {
      timelineMap[dStr].count += 1;
    }
  });
  const deploymentTimeline = Object.values(timelineMap)
    .sort((a, b) => a.timestamp - b.timestamp)
    .slice(-7)
    .map(({ date, count }) => ({ date, count }));

  const statusMap: Record<string, number> = {};
  services.forEach(s => {
    const stat = (s.status || 'unknown').toUpperCase();
    statusMap[stat] = (statusMap[stat] || 0) + 1;
  });
  const serviceStatusData = Object.entries(statusMap).map(([name, value]) => ({ name, value, tone: getStateTone(name) }));

  const activeAccount = accounts?.find(a => a.connectionId === selectedAccountId || a._id === selectedAccountId);
  const customAvatar = activeAccount?.avatarUrl;
  let resolvedAvatarUrl = customAvatar || providerUser?.avatar;
  if (resolvedAvatarUrl && !resolvedAvatarUrl.startsWith('http')) {
      resolvedAvatarUrl = `https://vercel.com/api/www/avatar/${resolvedAvatarUrl}?s=120`;
  }

  const accountLabel =
    accounts && accounts.find(a => a.connectionId === selectedAccountId)?.alias !== 'Default'
      ? accounts.find(a => a.connectionId === selectedAccountId)?.alias
      : (providerUser?.name || config.label);

  const stats = [
    { label: 'Services', value: services.length, alert: false },
    { label: 'Recent deploys', value: deployments.length, alert: false },
    // Ready and failing count services and recent deploys together, as the health overview does
    { label: 'Ready', value: readyCount, alert: false },
    { label: 'Failing', value: errorCount, alert: errorCount > 0 },
  ];

  return (
    <div className="space-y-5">
      {/* Account bar */}
      <Panel bodyClassName="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-sm border bg-background [&>svg]:h-5 [&>svg]:w-5">
            {resolvedAvatarUrl ? (
              <img src={resolvedAvatarUrl} alt="Avatar" className="h-full w-full object-cover" />
            ) : config.logoSmall}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-[15px] font-semibold leading-tight">{accountLabel}</h2>
              {activeAccountError ? (
                <Status tone="redline">API error</Status>
              ) : (
                <Status tone="approved">Connected</Status>
              )}
            </div>
            <p className="truncate text-[13px] text-muted-foreground">{providerUser?.email || `Monitoring ${config.label} resources`}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={onRefresh}
            disabled={refreshing || disconnecting}
            aria-label="Force refresh"
          >
            <RefreshCw className={refreshing ? 'animate-spin' : undefined} />
            <span className="hidden sm:inline">{refreshing ? 'Refreshing…' : 'Force Refresh'}</span>
          </Button>

          {config.consoleUrl && (
            <Button asChild variant="outline" size="sm">
              <a href={config.consoleUrl} target="_blank" rel="noopener noreferrer">
                <ExternalLink />
                <span>{config.label} Console</span>
              </a>
            </Button>
          )}

          {/* A teammate cannot disconnect an account a team owner shared with them */}
          {!activeAccount?.shared && (
            // Held, not clicked: the account it removes is the one on screen.
            <HoldToConfirm
              label="Hold to disconnect"
              confirmedLabel="Disconnecting"
              tone="danger"
              icon={<Unplug strokeWidth={1.75} />}
              confirmed={disconnecting}
              onConfirm={onDisconnect}
            />
          )}
        </div>
      </Panel>

      {activeAccountError ? (
        <Panel title="Connection failed" description={`We couldn't fetch data from ${config.label}. The provider returned the following error:`}>
          <div role="alert" className="rounded-sm border border-redline/50 bg-redline/10 p-3 font-mono text-[12px] text-redline break-words">
            {activeAccountError}
          </div>
          <p className="mt-3 text-[13px] text-muted-foreground">
            Try forcing a refresh or check your API key permissions. If the API key is expired, please disconnect and reconnect.
          </p>
        </Panel>
      ) : (
        <>
          {/* Quick stats: one ruled schedule, hairlines between cells */}
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-md border bg-border md:grid-cols-4">
            {stats.map((stat) => (
              <div key={stat.label} className="bg-card px-4 py-3">
                <p className="label-caps text-muted-foreground">{stat.label}</p>
                <Figure
                  value={stat.value}
                  className={cn('mt-1 block font-mono text-2xl font-semibold', stat.alert && 'text-redline')}
                />
              </div>
            ))}
          </div>

          <HostingCharts 
            deploymentTimeline={deploymentTimeline}
            serviceStatusData={serviceStatusData}
            readyCount={readyCount}
            errorCount={errorCount}
            totalResources={services.length + deployments.length}
          />

          <ServicesTable 
              services={services}
              providerKey={config.key}
              connectionId={selectedAccountId || ''}
              supportsEnvManager={['vercel', 'render'].includes(config.key)}
              timeAgo={timeAgo}
              getStateTone={getStateTone}
          />

          <DeploymentsTable 
              deployments={deployments}
              timeAgo={timeAgo}
              getStateTone={getStateTone}
          />

          <CriticalFailuresSection timeAgo={timeAgo} />
        </>
      )}

      <p className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
        <Clock className="h-3 w-3" /> Can be up to 5 minutes old. Use Force Refresh for the latest.
      </p>
    </div>
  );
};
