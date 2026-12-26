import { useEffect, useRef, useState, type FormEvent } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { BellRing, ExternalLink, Globe, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';

import { EmptySheet, Panel, Status } from '@/components/drawing';
import { RollbackDialog } from '@/features/hosting/components/RollbackDialog';
import { canGoBack } from '@/features/hosting/providers';
import { PageLayout } from '@/components/layout/PageLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useAlertChannels } from '@/features/alerts/hooks';
import { cn } from '@/lib/utils';
import type { Monitor, MonitorInput, UptimeEvent } from './api';
import { daysUntil, lasting, milliseconds } from './history';
import { useSuggestions, useUptime, useUptimeActions } from './hooks';
import { AnswerStrip, DayStrip } from './Strip';

const reasonOf = (err: any): string => err?.response?.data?.message ?? 'ServX could not be reached. Try again in a moment.';
const ago = (date: string) => formatDistanceToNow(new Date(date), { addSuffix: true });
const moment = (date: string) => new Date(date).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function StateTag({ monitor }: { monitor: Monitor }) {
  if (!monitor.enabled) return <Status tone="neutral">Paused</Status>;
  if (monitor.state === 'waiting') return <Status tone="neutral">First check</Status>;
  if (monitor.state === 'down') return <Status tone="redline">Down</Status>;
  return monitor.unsure ? <Status tone="hold">Checking again</Status> : <Status tone="approved">Up</Status>;
}

function Certificate({ ends, now }: { ends: string; now: number }) {
  const days = daysUntil(ends, now);
  const date = new Date(ends).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  return (
    <span className={cn(days < 0 ? 'text-redline' : days < 14 && 'text-hold')}>
      certificate {days < 0 ? 'ended' : 'until'} {date}
      {days >= 0 && ` (${days === 0 ? 'less than a day' : days === 1 ? '1 day' : `${days} days`})`}
    </span>
  );
}

/** What counts as working. The same fields for a new address and one that is changed. */
function Conditions({ id, status, text, onStatus, onText }: { id: string; status: string; text: string; onStatus: (value: string) => void; onText: (value: string) => void }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-status`}>Expected status</Label>
        <Input id={`${id}-status`} inputMode="numeric" pattern="[2-5][0-9][0-9]" title="A number from 200 to 599" value={status} onChange={(e) => onStatus(e.target.value)} placeholder="200 to 399" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-text`}>Text on the page</Label>
        <Input id={`${id}-text`} maxLength={200} value={text} onChange={(e) => onText(e.target.value)} placeholder="Any" />
      </div>
    </div>
  );
}

const conditions = (status: string, text: string) => ({ expectStatus: status.trim() ? Number(status) : null, expectText: text.trim() || null });

function EditForm({ monitor, onDone }: { monitor: Monitor; onDone: () => void }) {
  const { update } = useUptimeActions();
  const [name, setName] = useState(monitor.name);
  const [status, setStatus] = useState(String(monitor.expectStatus ?? ''));
  const [text, setText] = useState(monitor.expectText ?? '');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    update.mutate({ id: monitor.id, name: name.trim(), ...conditions(status, text) }, { onSuccess: onDone });
  };
  return (
    <form onSubmit={submit} className="mt-3 space-y-3 rounded-sm border bg-background p-3">
      <div className="space-y-1.5">
        <Label htmlFor={`${monitor.id}-name`}>Name</Label>
        <Input id={`${monitor.id}-name`} required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <Conditions id={monitor.id} status={status} text={text} onStatus={setStatus} onText={setText} />
      {update.isError && <p role="alert" className="text-[13px] text-redline">{reasonOf(update.error)}</p>}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={update.isPending || !name.trim()}>Save</Button>
        <Button type="button" size="sm" variant="outline" onClick={onDone}>Cancel</Button>
      </div>
    </form>
  );
}

