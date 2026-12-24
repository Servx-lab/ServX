import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2, ScrollText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CopyButton } from '@/components/vendor/arc/copy-button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { getDeploymentLogs } from '../api';
import type { HostingDeployment, ProviderConfig } from '../types';

interface BuildLogDialogProps {
  deployment: HostingDeployment;
  provider: ProviderConfig;
  connectionId: string;
}

/** What the provider wrote while it built and started this deployment. */
export function BuildLogDialog({ deployment, provider, connectionId }: BuildLogDialogProps) {
  const [open, setOpen] = useState(false);
  const running = ['BUILDING', 'QUEUED'].includes(deployment.state);
  const { data: lines, error, isPending } = useQuery({
    queryKey: ['hosting', 'build-log', provider.key, deployment.id, deployment.state],
    queryFn: () => getDeploymentLogs(provider.key, deployment.id, deployment.serviceId ?? '', connectionId),
    enabled: open,
    retry: false,
    refetchInterval: running ? 5000 : false,
  });
  const reason = (error as { response?: { data?: { message?: string } } } | null)?.response?.data?.message;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-7 shrink-0 gap-1.5 px-2 text-[12px]"
        onClick={() => setOpen(true)}
        aria-label={`Build log of ${deployment.name}`}
      >
        <ScrollText className="h-3 w-3" aria-hidden />
        Log
      </Button>
      <DialogContent className="flex max-h-[85vh] max-w-3xl flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
        <DialogHeader className="px-6 pb-3 pt-6">
          <DialogTitle className="text-left">Build log</DialogTitle>
          <DialogDescription className="break-words text-left font-mono text-[12px]">
            {[deployment.name, deployment.commit].filter(Boolean).join(' · ')}
          </DialogDescription>
          {deployment.error && <p className="text-left text-[13px] text-redline">{deployment.error}</p>}
        </DialogHeader>
        <div className="flex items-center justify-between gap-3 border-y px-6 py-2.5">
          {deployment.consoleUrl ? (
            <a href={deployment.consoleUrl} target="_blank" rel="noopener noreferrer" className="text-[13px] underline underline-offset-4">
              Open in {provider.label}
            </a>
          ) : <span />}
          <CopyButton value={(lines ?? []).join('\n')} label="Copy log" disabled={!lines?.length} />
        </div>
        <div className="min-h-40 flex-1 overflow-auto bg-secondary px-6 py-4 font-mono text-[12px] leading-relaxed">
          {isPending ? (
            <p className="flex items-center justify-center gap-2 py-10 text-muted-foreground" role="status">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading…
            </p>
          ) : error ? (
            <p className="text-redline" role="alert">{reason ?? 'The build log could not be loaded.'}</p>
          ) : lines?.length ? (
            lines.map((line, i) => <div key={i} className="whitespace-pre-wrap break-all">{line}</div>)
          ) : (
            <p className="text-muted-foreground">{running ? 'Nothing written yet.' : `${provider.label} keeps no build log of this deployment any more.`}</p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
