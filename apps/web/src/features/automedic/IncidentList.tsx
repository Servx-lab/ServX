import { formatDistanceToNow } from 'date-fns';
import { Panel, Status } from '@/components/drawing';
import { cn } from '@/lib/utils';
import { nameOf } from './incidents';
import type { Incident } from './types';

export function IncidentList({ incidents, selected, onSelect }: { incidents: Incident[]; selected?: string; onSelect: (id: string) => void }) {
  const open = incidents.filter((i) => i.status !== 'RESOLVED').length;
  return (
    <Panel title="Failures" description={open ? `${open} open, ${incidents.length - open} fixed` : 'Everything is fixed'} bodyClassName="max-h-[34rem] overflow-y-auto p-0">
      <ul>
        {incidents.map((i) => (
          <li key={i.id} className="border-b last:border-b-0">
            <button
              type="button"
              onClick={() => onSelect(i.id)}
              aria-current={i.id === selected}
              className={cn('flex w-full flex-col gap-1 px-4 py-3 text-left transition-colors hover:bg-secondary', i.id === selected && 'bg-secondary')}
            >
              <span className="flex w-full items-center justify-between gap-2">
                <span className="truncate text-[13px] font-semibold">{nameOf(i)}</span>
                {i.status === 'RESOLVED' ? <Status tone="approved">Fixed</Status> : <Status tone={i.severity === 'critical' ? 'redline' : 'hold'}>Open</Status>}
              </span>
              <span className="line-clamp-2 break-words text-[13px] text-muted-foreground">{i.error_message}</span>
              <span className="truncate font-mono text-[11px] text-muted-foreground">
                {[i.metadata.branch, formatDistanceToNow(new Date(i.timestamp), { addSuffix: true })].filter(Boolean).join(' · ')}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
