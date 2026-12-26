import type { ElementType, ReactNode } from 'react';
import { CheckCircle2, Code2, ExternalLink, GitCommitHorizontal, RefreshCw, Stethoscope, Terminal, Undo2 } from 'lucide-react';
import { formatDistanceStrict } from 'date-fns';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Caps, Panel, Status } from '@/components/drawing';
import { RollbackDialog } from '@/features/hosting/components/RollbackDialog';
import { canGoBack } from '@/features/hosting/providers';
import { cn } from '@/lib/utils';
import { useIncidentActions } from './hooks';
import { isBeingRead, nameOf } from './incidents';
import type { CommitInfo, Incident } from './types';

const wrap = 'whitespace-pre-wrap break-words [overflow-wrap:anywhere]';
const link = 'underline decoration-line-strong underline-offset-4 hover:decoration-current';

const PanelTitle = ({ icon: Icon, children }: { icon: ElementType; children: ReactNode }) => (
  <span className="flex items-center gap-2">
    <Icon className="h-4 w-4 text-muted-foreground" />
    {children}
  </span>
);

const Fact = ({ name, children }: { name: string; children: ReactNode }) => (
  <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-3 border-b py-2 first:pt-0 last:border-b-0 last:pb-0">
    <dt>
      <Caps>{name}</Caps>
    </dt>
    <dd className={cn('text-[13px]', wrap)}>{children}</dd>
  </div>
);

const Commit = ({ commit }: { commit: CommitInfo }) => (
  <>
    <a href={commit.url} target="_blank" rel="noreferrer" className={cn('font-mono text-[12px]', link)}>
      {commit.sha.slice(0, 7)}
    </a>{' '}
    {commit.message}
    <span className="block text-muted-foreground">
      by {commit.author}, {new Date(commit.date).toLocaleString()}
    </span>
  </>
);

export function IncidentDetail({ incident }: { incident: Incident }) {
  const { setStatus, readAgain, check } = useIncidentActions();
  const { diagnosis, commit, suspect, changedFiles = [], repo, branch, url, detectedAt, fixed, source, serviceId, production } = incident.metadata;
  const isFixed = incident.status === 'RESOLVED';
  const reading = isBeingRead(incident) || readAgain.isPending;
  const place = diagnosis?.file && `${diagnosis.file}${diagnosis.line ? `:${diagnosis.line}` : ''}`;
  const failed = (doing: string) => () => toast.error(`${doing} did not work. Try again.`);

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
          <h2 className="text-lg font-semibold tracking-[-0.01em]">{nameOf(incident)}</h2>
          {isFixed ? <Status tone="approved">Fixed</Status> : <Status tone={incident.severity === 'critical' ? 'redline' : 'hold'}>Open</Status>}
          <time className="font-mono text-[12px] text-muted-foreground" dateTime={incident.timestamp}>
            {new Date(incident.timestamp).toLocaleString()}
          </time>
        </div>
        <div className="flex flex-wrap gap-2">
          {production !== false && canGoBack(source) && serviceId && incident.connection_id && (
            <RollbackDialog key={incident.id} over={isFixed} service={{ connectionId: incident.connection_id, serviceId, name: nameOf(incident) }} failedAt={Date.parse(incident.timestamp)} onChanged={() => check.mutate()} />
          )}
          {url && (
            <Button size="sm" variant="outline" asChild>
              <a href={url} target="_blank" rel="noreferrer">
                <ExternalLink /> Open the run
              </a>
            </Button>
          )}
          {/* What a later run fixed would be closed again at the next check */}
          {(!isFixed || fixed?.byUser) && (
            <Button
              size="sm"
              variant="outline"
              disabled={setStatus.isPending}
              onClick={() => setStatus.mutate({ id: incident.id, status: isFixed ? 'ACTIVE' : 'RESOLVED' }, { onError: failed('Changing this') })}
            >
              {isFixed ? <Undo2 /> : <CheckCircle2 />}
              {isFixed ? 'Open again' : 'Mark as fixed'}
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Panel title={<PanelTitle icon={Terminal}>Error</PanelTitle>} description={diagnosis?.step} bodyClassName="max-h-96 overflow-auto">
          <div className="flex flex-col gap-3">
            <p className={cn('rounded-sm border border-redline/50 bg-redline/10 p-3 font-mono text-[12px] font-semibold text-redline', wrap)}>{incident.error_message}</p>
            {incident.error_stack && <p className={cn('rounded-sm border bg-secondary p-3 font-mono text-[12px] leading-relaxed', wrap)}>{incident.error_stack}</p>}
          </div>
        </Panel>

        <Panel title={<PanelTitle icon={Stethoscope}>Diagnosis</PanelTitle>} bodyClassName="max-h-96 overflow-auto">
          {reading ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
              <RefreshCw className="h-4 w-4 animate-spin" /> Reading the log…
            </p>
          ) : (
            <div className="flex flex-col items-start gap-3">
              <p className={cn('text-sm leading-relaxed', wrap)}>{incident.diagnosis}</p>
              {place && (
                <p className={cn('font-mono text-[12px]', wrap)}>
                  {diagnosis?.fileUrl ? (
                    <a href={diagnosis.fileUrl} target="_blank" rel="noreferrer" className={link}>
                      {place}
                    </a>
                  ) : (
                    place
                  )}
                </p>
              )}
              <Button size="sm" variant="outline" onClick={() => readAgain.mutate(incident.id, { onError: failed('Reading the log') })}>
                <RefreshCw /> Read the log again
              </Button>
            </div>
          )}
        </Panel>

        <Panel title={<PanelTitle icon={GitCommitHorizontal}>Context</PanelTitle>} bodyClassName="max-h-96 overflow-auto">
          <dl>
            {commit && (
              <Fact name="Commit">
                <Commit commit={commit} />
              </Fact>
            )}
            {suspect && (
              <Fact name="Last change">
                <Commit commit={suspect} />
              </Fact>
            )}
            {repo && <Fact name="Repository">{repo}</Fact>}
            {branch && <Fact name="Branch">{branch}</Fact>}
            {changedFiles.length > 0 && (
              <Fact name="Changed">
                <span className="font-mono text-[12px]">{changedFiles.join('\n')}</span>
              </Fact>
            )}
            {detectedAt && <Fact name="Noticed">{formatDistanceStrict(new Date(detectedAt), new Date(incident.timestamp))} after it failed</Fact>}
            {isFixed && fixed && (
              <Fact name="Fixed">
                {fixed.how} {new Date(fixed.at).toLocaleString()}
                {fixed.url && (
                  <>
                    {' '}
                    <a href={fixed.url} target="_blank" rel="noreferrer" className={link}>
                      Open it
                    </a>
                  </>
                )}
              </Fact>
            )}
          </dl>
        </Panel>

        <Panel title={<PanelTitle icon={Code2}>Suggested fix</PanelTitle>} bodyClassName="max-h-96 overflow-auto">
          <p className={cn('text-sm leading-relaxed', wrap)}>{reading ? 'This follows once the log is read.' : incident.suggested_fix || 'There is no suggestion for this failure.'}</p>
        </Panel>
      </div>
    </div>
  );
}
