import { AlertTriangle, Check, ChevronLeft, ChevronRight, Loader2, ShieldCheck, Stethoscope } from 'lucide-react';
import { CodeLine } from '@/components/CodeLine';
import { EmptySheet, Status } from '@/components/drawing';
import { Button } from '@/components/ui/button';
import { AREA, LEVEL, summary } from './checkupWords';
import { reason, useCheckup } from './hooks';
import type { Finding, FindingItem } from './types';

/** What makes one database slow, large or unsafe, each with the command that changes it. */
export function Checkup({ connectionId, dbName, onClose }: { connectionId: string; dbName: string; onClose: () => void }) {
  const { data, error, isFetching, dataUpdatedAt, refetch } = useCheckup(connectionId, dbName);

  return (
    <section aria-label={`Check-up of ${dbName}`} aria-busy={isFetching}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-2.5">
        <Button variant="ghost" size="sm" className="-ml-2 h-7 px-2" onClick={onClose}>
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden /> Tables
        </Button>
        <p className="min-w-0 flex-1 text-[13px]" role="status">
          {isFetching ? 'Asking the database…' : data && !error ? <><span className="font-medium">{summary(data)}</span> <span className="text-muted-foreground">Checked at {new Date(dataUpdatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.</span></> : null}
        </p>
        <Button variant="outline" size="sm" className="h-7" onClick={() => refetch()} disabled={isFetching}>
          {isFetching && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />} Check again
        </Button>
      </div>

      {error && !isFetching ? (
        <div className="p-4">
          <EmptySheet icon={AlertTriangle} title="Could not check this database">{reason(error)}</EmptySheet>
        </div>
      ) : data ? (
        <div className={isFetching ? 'opacity-60' : undefined}>
          {data.findings.length === 0 && data.fine.length > 0 && (
            <div className="p-4">
              <EmptySheet icon={ShieldCheck} title="Nothing to change">{data.notChecked.length ? 'What could be looked at is in order.' : 'Everything is in order.'}</EmptySheet>
            </div>
          )}
          {data.findings.map((finding) => <FindingRow key={finding.id} finding={finding} />)}
          {data.findings.length > 0 && (
            <p className="border-b px-4 py-2.5 text-[13px] text-muted-foreground">
              ServX only reads. Copy a command, read it, and run it yourself in the SQL editor or console of your database. Make a backup before large changes.
            </p>
          )}
          {data.notChecked.length > 0 && (
            <Fold title={`Not checked (${data.notChecked.length})`}>
              <ul className="space-y-3 px-4 pb-3 text-[13px]">
                {data.notChecked.map((n) => (
                  <li key={n.title}>
                    <span className="font-medium">{n.title}.</span> <span className="text-muted-foreground">{n.reason}</span>
                    {n.fix && <div className="mt-2"><CodeLine text={n.fix} copyLabel="Copy command" /></div>}
                  </li>
                ))}
              </ul>
            </Fold>
          )}
          {data.fine.length > 0 && (
            <Fold title={`In order (${data.fine.length})`}>
              <ul className="space-y-1 px-4 pb-3 text-[13px] text-muted-foreground">
                {data.fine.map((line) => (
                  <li key={line} className="flex items-start gap-2"><Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-approved" aria-hidden /> {line}</li>
                ))}
              </ul>
            </Fold>
          )}
        </div>
      ) : (
        <div className="p-4">
          <EmptySheet icon={Stethoscope} title="Looking at tables, indexes and queries">This takes a few seconds, up to half a minute with a large database.</EmptySheet>
        </div>
      )}
    </section>
  );
}

function Fold({ title, open, children }: { title: React.ReactNode; open?: boolean; children: React.ReactNode }) {
  return (
    <details open={open} className="group border-b last:border-b-0">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-2.5 text-[13px] font-medium hover:bg-accent/60 [&::-webkit-details-marker]:hidden">
        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" aria-hidden />
        {title}
      </summary>
      {children}
    </details>
  );
}

function FindingRow({ finding }: { finding: Finding }) {
  const { tone, word } = LEVEL[finding.level];
  const total = finding.items.length + finding.more;
  return (
    <Fold
      open={finding.level === 'serious'}
      title={
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
          <Status tone={tone}>{word}</Status>
          <span>{finding.title}</span>
          <span className="font-mono text-[12px] font-normal text-muted-foreground">{total}</span>
          <span className="label-caps ml-auto hidden text-muted-foreground sm:inline">{AREA[finding.area]}</span>
        </span>
      }
    >
      <div className="px-4 pb-4 md:pl-10">
        <p className="max-w-3xl text-[13px] text-muted-foreground">{finding.why}</p>
        <ul className="mt-3 space-y-4">
          {finding.items.map((item, i) => <ItemRow key={`${item.target} ${i}`} item={item} />)}
        </ul>
        {finding.more > 0 && <p className="mt-3 text-[13px] text-muted-foreground">And {finding.more.toLocaleString()} more. They show once these are done.</p>}
      </div>
    </Fold>
  );
}

function ItemRow({ item }: { item: FindingItem }) {
  return (
    <li className="border-l-2 pl-3">
      <p className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words font-mono text-[12.5px]">{item.target}</p>
      <p className="mt-0.5 text-[13px] text-muted-foreground">{item.detail}</p>
      {item.fix && <div className="mt-2"><CodeLine text={item.fix} copyLabel="Copy command" /></div>}
      {item.caution && <p className="mt-1.5 max-w-3xl text-[12.5px] text-muted-foreground">{item.caution}</p>}
    </li>
  );
}