function MonitorRow({ monitor, now, chosen }: { monitor: Monitor; now: number; chosen: boolean }) {
  const { update, remove } = useUptimeActions();
  const [editing, setEditing] = useState(false);
  const row = useRef<HTMLLIElement>(null);
  // Alerts link to the address they are about
  useEffect(() => {
    if (chosen) row.current?.scrollIntoView({ block: 'center' });
  }, [chosen]);

  const { enabled, state, reason, since, answerMs, checkedAt, certExpires } = monitor;
  const facts = [
    enabled && state === 'up' && answerMs !== null && `answers in ${milliseconds(answerMs)}`,
    enabled && checkedAt && `checked ${ago(checkedAt)}`,
  ].filter(Boolean);

  return (
    <li ref={row} className={cn('border-b px-4 py-4 last:border-b-0', chosen && 'bg-accent/60')}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <span className="flex flex-wrap items-center gap-2">
            <span className="break-words text-sm font-semibold">{monitor.name}</span>
            <StateTag monitor={monitor} />
          </span>
          <a href={monitor.url} target="_blank" rel="noreferrer" className="mt-1 inline-flex max-w-full items-center gap-1 text-muted-foreground hover:text-foreground">
            <span className="truncate font-mono text-[11px]">{monitor.url}</span>
            <ExternalLink className="h-3 w-3 shrink-0" />
          </a>
          <p className="mt-0.5 text-[13px] text-muted-foreground">
            {facts.join(' · ')}
            {certExpires && enabled && <>{facts.length > 0 && ' · '}<Certificate ends={certExpires} now={now} /></>}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Switch
            aria-label={`Watch ${monitor.name}`}
            checked={update.isPending ? update.variables?.enabled ?? enabled : enabled}
            disabled={update.isPending}
            onCheckedChange={(on) => update.mutate({ id: monitor.id, enabled: on }, { onError: (err) => toast.error('Not changed', { description: reasonOf(err) }) })}
          />
          <Button size="sm" variant="outline" className="px-2" aria-label={`Change ${monitor.name}`} aria-expanded={editing} onClick={() => setEditing(!editing)}>
            <Pencil className="h-4 w-4" />
          </Button>
          <Button
            size="sm"
            variant="outline"
            aria-label={`Remove ${monitor.name}`}
            disabled={remove.isPending}
            className="px-2 text-redline hover:border-redline hover:bg-redline/10 hover:text-redline"
            onClick={() => {
              if (window.confirm(`Remove ${monitor.name}? Its history is deleted too.`)) remove.mutate(monitor.id, { onError: (err) => toast.error('Not removed', { description: reasonOf(err) }) });
            }}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {enabled && reason && (
        <p role="status" className={cn('mt-2 text-[13px]', state === 'down' ? 'text-redline' : 'text-hold')}>
          {reason}
          {state === 'down' && since && ` Down for ${lasting(now - Date.parse(since))}.`}
        </p>
      )}
      {editing && <EditForm monitor={monitor} onDone={() => setEditing(false)} />}

      <div className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2">
        <DayStrip days={monitor.days} now={now} />
        <AnswerStrip hours={monitor.hours} now={now} />
      </div>
    </li>
  );
}

