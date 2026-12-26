import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, CircleAlert, ExternalLink, Loader2, Undo2 } from 'lucide-react';
import { toast } from 'sonner';

import { Status } from '@/components/drawing';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { cn } from '@/lib/utils';
import { getRollback, getVersions, startRollback, type ServiceRef } from '../api';
import type { HostingVersion } from '../types';
import { isNewer, nameOfVersion, suggested, whenMade } from '../versions';

interface RollbackDialogProps {
  service: ServiceRef;
  /** When the deployment failed that led here, in milliseconds. */
  failedAt?: number;
  /** There is no reason to go back any more. What the user started or reads stays until they close it. */
  over?: boolean;
  /** Something changed at the provider. */
  onChanged?: () => void;
}

const reasonOf = (error: unknown) => (error as { response?: { data?: { message?: string } } } | null)?.response?.data?.message;

const Version = ({ version, chosen }: { version: HostingVersion; chosen: boolean }) => (
  <li>
    <label
      className={cn(
        'grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3 px-3 py-2.5',
        version.online || version.refused ? 'cursor-default' : 'cursor-pointer hover:bg-accent/60',
        chosen && 'bg-accent'
      )}
    >
      <RadioGroupItem value={version.id} disabled={version.online || !!version.refused} className="mt-0.5" />
      <span className={cn('min-w-0', version.refused && 'text-muted-foreground')}>
        <span className="block break-words text-sm [overflow-wrap:anywhere]">{version.commit ?? 'Without a commit message'}</span>
        <span className="block font-mono text-[12px] text-muted-foreground">{[whenMade(version), version.sha?.slice(0, 7)].filter(Boolean).join(' · ')}</span>
        {version.refused && !version.online && <span className="block text-[12px] text-muted-foreground">{version.refused}</span>}
      </span>
      {version.online && <Status tone="approved">Online</Status>}
    </label>
  </li>
);

