import React, { useState } from 'react';
import { Activity, ShieldAlert, Clock } from 'lucide-react';
import { useGlobalFailures } from '../hooks';
import { useNavigate } from 'react-router-dom';
import { EmptySheet, Panel, Status, toneFor } from '@/components/drawing';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  VercelLogoSVG,
  RenderLogoSVG,
  RailwayLogoSVG,
  DOLogoSVG,
  FlyLogoSVG,
  CoolifyLogoSVG,
  AWSLogo
} from '../constants/providerLogos';

// Failed deployments are stored with the path "<provider> - <service>"; API errors with the request path
const describeIncident = (incident: { method: string; path: string }) => {
  if (incident.method !== 'DEPLOY') return { provider: 'ServX API', name: `${incident.method} ${incident.path}` };
  const [provider, ...name] = incident.path.split(' - ');
  return { provider, name: name.join(' - ') };
};

interface CriticalFailuresSectionProps {
  timeAgo: (ts: number) => string;
}

export const CriticalFailuresSection: React.FC<CriticalFailuresSectionProps> = ({
  timeAgo,
}) => {
  const navigate = useNavigate();
  const { data, isLoading, isError } = useGlobalFailures();
  const [showAll, setShowAll] = useState(false);
  const failures = data?.history || [];

  const getProviderIcon = (provider: string) => {
    const p = (provider || '').toLowerCase();
    switch (p) {
      case 'vercel': return <VercelLogoSVG className="w-3.5 h-3.5" />;
      case 'render': return <RenderLogoSVG className="w-3.5 h-3.5" />;
      case 'railway': return <RailwayLogoSVG className="w-3.5 h-3.5" />;
      case 'digitalocean': return <DOLogoSVG className="w-3.5 h-3.5" />;
      case 'fly':
      case 'fly.io': return <FlyLogoSVG className="w-3.5 h-3.5" />;
      case 'coolify': return <CoolifyLogoSVG className="w-3.5 h-3.5" />;
      case 'aws': return <AWSLogo className="w-3.5 h-3.5" />;
      default: return <Activity className="h-3.5 w-3.5 text-muted-foreground" />;
    }
  };

  return (
    <Panel
      title="Incident Records"
      description="Failed deployments and API errors across your hosting accounts"
      bodyClassName="p-0"
      actions={
        <Status tone={failures.length > 0 ? 'redline' : 'neutral'} dot={false}>
          <ShieldAlert className="h-3 w-3" aria-hidden /> {failures.length}
        </Status>
      }
    >
      {isLoading ? (
        <div className="space-y-3 p-4" role="status" aria-label="Loading incident history">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : isError ? (
        <p className="p-4 text-sm text-muted-foreground">Could not load incidents.</p>
      ) : failures.length === 0 ? (
        <div className="p-4">
          <EmptySheet icon={Activity} title="No incidents">
            No failed deployments or critical errors recorded.
          </EmptySheet>
        </div>
      ) : (
        <ul>
          {failures.slice(0, showAll ? undefined : 4).map((fail) => {
            const { provider, name } = describeIncident(fail);
            return (
              <li
                key={fail.id}
                className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-2 border-b px-4 py-3 last:border-b-0 sm:grid-cols-[auto_minmax(0,1fr)_auto]"
              >
                <span className="grid h-8 w-8 place-items-center rounded-sm border bg-background">
                  {getProviderIcon(provider)}
                </span>

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="truncate font-mono text-[12px] font-medium">{name}</span>
                    <span className="font-mono text-[11px] text-muted-foreground">{provider}</span>
                    <Status tone={toneFor(fail.severity || 'CRITICAL')}>{fail.severity || 'CRITICAL'}</Status>
                  </div>
                  <p className="mt-1 line-clamp-2 break-words text-[13px] text-muted-foreground">{fail.error_message}</p>
                  <p className="mt-1 flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
                    <Clock className="h-3 w-3" aria-hidden /> {timeAgo(new Date(fail.timestamp).getTime())}
                  </p>
                </div>

                <Button
                  size="sm"
                  variant="outline"
                  className="col-start-2 justify-self-start sm:col-start-auto sm:justify-self-end"
                  onClick={() => navigate(`/auto-medic?deploymentId=${fail.id}`)}
                  title="Open Auto-Medic Analysis"
                >
                  <Activity />
                  Auto-Medic
                </Button>
              </li>
            );
          })}
        </ul>
      )}

      {failures.length > 4 && (
        <div className="flex justify-center border-t px-4 py-2.5">
          <Button variant="link" size="sm" className="h-auto px-0 py-0.5" onClick={() => setShowAll(!showAll)}>
            {showAll ? 'Show fewer' : `Show all ${failures.length}`}
          </Button>
        </div>
      )}
    </Panel>
  );
};
