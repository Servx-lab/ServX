import React, { useState } from 'react';
import { ArrowRight, ExternalLink, GitBranch, Activity } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Panel, Status } from '@/components/drawing';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { HostingDeployment, ProviderConfig } from '../types';
import { BuildLogDialog } from './BuildLogDialog';
import type { StateTone } from './HostingCharts';

interface DeploymentsTableProps {
  deployments: HostingDeployment[];
  provider: ProviderConfig;
  connectionId: string;
  timeAgo: (ts?: number) => string;
  getStateTone: (state: string) => StateTone;
}

export const DeploymentsTable: React.FC<DeploymentsTableProps> = ({
  deployments,
  provider,
  connectionId,
  timeAgo,
  getStateTone
}) => {
  const navigate = useNavigate();
  const [showAll, setShowAll] = useState(false);

  return (
    <Panel
      title="Recent Deployments"
      bodyClassName="p-0"
      actions={
        deployments.length > 4 ? (
          <Button variant="link" size="sm" className="h-auto px-0 py-0.5" onClick={() => setShowAll(!showAll)}>
            {showAll ? 'Show fewer' : `Show all ${deployments.length}`}
          </Button>
        ) : undefined
      }
    >
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="px-4">Deployment</TableHead>
            <TableHead>Commit</TableHead>
            <TableHead>Created</TableHead>
            <TableHead className="px-4 text-right">State</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {deployments.length === 0 ? (
            <TableRow className="hover:bg-transparent">
              <TableCell colSpan={4} className="py-8 text-center text-sm text-muted-foreground">No deployments found</TableCell>
            </TableRow>
          ) : deployments.slice(0, showAll ? undefined : 4).map(dep => {
            const tone = getStateTone(dep.state);
            return (
              <TableRow key={dep.id}>
                <TableCell className="px-4">
                  <span className="block max-w-[200px] truncate font-medium">{dep.name}</span>
                  {dep.error && <span className="block max-w-[260px] truncate text-[12px] text-redline" title={dep.error}>{dep.error}</span>}
                </TableCell>
                <TableCell className="font-mono text-[12px] text-muted-foreground">
                  {dep.commit ? (
                    <span className="flex max-w-[140px] items-center gap-1">
                      <GitBranch className="h-3 w-3 shrink-0" aria-hidden />
                      <span className="truncate" title={[dep.branch, dep.commit].filter(Boolean).join(': ')}>{dep.commit}</span>
                    </span>
                  ) : '-'}
                </TableCell>
                <TableCell className="whitespace-nowrap font-mono text-[12px] text-muted-foreground">{timeAgo(dep.created)}</TableCell>
                <TableCell className="px-4">
                  <div className="flex items-center justify-end gap-2">
                    {provider.supports.includes('buildLogs') && (
                      <BuildLogDialog deployment={dep} provider={provider} connectionId={connectionId} />
                    )}
                    {tone === 'redline' && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 gap-1.5 border-redline/50 px-2 text-[12px] text-redline hover:border-redline hover:bg-redline/10 hover:text-redline"
                        onClick={() => navigate(`/auto-medic?deploymentId=${dep.id}`)}
                        title="Open in Auto-Medic"
                      >
                        <Activity className="h-3 w-3" />
                        Auto-Medic
                      </Button>
                    )}
                    <Status tone={tone}>{dep.state}</Status>
                    {dep.url || dep.consoleUrl ? (
                      <a
                        href={dep.url || dep.consoleUrl!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="grid h-7 w-7 place-items-center rounded-sm text-muted-foreground transition-colors duration-150 hover:bg-accent hover:text-foreground"
                        title={dep.url ? 'Open this version' : `Open in ${provider.label}`}
                        aria-label={dep.url ? `Open ${dep.name} deployment` : `Open ${dep.name} deployment in ${provider.label}`}
                      >
                        {dep.url ? <ArrowRight size={14} /> : <ExternalLink size={14} />}
                      </a>
                    ) : (
                      <span className="w-7" />
                    )}
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </Panel>
  );
};
