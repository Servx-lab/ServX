import { useState } from 'react';

import { cn } from '@/lib/utils';
import type { HourSlot, Slot } from './api';
import { availability, DAY, fill, HOUR, milliseconds } from './history';

const dayName = (at: number) => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' });
const hourName = (at: number) => new Date(at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
const failed = ({ checks, failures }: Slot) => (failures ? `${failures.toLocaleString()} of ${checks.toLocaleString()} checks failed` : 'every check worked');

interface Bar {
  key: number;
  /** Part of the full height, 0 to 1. */
  height: number;
  className: string;
  text: string;
}

/** Bars in a row. The one under the pointer says its numbers in the line above. */
function Bars({ label, rest, bars, summary }: { label: string; rest: string; bars: Bar[]; summary: string }) {
  const [over, setOver] = useState<number | null>(null);
  return (
    <div className="min-w-0" onPointerLeave={() => setOver(null)}>
      <p className="flex justify-between gap-3 text-[11px] text-muted-foreground" aria-hidden>
        <span className="shrink-0">{label}</span>
        <span className="truncate font-mono tabular-nums">{over === null ? rest : bars[over]?.text}</span>
      </p>
      <div role="img" aria-label={`${label}: ${summary}`} className="mt-1.5 flex h-7">
        {bars.map((bar, i) => (
          <span key={bar.key} onPointerEnter={() => setOver(i)} onPointerDown={() => setOver(i)} className="flex h-full min-w-0 flex-1 items-end px-px">
            <span className={cn('w-full rounded-t-[2px]', bar.className, over !== null && over !== i && 'opacity-50')} style={{ height: `${Math.max(8, bar.height * 100)}%` }} />
          </span>
        ))}
      </div>
    </div>
  );
}

/** 30 days, one bar each. Days with failures are higher as well as coloured. */
export function DayStrip({ days, now }: { days: Slot[]; now: number }) {
  const share = availability(days);
  const bars = fill(days, 30, DAY, now).map(({ at, slot }): Bar => {
    if (!slot) return { key: at, height: 0.08, className: 'bg-line-strong', text: `${dayName(at)}: not checked` };
    const bad = slot.failures / slot.checks;
    return { key: at, height: bad ? 1 : 0.6, className: !bad ? 'bg-approved' : bad < 0.01 ? 'bg-hold-mark' : 'bg-redline', text: `${dayName(at)}: ${failed(slot)}` };
  });
  return <Bars label="30 days" rest={share ? `${share} worked` : 'no checks yet'} bars={bars} summary={share ? `${share} of the checks worked` : 'no checks yet'} />;
}

/** How long the answers took in the last 24 hours. */
export function AnswerStrip({ hours, now }: { hours: HourSlot[]; now: number }) {
  const times = hours.flatMap((h) => (h.ms === null ? [] : [h.ms]));
  const most = Math.max(...times, 1);
  const checks = hours.reduce((sum, h) => sum + (h.ms === null ? 0 : h.checks - h.failures), 0);
  const average = checks ? Math.round(hours.reduce((sum, h) => sum + (h.ms ?? 0) * (h.checks - h.failures), 0) / checks) : null;
  const rest = average === null ? 'no answers yet' : `${milliseconds(average)} on average`;
  const bars = fill(hours, 24, HOUR, now).map(({ at, slot }): Bar => {
    if (!slot) return { key: at, height: 0.08, className: 'bg-line-strong', text: `${hourName(at)}: not checked` };
    if (slot.ms === null) return { key: at, height: 1, className: 'bg-redline', text: `${hourName(at)}: no answer` };
    return { key: at, height: slot.ms / most, className: 'bg-foreground/60', text: `${hourName(at)}: ${milliseconds(slot.ms)}, slowest ${milliseconds(slot.slowest)}` };
  });
  return <Bars label="Answer time, 24 hours" rest={rest} bars={bars} summary={rest} />;
}
