import { ValidationError } from '@servx/errors';

/** When a backup is made. Hours are those of the user's own clock. */
export interface Schedule {
  every: 'day' | 'week';
  /** 0 is Sunday. Only for a weekly one. */
  weekday: number;
  hour: number;
  time_zone: string;
}

const DAY = 24 * 60 * 60_000;

/** What a clock in this time zone shows, as if it were UTC. */
function clock(zone: string, at: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(at);
  const n = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  return Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'), n('second'));
}

/** The next time after `after`. An hour that summer time skips becomes the one next to it. */
export function nextRun({ every, weekday, hour, time_zone }: Schedule, after = Date.now()): Date {
  const today = Math.floor(clock(time_zone, after) / DAY) * DAY;
  for (let day = 0; ; day++) {
    const wanted = today + day * DAY + hour * 60 * 60_000;
    if (every === 'week' && new Date(wanted).getUTCDay() !== weekday) continue;
    // How far this clock is from UTC can change between now and then
    let at = wanted;
    for (let i = 0; i < 2; i++) at += wanted - clock(time_zone, at);
    if (at > after) return new Date(at);
  }
}

export function readSchedule(body: Record<string, unknown>): Schedule {
  const { every, weekday = 0, hour } = body;
  const time_zone = String(body.timeZone ?? '');
  if (every !== 'day' && every !== 'week') throw new ValidationError('Choose every day or every week.');
  if (!Number.isInteger(hour) || (hour as number) < 0 || (hour as number) > 23) throw new ValidationError('Choose an hour from 0 to 23.');
  if (!Number.isInteger(weekday) || (weekday as number) < 0 || (weekday as number) > 6) throw new ValidationError('Choose a day of the week.');
  try {
    if (!time_zone || time_zone.length > 64) throw new RangeError();
    clock(time_zone, 0);
  } catch {
    throw new ValidationError('This time zone is not known.');
  }
  return { every, weekday: weekday as number, hour: hour as number, time_zone };
}
