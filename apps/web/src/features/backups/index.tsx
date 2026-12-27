import { useEffect, useRef, useState, type FormEvent } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { BellRing, DatabaseBackup, Download, Loader2, Pencil, Trash2 } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';

import { EmptySheet, Panel, Status } from '@/components/drawing';
import { PageLayout } from '@/components/layout/PageLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { useAlertChannels } from '@/features/alerts/hooks';
import { cn } from '@/lib/utils';
import type { Backups, Plan, Run, Schedule, Store } from './api';
import { useBackupActions, useBackups } from './hooks';
import { reasonOf, StoragePanel } from './StoragePanel';
import { DAYS, lastGood, planState, restoreCommand, runState, scheduleText, sizeText, timeOf } from './words';

const HERE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const count = (n: number, one: string) => `${n.toLocaleString()} ${one}${n === 1 ? '' : 's'}`;
const moment = (date: string) => new Date(date).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const holds = (run: Run) => [run.bytes > 0 && sizeText(run.bytes), run.tables !== null && count(run.tables, 'table'), run.rows !== null && count(run.rows, 'row')].filter(Boolean).join(' · ');

/** When and how many. The same fields for a new plan and one that is changed. */
function ScheduleFields({ id, value, onChange }: { id: string; value: Schedule; onChange: (value: Schedule) => void }) {
  const set = (change: Partial<Schedule>) => onChange({ ...value, ...change });
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-every`}>How often</Label>
          <Select value={value.every === 'day' ? 'day' : String(value.weekday)} onValueChange={(v) => set(v === 'day' ? { every: 'day' } : { every: 'week', weekday: Number(v) })}>
            <SelectTrigger id={`${id}-every`}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="day">Every day</SelectItem>
              {[1, 2, 3, 4, 5, 6, 0].map((day) => <SelectItem key={day} value={String(day)}>{DAYS[day]}s</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-hour`}>At</Label>
          <Select value={String(value.hour)} onValueChange={(v) => set({ hour: Number(v) })}>
            <SelectTrigger id={`${id}-hour`}><SelectValue /></SelectTrigger>
            <SelectContent>{Array.from({ length: 24 }, (_, hour) => <SelectItem key={hour} value={String(hour)}>{timeOf(hour)}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-keep`}>How many to keep</Label>
        <Input id={`${id}-keep`} type="number" required min={1} max={365} value={value.keep || ''} onChange={(e) => set({ keep: Number(e.target.value) })} />
      </div>
    </>
  );
}

function EditPlan({ plan, onDone }: { plan: Plan; onDone: () => void }) {
  const { changePlan } = useBackupActions();
  const [schedule, setSchedule] = useState<Schedule>({ every: plan.every, weekday: plan.weekday, hour: plan.hour, timeZone: plan.timeZone, keep: plan.keep });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    changePlan.mutate({ id: plan.id, ...schedule }, { onSuccess: onDone });
  };
  return (
    <form onSubmit={submit} className="mt-3 max-w-md space-y-3 rounded-sm border bg-background p-3">
      <ScheduleFields id={plan.id} value={schedule} onChange={setSchedule} />
      {changePlan.isError && <p role="alert" className="text-[13px] text-redline">{reasonOf(changePlan.error)}</p>}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={changePlan.isPending}>Save</Button>
        <Button type="button" size="sm" variant="outline" onClick={onDone}>Cancel</Button>
      </div>
    </form>
  );
}

function RunRow({ run, canRead }: { run: Run; canRead: boolean }) {
  const { link } = useBackupActions();
  const { tone, text } = runState(run);
  return (
    <li className="flex items-start gap-3 border-t py-2.5 first:border-t-0">
      <Status tone={run.deleted ? 'neutral' : tone} className="mt-0.5 w-[6.25rem] shrink-0">{run.deleted ? 'Deleted' : text}</Status>
      <span className="min-w-0 flex-1 text-[13px]">
        <time dateTime={run.startedAt}>{moment(run.startedAt)}</time>
        {holds(run) && <span className="text-muted-foreground"> · {holds(run)}</span>}
        {run.note && !run.deleted && <span className="block break-words text-muted-foreground">{run.note}</span>}
      </span>
      {run.state === 'ok' && !run.deleted && canRead && (
        <Button
          size="sm"
          variant="ghost"
          className="h-7 px-2 text-muted-foreground"
          aria-label={`Download the backup of ${moment(run.startedAt)}`}
          disabled={link.isPending}
          onClick={() => link.mutate(run.id, { onSuccess: (url) => window.location.assign(url), onError: (err) => toast.error('No download', { description: reasonOf(err) }) })}
        >
          <Download className="h-4 w-4" />
        </Button>
      )}
    </li>
  );
}

function PlanRow({ plan, store, database, chosen }: { plan: Plan; store?: Store; database?: Backups['databases'][number]; chosen: boolean }) {
  const { backUpNow, changePlan, removePlan } = useBackupActions();
  const [editing, setEditing] = useState(false);
  const row = useRef<HTMLLIElement>(null);
  // Alerts link to the backup they are about
  useEffect(() => {
    if (chosen) row.current?.scrollIntoView({ block: 'center' });
  }, [chosen]);

  const name = database?.name ?? 'Database';
  const { tone, text } = planState(plan);
  const [newest] = plan.runs;
  const good = lastGood(plan);
  const busy = plan.running || plan.waiting;
  const trouble = !busy && newest?.note && (newest.state !== 'ok' || newest.test === 'broken') ? newest : undefined;

  return (
    <li ref={row} className={cn('border-b px-4 py-4 last:border-b-0', chosen && 'bg-accent/60')}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <span className="flex flex-wrap items-center gap-2">
            <span className="break-words text-sm font-semibold">{name}</span>
            <Status tone={tone}>{text}</Status>
          </span>
          <p className="mt-1 break-words text-[13px] text-muted-foreground">
            {scheduleText(plan, HERE)} · keeps {plan.keep}{store && ` · ${store.name}, bucket ${store.bucket}`}
          </p>
          <p className="mt-0.5 break-words text-[13px] text-muted-foreground">
            {plan.running && newest?.state === 'running' && newest.bytes > 0
              ? `${sizeText(newest.bytes)} so far`
              : good
                ? `Last good one ${formatDistanceToNow(new Date(good.startedAt), { addSuffix: true })} · ${holds(good)}`
                : 'No backup that can be put back yet'}
            {!busy && !plan.paused && ` · next ${formatDistanceToNow(new Date(plan.nextAt), { addSuffix: true })}`}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Switch
            aria-label={`Back up ${name} on schedule`}
            checked={!plan.paused}
            disabled={changePlan.isPending}
            onCheckedChange={(on) => changePlan.mutate({ id: plan.id, paused: !on }, { onError: (err) => toast.error('Not changed', { description: reasonOf(err) }) })}
          />
          <Button size="sm" variant="outline" disabled={busy || backUpNow.isPending} onClick={() => backUpNow.mutate(plan.id, { onError: (err) => toast.error('Not started', { description: reasonOf(err) }) })}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Back up now
          </Button>
          <Button size="sm" variant="outline" className="px-2" aria-label={`Change the backup of ${name}`} aria-expanded={editing} onClick={() => setEditing(!editing)}>
            <Pencil className="h-4 w-4" />
          </Button>
          <Button
            size="sm"
            variant="outline"
            aria-label={`Remove the backup of ${name}`}
            disabled={removePlan.isPending}
            className="px-2 text-redline hover:border-redline hover:bg-redline/10 hover:text-redline"
            onClick={() => {
              if (window.confirm(`Stop backing up ${name}? The files stay in your storage, but ServX no longer lists or deletes them.`)) removePlan.mutate(plan.id, { onError: (err) => toast.error('Not removed', { description: reasonOf(err) }) });
            }}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {trouble && (
        <p role="status" className={cn('mt-2 break-words text-[13px]', trouble.state === 'stopped' ? 'text-hold' : 'text-redline')}>{trouble.note}</p>
      )}
      {editing && <EditPlan plan={plan} onDone={() => setEditing(false)} />}

      {plan.runs.length > 0 && (
        <details className="mt-2">
          <summary className="cursor-pointer text-[13px] text-muted-foreground hover:text-foreground">Last {count(plan.runs.length, 'backup')}</summary>
          <ul className="mt-1">{plan.runs.map((run) => <RunRow key={run.id} run={run} canRead={!!store?.canRead} />)}</ul>
        </details>
      )}
      {good && (
        <details className="mt-1">
          <summary className="cursor-pointer text-[13px] text-muted-foreground hover:text-foreground">Put one back</summary>
          <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">Download it and put it into an empty database first, to look at it. ServX never writes into your database.</p>
          <pre className="mt-2 overflow-x-auto rounded-sm border bg-background p-3 font-mono text-[12px]">{restoreCommand(database?.provider ?? '', good.key.split('/').pop()!)}</pre>
        </details>
      )}
    </li>
  );
}

function AddPlan({ data }: { data: Backups }) {
  const { addPlan } = useBackupActions();
  const { databases, stores, plans, limits } = data;
  const [connectionId, setConnection] = useState('');
  const [storeId, setStore] = useState('');
  const [schedule, setSchedule] = useState<Schedule>({ every: 'day', weekday: 0, hour: 3, timeZone: HERE, keep: 7 });
  const store = storeId || stores[0].id;
  const planned = new Set(plans.filter((p) => p.storeId === store).map((p) => p.connectionId));
  const open = databases.filter((d) => !planned.has(d.id));
  const database = open.some((d) => d.id === connectionId) ? connectionId : open[0]?.id ?? '';
  const full = plans.length >= limits.plans;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    addPlan.mutate({ connectionId: database, storeId: store, ...schedule }, { onSuccess: () => toast.success('The backup is planned', { description: 'Use “Back up now” to try it at once.' }) });
  };

  return (
    <Panel title="Plan a backup" description={full ? `You have ${limits.plans} planned backups, which is the most.` : `Up to ${limits.gigabytes} GB each, packed.`}>
      {!databases.length ? (
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          Add a PostgreSQL, MySQL, MariaDB or MongoDB database with its connection address in{' '}
          <Link to="/databases" className="underline decoration-line-strong underline-offset-4 hover:decoration-foreground">Databases</Link>. One that is connected with an API key cannot be exported.
        </p>
      ) : !full && (
        <form onSubmit={submit} className="space-y-3">
          {stores.length > 1 && (
            <div className="space-y-1.5">
              <Label htmlFor="plan-store">Storage</Label>
              <Select value={store} onValueChange={setStore}>
                <SelectTrigger id="plan-store"><SelectValue /></SelectTrigger>
                <SelectContent>{stores.map((s) => <SelectItem key={s.id} value={s.id}>{s.bucket} · {s.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
          {open.length ? (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="plan-database">Database</Label>
                <Select value={database} onValueChange={setConnection}>
                  <SelectTrigger id="plan-database"><SelectValue /></SelectTrigger>
                  <SelectContent>{open.map((d) => <SelectItem key={d.id} value={d.id}>{d.name} · {d.provider}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <ScheduleFields id="plan" value={schedule} onChange={setSchedule} />
              {addPlan.isError && <p role="alert" className="text-[13px] text-redline">{reasonOf(addPlan.error)}</p>}
              <Button type="submit" className="w-full" disabled={addPlan.isPending}>
                {addPlan.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                Plan it
              </Button>
            </>
          ) : (
            <p className="text-[13px] text-muted-foreground">All your databases are backed up into this storage.</p>
          )}
        </form>
      )}
    </Panel>
  );
}

/** Backups: copies of the databases, on a schedule, into the user's own storage, each one tested. */
export default function BackupsPage() {
  const { data, isError } = useBackups();
  const { data: channels } = useAlertChannels();
  const [params] = useSearchParams();
  const plans = data?.plans ?? [];

  return (
    <PageLayout title="Backups" subtitle="Copies of your databases in your own storage, made on schedule and tested." fullWidth>
      <div className="grid w-full animate-sheet-in gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-5">
          {channels && !channels.some((c) => c.enabled) && plans.length > 0 && (
            <p className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border bg-card px-4 py-3 text-[13px] text-muted-foreground">
              <BellRing className="h-4 w-4 shrink-0" />
              <span className="min-w-0 flex-1 basis-56">A backup that fails is only shown here so far. Connect Slack, Discord or Telegram to be told about it.</span>
              <Button size="sm" variant="outline" asChild><Link to="/settings?tab=alerts">Set up alerts</Link></Button>
            </p>
          )}
          {plans.length ? (
            <Panel title="Planned backups" bodyClassName="p-0">
              <ul>
                {plans.map((plan) => (
                  <PlanRow
                    key={plan.id}
                    plan={plan}
                    store={data!.stores.find((s) => s.id === plan.storeId)}
                    database={data!.databases.find((d) => d.id === plan.connectionId)}
                    chosen={params.get('plan') === plan.id}
                  />
                ))}
              </ul>
            </Panel>
          ) : !data && !isError ? (
            <div className="grid place-items-center py-8" role="status" aria-label="Loading backups"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
          ) : (
            <EmptySheet icon={DatabaseBackup} title={isError ? 'Could not load your backups.' : 'No backup planned yet'}>
              {isError ? 'It is tried again by itself.' : 'After each backup, ServX reads the file back, counts its tables and rows, and compares them with your database. You are told when one fails.'}
            </EmptySheet>
          )}
        </div>
        {data && (
          <div className="flex min-w-0 flex-col gap-5 self-start">
            {data.stores.length > 0 && <AddPlan data={data} />}
            <StoragePanel stores={data.stores} plansIn={(id) => plans.filter((p) => p.storeId === id).length} />
          </div>
        )}
      </div>
    </PageLayout>
  );
}
