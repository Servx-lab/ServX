import React, { useState, useEffect, useRef } from 'react';
import { Box, ExternalLink, Globe, Terminal, Loader2 } from 'lucide-react';
import { EmptySheet, Panel, Status } from '@/components/drawing';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { HostingService, ProviderConfig } from '../types';
import type { StateTone } from './HostingCharts';
import { HostingEnvDialog } from '../HostingEnvDialog';
import { canGoBack } from '../providers';
import { RollbackDialog } from './RollbackDialog';
import apiClient from '@/lib/apiClient';

interface ServicesTableProps {
  services: HostingService[];
  provider: ProviderConfig;
  connectionId: string;
  /** Of a team owner, who shares services and logs but not the variables */
  shared: boolean;
  timeAgo: (ts?: number) => string;
  getStateTone: (state: string) => StateTone;
  /** Another version is online now. */
  onChanged: () => void;
}

const SHOWN = 10;

export const ServicesTable: React.FC<ServicesTableProps> = ({
  services,
  provider,
  connectionId,
  shared,
  timeAgo,
  getStateTone,
  onChanged
}) => {
  const providerKey = provider.key;
  const [showAll, setShowAll] = useState(false);
  const [preferredTab, setActiveTab] = useState<'services' | 'logs'>(() => {
    return (localStorage.getItem('servx_preferred_dashboard_view') as 'services' | 'logs') || 'services';
  });
  const supportsLogs = provider.supports.includes('logs');
  const activeTab = supportsLogs ? preferredTab : 'services';

  const handleTabChange = (tab: 'services' | 'logs') => {
    setActiveTab(tab);
    localStorage.setItem('servx_preferred_dashboard_view', tab);
  };

  // Nothing runs in these, and droplets keep their logs to themselves
  const activeLogServices = services.filter(s => !['suspended', 'stopped', 'not deployed'].includes(s.status) && !s.type.startsWith('droplet'));

  const [selectedLogService, setSelectedLogService] = useState<string>(activeLogServices[0]?.id || '');
  const [logs, setLogs] = useState<string[]>([]);
  const [isFetchingLogs, setIsFetchingLogs] = useState(false);
  const logsEndRef = useRef<HTMLDivElement>(null);

  // Update selected log service if services change
  useEffect(() => {
    if (activeLogServices.length > 0 && (!selectedLogService || !activeLogServices.find(s => s.id === selectedLogService))) {
      setSelectedLogService(activeLogServices[0].id);
    }
  }, [activeLogServices, selectedLogService]);

  // Polling engine for logs
  useEffect(() => {
    if (activeTab !== 'logs' || !selectedLogService) return;
    
    setLogs([]); // Clear logs when switching services
    setIsFetchingLogs(true);

    const fetchLogs = async () => {
      try {
        const url = `/connections/hosting/${providerKey}/logs/${encodeURIComponent(selectedLogService)}?connectionId=${encodeURIComponent(connectionId)}`;
      const res = await apiClient.get(url);
        if (res.data && res.data.logs) {
          setLogs(res.data.logs);
        }
      } catch (err: any) {
        const reason = err.response?.data?.message || 'The logs could not be loaded.';
        setLogs((shown) => shown.length && !shown[0].startsWith('[error]') ? shown : [`[error] ${reason} Trying again every 10 seconds.`]);
      } finally {
        setIsFetchingLogs(false);
      }
    };

    fetchLogs();
    const interval = setInterval(fetchLogs, 10000);
    
    return () => clearInterval(interval);
  }, [activeTab, selectedLogService, providerKey, connectionId]);

  // Auto-scroll to bottom without jumping the main page
  useEffect(() => {
    if (logsEndRef.current) {
      const container = logsEndRef.current.parentElement;
      if (container) {
        container.scrollTo({
          top: container.scrollHeight,
          behavior: 'smooth'
        });
      }
    }
  }, [logs]);

  const currentServiceName = activeLogServices.find(s => s.id === selectedLogService)?.name || 'Unknown Service';

  const iconLink = 'grid h-7 w-7 place-items-center rounded-sm text-muted-foreground transition-colors duration-150 hover:bg-accent hover:text-foreground';

  return (
    <Panel bodyClassName="p-0">
      <Tabs value={activeTab} onValueChange={(v) => handleTabChange(v as 'services' | 'logs')}>
        <TabsList className="h-11 w-full overflow-x-auto px-2">
          <TabsTrigger value="services" className="h-11">
            <Box className="h-3.5 w-3.5" />
            Services / Projects
          </TabsTrigger>
          {supportsLogs && (
            <TabsTrigger value="logs" className="h-11">
              <Terminal className="h-3.5 w-3.5" />
              Recent Logs
            </TabsTrigger>
          )}
        </TabsList>
      </Tabs>

      {activeTab === 'services' ? (
        <>
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="px-4">Service Name</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Last Updated</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="px-4"><span className="sr-only">Actions</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {services.length === 0 ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={5} className="py-8 text-center text-sm text-muted-foreground">No services found</TableCell>
              </TableRow>
            ) : services.slice(0, showAll ? undefined : SHOWN).map(svc => {
              return (
                <TableRow key={svc.id}>
                  <TableCell className="px-4">
                    <span className="block max-w-[200px] truncate font-medium">{svc.name}</span>
                  </TableCell>
                  <TableCell className="whitespace-nowrap font-mono text-[12px] text-muted-foreground">{svc.type || 'Unknown'}</TableCell>
                  <TableCell className="whitespace-nowrap font-mono text-[12px] text-muted-foreground">{timeAgo(svc.updatedAt)}</TableCell>
                  <TableCell>
                    <Status tone={getStateTone(svc.status)}>{svc.status}</Status>
                  </TableCell>
                  <TableCell className="px-4">
                    <div className="flex items-center justify-end gap-1">
                      {/* A droplet is a server and has no versions */}
                      {canGoBack(provider.key) && !shared && !svc.type?.startsWith('droplet') && (
                        <RollbackDialog service={{ connectionId, serviceId: svc.id, name: svc.name }} onChanged={onChanged} />
                      )}

                      {provider.supports.includes('variables') && !shared ? (
                        <HostingEnvDialog
                          provider={provider}
                          connectionId={connectionId}
                          serviceId={svc.id}
                          serviceName={svc.name}
                        />
                      ) : null}

                      {svc.url ? (
                        <a
                          href={svc.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={iconLink}
                          title="View Live App"
                          aria-label={`View ${svc.name} live app`}
                        >
                          <Globe size={14} />
                        </a>
                      ) : (
                        <span aria-hidden className="h-7 w-7" />
                      )}

                      {svc.consoleUrl ? (
                        <a
                          href={svc.consoleUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={iconLink}
                          title={`Open in ${provider.label}`}
                          aria-label={`Open ${svc.name} in ${provider.label}`}
                        >
                          <ExternalLink size={14} />
                        </a>
                      ) : (
                        <span aria-hidden className="h-7 w-7" />
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
        {services.length > SHOWN && (
          <div className="flex justify-center border-t px-4 py-2.5">
            <Button variant="link" size="sm" className="h-auto px-0 py-0.5" onClick={() => setShowAll(!showAll)}>
              {showAll ? 'Show fewer' : `Show all ${services.length}`}
            </Button>
          </div>
        )}
        </>
      ) : activeLogServices.length === 0 ? (
        <div className="p-4">
          <EmptySheet icon={Terminal} title="No active services available for logging.">
            Services that are not running do not write logs.
          </EmptySheet>
        </div>
      ) : (
        <div className="p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            {activeLogServices.length > 1 ? (
              <Select value={selectedLogService} onValueChange={setSelectedLogService}>
                <SelectTrigger className="h-8 w-auto min-w-44 gap-2 text-[13px]" aria-label="Service">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {activeLogServices.map(s => (
                    <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <span className="font-mono text-[12px] text-muted-foreground">{currentServiceName} · Logs</span>
            )}
            {isFetchingLogs && <Loader2 size={14} className="animate-spin text-muted-foreground" aria-label="Loading logs" />}
          </div>

          {/* Terminal body */}
          <div className="max-h-[400px] min-h-[200px] space-y-1.5 overflow-y-auto rounded-sm border bg-secondary p-3 font-mono text-[12px]">
            <div className="font-medium text-note">$ Logs for {currentServiceName}, refreshed every 10 seconds</div>

            {logs.length === 0 && !isFetchingLogs ? (
              <div className="mt-2 text-muted-foreground">No logs loaded.</div>
            ) : (
              logs.map((log, i) => (
                <div key={i} className="whitespace-pre-wrap break-all leading-relaxed">
                  <span className={cn(log.startsWith('[system]') ? 'text-note' : log.startsWith('[error]') ? 'text-redline' : 'text-foreground')}>
                    {log}
                  </span>
                </div>
              ))
            )}
            <div ref={logsEndRef} />
          </div>
        </div>
      )}
    </Panel>
  );
};
