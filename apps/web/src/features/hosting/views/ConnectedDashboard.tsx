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
  const isReady = (s: string) => ['READY', 'ACTIVE', 'RUNNING', 'LIVE', 'DEPLOYED'].includes(s) || s.includes('SUCC');
  const isFailed = (s: string) => ['ERROR', 'FAILED', 'CRASHED'].includes(s) || s.includes('FAIL') || s.includes('ERR');
  // Services and deploys are counted apart, so no figure adds two different things together
  const serviceStates = services.map((s) => (s.status || '').toUpperCase());
  const deployStates = deployments.map((d) => (d.state || '').toUpperCase());
  const servicesFailing = serviceStates.filter(isFailed).length;
  const deploysReady = deployStates.filter(isReady).length;
  const deploysFailed = deployStates.filter(isFailed).length;

  // Providers return only the latest deploys, not a time window. So the chart buckets exactly those, by week,
  // from the oldest one to this week with empty weeks drawn: the axis is real time and its total is the tile's.
  const WEEK = 7 * 24 * 60 * 60 * 1000;
  const weekStart = (t: number) => {
    const d = new Date(t);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return d.getTime();
  };
  const deployTimes = deployments.map((d) => new Date(d.created).getTime()).filter(Number.isFinite);
  const thisWeek = weekStart(Date.now());
  const weeksBack = (t: number) => Math.round((thisWeek - weekStart(t)) / WEEK);
  // shortcut: older deploys fold into the first of 26 weeks; switch to monthly buckets if that ever matters
  const weeks = deployTimes.length ? Math.min(26, weeksBack(Math.min(...deployTimes)) + 1) : 0;
  const deploymentTimeline = Array.from({ length: weeks }, (_, i) => {
    const start = thisWeek - (weeks - 1 - i) * WEEK;
    return { date: new Date(start).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), count: 0 };
  });
  deployTimes.forEach((t) => {
    deploymentTimeline[Math.max(0, weeks - 1 - weeksBack(t))].count += 1;
  });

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
    { label: 'Services failing', value: servicesFailing, alert: servicesFailing > 0 },
    { label: 'Latest deploys', value: deployments.length, alert: false },
    { label: 'Deploys failed', value: deploysFailed, alert: deploysFailed > 0 },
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
            deploysReady={deploysReady}
            deploysFailed={deploysFailed}
            deploysTotal={deployments.length}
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
        <Clock className="h-3 w-3" /> Can be up to 5 minutes old. The refresh button fetches the latest.
      </p>
    </div>
  );
};
