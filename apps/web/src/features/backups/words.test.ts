import { describe, expect, it } from 'vitest';

import type { Plan, Run } from './api';
import { lastGood, planState, restoreCommand, runState, scheduleText, sizeText } from './words';

const run = (set: Partial<Run>): Run => ({ id: 'r', state: 'ok', phase: 'test', startedAt: '', endedAt: '', bytes: 1, tables: 1, rows: 1, test: 'passed', note: null, key: 'k', deleted: false, ...set });
const plan = (set: Partial<Plan>): Plan => ({ id: 'p', connectionId: 'c', storeId: 's', every: 'day', weekday: 0, hour: 3, timeZone: 'Europe/Berlin', keep: 7, paused: false, nextAt: '', waiting: false, running: false, runs: [], ...set });

describe('backups in words', () => {
  it('names the time zone only when it is another one', () => {
    expect(scheduleText(plan({}), 'Europe/Berlin')).toBe('Every day at 03:00');
    expect(scheduleText(plan({ every: 'week', weekday: 1, hour: 14 }), 'Asia/Kolkata')).toBe('Every Monday at 14:00 (Europe/Berlin)');
  });
  it('never calls a file good that was not tested', () => {
    expect(runState(run({}))).toEqual({ tone: 'approved', text: 'Tested' });
    expect(runState(run({ test: 'untested' }))).toEqual({ tone: 'hold', text: 'Not tested' });
    expect(runState(run({ test: null }))).toEqual({ tone: 'hold', text: 'Not tested' });
    expect(runState(run({ test: 'broken' })).tone).toBe('redline');
  });
  it('shows what is going on before how the last one ended', () => {
    const failed = run({ state: 'failed', test: null });
    expect(planState(plan({ runs: [failed] })).text).toBe('Failed');
    expect(planState(plan({ runs: [failed], waiting: true })).text).toBe('Waiting');
    expect(planState(plan({ runs: [failed], running: true })).text).toBe('Starting');
    expect(planState(plan({ runs: [run({ state: 'running', phase: 'copy' }), failed], running: true })).text).toBe('Copying');
    expect(planState(plan({ runs: [failed], paused: true })).text).toBe('Paused');
    expect(planState(plan({})).text).toBe('None yet');
  });
  it('finds the newest file that can be put back', () => {
    const good = run({ id: 'good', test: 'untested' });
    expect(lastGood(plan({ runs: [run({ state: 'failed' }), run({ test: 'broken' }), run({ deleted: true }), good, run({ id: 'older' })] }))).toBe(good);
  });
  it('writes sizes and the way back', () => {
    expect([sizeText(10), sizeText(5 * 1024 ** 2), sizeText(1.5 * 1024 ** 3)]).toEqual(['1 KB', '5.0 MB', '1.50 GB']);
    expect(restoreCommand('AWS RDS', 'a.dump')).toContain('pg_restore');
    expect(restoreCommand('AWS RDS', 'a.sql.gz')).toContain('mysql');
    expect(restoreCommand('MongoDB', 'a.archive.gz')).toContain('mongorestore');
  });
});