function AddAddress({ full, limit }: { full: boolean; limit: number }) {
  const { add } = useUptimeActions();
  const { data: suggestions = [] } = useSuggestions();
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [status, setStatus] = useState('');
  const [text, setText] = useState('');
  const watch = (input: MonitorInput) =>
    add.mutate(input, {
      onSuccess: (monitor) => {
        toast.success(`${monitor.name} is watched now`, { description: 'The first answer appears in a few seconds.' });
        if (input.url !== url) return;
        setUrl('');
        setName('');
        setStatus('');
        setText('');
      },
    });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    watch({ url, name: name.trim() || undefined, ...conditions(status, text) });
  };

  return (
    <Panel title="Watch an address" description={full ? `You watch ${limit} addresses, which is the most.` : 'ServX looks at it about once a minute.'} className="self-start">
      <form onSubmit={submit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="uptime-url">Address</Label>
          <Input id="uptime-url" required inputMode="url" autoComplete="off" autoCapitalize="none" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com" />
        </div>
        <details>
          <summary className="cursor-pointer text-[13px] text-muted-foreground hover:text-foreground">More options</summary>
          <div className="mt-3 space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="uptime-name">Name</Label>
              <Input id="uptime-name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Shop" />
            </div>
            <Conditions id="uptime" status={status} text={text} onStatus={setStatus} onText={setText} />
          </div>
        </details>
        {add.isError && <p role="alert" className="text-[13px] text-redline">{reasonOf(add.error)}</p>}
        <Button type="submit" className="w-full" disabled={add.isPending || full || !url.trim()}>
          {add.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
          Watch
        </Button>
      </form>

      {!full && suggestions.length > 0 && (
        <div className="mt-5 border-t pt-4">
          <h3 className="text-[13px] font-medium">Addresses you have</h3>
          <ul className="mt-2 max-h-80 overflow-y-auto">
            {suggestions.map((s) => (
              <li key={s.url} className="flex items-center gap-2 border-b py-2 last:border-b-0">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px]">{s.name}</span>
                  <span className="block truncate font-mono text-[11px] text-muted-foreground">{new URL(s.url).host} · {s.from}</span>
                </span>
                <Button size="sm" variant="outline" className="px-2" aria-label={`Watch ${s.name}`} disabled={add.isPending} onClick={() => watch({ url: s.url, name: s.name })}>
                  <Plus className="h-4 w-4" />
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Panel>
  );
}

function EventRow({ event, now }: { event: UptimeEvent; now: number }) {
  const { kind, startedAt, endedAt, endedHow, deployment } = event;
  const long = lasting((endedAt ? Date.parse(endedAt) : now) - Date.parse(startedAt));
  const title =
    kind === 'certificate'
      ? endedAt ? `${event.name} got a new certificate` : `The certificate of ${event.name} ends soon`
      : endedAt ? `${event.name} was down for ${long}` : `${event.name} has been down for ${long}`;
  return (
    <li className="grid grid-cols-[5.25rem_minmax(0,1fr)_auto] items-start gap-3 border-b px-4 py-2.5 last:border-b-0">
      {endedHow === 'fixed' ? <Status tone="approved" className="mt-0.5 justify-self-start">Over</Status>
        : endedAt ? <Status tone="neutral" className="mt-0.5 justify-self-start">Stopped</Status>
        : <Status tone={kind === 'down' ? 'redline' : 'hold'} className="mt-0.5 justify-self-start">Now</Status>}
      <span className="min-w-0 text-sm">
        <span className="block break-words">{title}</span>
        <span className="block break-words text-[13px] text-muted-foreground">{event.reason}</span>
        {deployment && (
          <span className="block break-words text-[13px] text-muted-foreground">
            {lasting(Date.parse(startedAt) - Date.parse(deployment.at))} after{' '}
            {deployment.url ? <a href={deployment.url} target="_blank" rel="noreferrer" className="underline decoration-line-strong underline-offset-4 hover:decoration-foreground">{deployment.sha?.slice(0, 7) ?? 'a deployment'}</a> : 'a deployment'}{' '}
            went live{deployment.message && `: ${deployment.message.split('\n')[0]}`}
          </span>
        )}
        {deployment?.connectionId && deployment.serviceId && canGoBack(deployment.provider) && (
          <span className="mt-1.5 block empty:hidden">
            <RollbackDialog over={!!endedAt} service={{ connectionId: deployment.connectionId, serviceId: deployment.serviceId, name: deployment.name }} />
          </span>
        )}
      </span>
      <time className="whitespace-nowrap font-mono text-[11px] text-muted-foreground" dateTime={startedAt}>{moment(startedAt)}</time>
    </li>
  );
}

/** Uptime: is each address up, how fast does it answer, and when does its certificate end. */
export default function UptimePage() {
  const { data, isError, dataUpdatedAt } = useUptime();
  const { data: channels } = useAlertChannels();
  const [params] = useSearchParams();
  const now = Math.max(dataUpdatedAt, Date.now());
  const monitors = data?.monitors ?? [];
  const watched = monitors.filter((m) => m.enabled);
  const down = watched.filter((m) => m.state === 'down').length;
  const summary = !watched.length ? undefined : down ? `${down} of ${watched.length} down` : watched.some((m) => m.state === 'waiting') ? 'Checking…' : watched.length === 1 ? 'It is up' : `All ${watched.length} are up`;

  return (
    <PageLayout title="Uptime" subtitle="Whether your sites are up, how fast they answer, and when their certificates end." fullWidth>
      <div className="grid w-full animate-sheet-in gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-5">
          {channels && !channels.some((c) => c.enabled) && monitors.length > 0 && (
            <p className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border bg-card px-4 py-3 text-[13px] text-muted-foreground">
              <BellRing className="h-4 w-4 shrink-0" />
              <span className="min-w-0 flex-1 basis-56">Outages are only shown here so far. Connect Slack, Discord or Telegram to be told about them.</span>
              <Button size="sm" variant="outline" asChild><Link to="/settings?tab=alerts">Set up alerts</Link></Button>
            </p>
          )}
          <Panel title="Addresses" description={summary} bodyClassName="p-0">
            {monitors.length ? (
              <ul>{monitors.map((monitor) => <MonitorRow key={monitor.id} monitor={monitor} now={now} chosen={params.get('address') === monitor.id} />)}</ul>
            ) : (
              <div className="p-4">
                {!data && !isError ? (
                  <div className="grid place-items-center py-8" role="status" aria-label="Loading addresses"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
                ) : (
                  <EmptySheet icon={Globe} title={isError ? 'Could not load your addresses.' : 'No address yet'}>
                    {isError ? 'It is tried again by itself.' : 'Add your site, and you are told when it goes down and when it is back.'}
                  </EmptySheet>
                )}
              </div>
            )}
          </Panel>
          {!!data?.events.length && (
            <Panel title="What happened" description="Outages and certificate warnings of the last 90 days." bodyClassName="p-0">
              <ul>{data.events.map((event) => <EventRow key={event.id} event={event} now={now} />)}</ul>
            </Panel>
          )}
        </div>
        <AddAddress full={!!data && monitors.length >= data.limit} limit={data?.limit ?? 0} />
      </div>
    </PageLayout>
  );
}
