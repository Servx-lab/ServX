import React, { useState, useEffect, useRef } from 'react';
import { Box, ExternalLink, Globe, Terminal, Loader2 } from 'lucide-react';
import { EmptySheet, Panel, Status } from '@/components/drawing';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { ServiceItem } from '../types';
import type { StateTone } from './HostingCharts';
import { HostingEnvDialog } from '../HostingEnvDialog';
import apiClient from '@/lib/apiClient';

interface ServicesTableProps {
  services: ServiceItem[];
  providerKey: string;
  connectionId: string;
  supportsEnvManager: boolean;
  timeAgo: (ts: number) => string;
  getStateTone: (state: string) => StateTone;
}

const getProjectConsoleUrl = (provider: string, serviceName: string, serviceId: string) => {
  const p = provider.toLowerCase();
  if (p === 'vercel') {
    return `https://vercel.com/dashboard/projects/${serviceName}`;
  }
  if (p === 'render') {
    // If it's render, let's link to the render dashboard
    return `https://dashboard.render.com`;
  }
  if (p === 'railway') {
    return `https://railway.app/project/${serviceId}`;
  }
  if (p === 'fly') {
    return `https://fly.io/apps/${serviceName}`;
  }
  if (p === 'digitalocean') {
    return `https://cloud.digitalocean.com/apps/${serviceId}`;
  }
  return null;
};

export const ServicesTable: React.FC<ServicesTableProps> = ({
  services,
  providerKey,
  connectionId,
  supportsEnvManager,
  timeAgo,
  getStateTone
}) => {
  const [preferredTab, setActiveTab] = useState<'services' | 'logs'>(() => {
    return (localStorage.getItem('servx_preferred_dashboard_view') as 'services' | 'logs') || 'services';
  });
  // Render is the only provider whose logs the API can read
  const supportsLogs = providerKey === 'render';
  const activeTab = supportsLogs ? preferredTab : 'services';

  const handleTabChange = (tab: 'services' | 'logs') => {
    setActiveTab(tab);
    localStorage.setItem('servx_preferred_dashboard_view', tab);
  };

  // Filter out suspended projects from logs UI
  const activeLogServices = services.filter(s => s.status.toLowerCase() !== 'suspended');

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
      } catch (err) {
        console.error('Failed to fetch logs', err);
        setLogs((shown) => shown.length ? shown : ['[error] The logs could not be loaded. Trying again every 10 seconds.']);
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
            ) : services.map(svc => {
              const consoleLink = getProjectConsoleUrl(providerKey, svc.name, svc.id);
              return (
                <TableRow key={svc.id}>
                  <TableCell className="px-4">
                    <span className="block max-w-[200px] truncate font-medium">{svc.name}</span>
                  </TableCell>
                  <TableCell className="whitespace-nowrap font-mono text-[12px] text-muted-foreground">{svc.type || 'Unknown'}</TableCell>
                  <TableCell className="whitespace-nowrap font-mono text-[12px] text-muted-foreground">{svc.updatedAt ? timeAgo(svc.updatedAt) : '-'}</TableCell>
                  <TableCell>
                    <Status tone={getStateTone(svc.status)}>{svc.status}</Status>
                  </TableCell>
                  <TableCell className="px-4">
                    <div className="flex items-center justify-end gap-1">
                      {supportsEnvManager ? (
                        <HostingEnvDialog
                          providerKey={providerKey}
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

                      {consoleLink ? (
                        <a
                          href={consoleLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={iconLink}
                          title={`Open project in ${providerKey} dashboard`}
                          aria-label={`Open ${svc.name} in ${providerKey} dashboard`}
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
      ) : activeLogServices.length === 0 ? (
        <div className="p-4">
          <EmptySheet icon={Terminal} title="No active services available for logging.">
            Suspended projects do not emit logs.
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
            <div className="font-medium text-note">$ Logs for {currentServiceName}, last 7 days, refreshed every 10 seconds</div>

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