/** The versions of a service that worked, and the button that puts one of them online again. */
export function RollbackDialog({ service, failedAt, over, onChanged }: RollbackDialogProps) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string>();
  const [run, setRun] = useState<{ version: HostingVersion; ref: string; back: boolean }>();
  const key = ['hosting', 'versions', service.connectionId, service.serviceId];

  const list = useQuery({
    queryKey: key,
    queryFn: () => getVersions(service),
    enabled: open && !run,
    retry: false,
    staleTime: 0,
    refetchInterval: ({ state }) => (state.data?.deploying ? 5000 : false),
  });
  const versions = list.data?.versions ?? [];
  const online = versions.find((v) => v.online);
  const chosen = versions.find((v) => v.id === picked && !v.online && !v.refused) ?? suggested(versions);

  const start = useMutation({
    mutationFn: (version: HostingVersion) => startRollback({ ...service, versionId: version.id }),
    onSuccess: (ref, version) => setRun({ version, ref, back: !isNewer(version, online) }),
    onError: () => void list.refetch(),
  });

  // Goes on while the window is closed
  const progress = useQuery({
    queryKey: ['hosting', 'rollback', service.connectionId, service.serviceId, run?.ref, run?.version.id],
    queryFn: () => getRollback(service, run!.version.id, run!.ref),
    enabled: !!run,
    retry: false,
    refetchInterval: ({ state }) => (state.data && state.data.state !== 'running' ? false : 3000),
  });
  const state = run && (progress.data?.state ?? 'running');

  useEffect(() => {
    if (!run || !state || state === 'running') return;
    onChanged?.();
    if (open) return;
    again();
    if (state === 'done') toast.success(`${service.name}: ${nameOfVersion(run.version)} is online`);
    else toast.error(`${service.name}: ${nameOfVersion(run.version)} did not go online`);
    // Told once, when it ends
  }, [state]);

  const show = (next: boolean) => {
    // What ended is over once the window was closed
    if (!next && state && state !== 'running') again();
    setOpen(next);
  };
  const again = () => {
    queryClient.removeQueries({ queryKey: key }); // the version online is another one now
    setRun(undefined);
    setPicked(undefined);
    start.reset();
  };

  if (over && !open && !run) return null;
  return (
    <Dialog open={open} onOpenChange={show}>
      <Button type="button" variant="outline" size="sm" className="h-7 shrink-0 gap-1.5 px-2 text-[12px]" onClick={() => show(true)} aria-label={`Roll back ${service.name}`}>
        {state === 'running' ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> : <Undo2 className="h-3 w-3" aria-hidden />}
        Roll back
      </Button>
      <DialogContent className="flex max-h-[85vh] max-w-xl flex-col gap-0 overflow-hidden p-0 sm:max-w-xl">
        <DialogHeader className="px-6 pb-4 pt-6">
          <DialogTitle className="text-left">Roll back {service.name}</DialogTitle>
          <DialogDescription className="text-left">{run ? nameOfVersion(run.version) : 'Choose the version visitors should see.'}</DialogDescription>
        </DialogHeader>

        <div className="min-h-32 flex-1 overflow-y-auto border-y px-6 py-4">
          {run ? (
            <div role="status" className="flex items-start gap-3 text-sm">
              {state === 'running' && <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-muted-foreground" />}
              {state === 'done' && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-approved" />}
              {state === 'failed' && <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-redline" />}
              <div className="min-w-0 space-y-2 break-words">
                {state === 'running' && (
                  <>
                    <p>{list.data?.label} is putting this version online…</p>
                    <p className="text-muted-foreground">
                      {progress.isError ? `ServX cannot see how far it is right now: ${reasonOf(progress.error) ?? 'no answer'} It asks again.` : 'You can close this window. ServX tells you when it is done, as long as this page is open.'}
                    </p>
                  </>
                )}
                {state === 'done' && (
                  <>
                    <p>This version is online now.</p>
                    {run.back && <p className="text-muted-foreground">What was wrong is still in your code. Repair it there before the next deployment.</p>}
                  </>
                )}
                {state === 'failed' && (
                  <>
                    <p>This version did not go online. {progress.data?.error}</p>
                    <p className="text-muted-foreground">Look at the build log in the list of deployments, or choose another version.</p>
                  </>
                )}
              </div>
            </div>
          ) : list.isPending ? (
            <p className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground" role="status">
              <Loader2 className="h-4 w-4 animate-spin" /> Looking for earlier versions…
            </p>
          ) : list.isError ? (
            <p className="text-sm text-redline" role="alert">{reasonOf(list.error) ?? 'The versions could not be loaded.'}</p>
          ) : (
            <div className="space-y-4 text-sm">
              {start.isError && <p className="text-redline" role="alert">{reasonOf(start.error) ?? 'The server did not answer. Look at which version is online before you try again.'}</p>}
              {failedAt && online?.created && online.created < failedAt && (
                <p className="rounded-sm border bg-secondary p-3">The failed deployment never went online. Visitors still see the version marked “Online”.</p>
              )}
              {list.data.held && <p className="rounded-sm border bg-secondary p-3">{list.data.held}</p>}
              {list.data.deploying && <p className="rounded-sm border bg-secondary p-3">A deployment is running right now. It can replace the version you choose.</p>}
              {versions.length ? (
                <RadioGroup value={chosen?.id ?? ''} onValueChange={setPicked} aria-label="Versions">
                  <ul className="divide-y rounded-sm border">
                    {versions.map((version) => <Version key={version.id} version={version} chosen={version.id === chosen?.id} />)}
                  </ul>
                </RadioGroup>
              ) : (
                <p className="py-6 text-center text-muted-foreground">No deployment of this service has worked yet.</p>
              )}
              {versions.length > 0 && !chosen && <p className="text-muted-foreground">There is no other version that can go online.</p>}
              {chosen && (
                <div>
                  <p className="font-medium">What happens</p>
                  <ul className="mt-1 list-disc space-y-1 pl-5 text-[13px] text-muted-foreground">
                    {list.data.effects.map((effect) => <li key={effect}>{effect}</li>)}
                    <li>Your database stays as it is. If a later version changed it, the earlier one may not fit it any more.</li>
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-4">
          {list.data?.consoleUrl ? (
            <a href={list.data.consoleUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 text-[13px] underline underline-offset-4">
              <ExternalLink className="h-3.5 w-3.5" /> Open in {list.data.label}
            </a>
          ) : <span />}
          <span className="flex flex-wrap justify-end gap-2">
            {state === 'failed' && <Button size="sm" variant="outline" onClick={again}>Choose another</Button>}
            <Button size="sm" variant={run ? 'default' : 'ghost'} onClick={() => show(false)}>{run ? 'Close' : 'Cancel'}</Button>
            {!run && chosen && (
              <Button size="sm" disabled={start.isPending || list.isError} onClick={() => start.mutate(chosen)}>
                {start.isPending && <Loader2 className="animate-spin" />}
                {isNewer(chosen, online) ? 'Put this version online' : 'Go back to this version'}
              </Button>
            )}
          </span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
