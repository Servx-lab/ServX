import { count, ConnectionLost, duration, NotChecked, percent, runChecks, size, type Check, type Item } from '../src/domains/databases/checkup/check';

const item = (level: Item['level'], target = 'orders'): Item => ({ target, detail: '', level });
const check = (id: string, run: Check<null>['run']): Check<null> => ({ id, area: 'speed', title: `${id} found`, fine: `${id} fine`, why: 'because', run });
const plain = <T>(work: () => Promise<T>) => work();

beforeEach(() => jest.spyOn(console, 'warn').mockImplementation(() => undefined));
afterEach(() => jest.restoreAllMocks());

describe('a check-up', () => {
  it('sorts what it found by weight, and says what is in order', async () => {
    const result = await runChecks([check('a', async () => [item('tip')]), check('b', async () => []), check('c', async () => [item('tip', 'x'), item('serious', 'y')]), check('d', async () => null)], null, 1000, plain);
    expect(result.findings.map((f) => [f.id, f.level, f.items.map((i) => i.target)])).toEqual([['c', 'serious', ['y', 'x']], ['a', 'tip', ['orders']]]);
    expect(result.fine).toEqual(['b fine']);
    expect(result.notChecked).toEqual([]);
  });

  it('shows 50 places at most and counts the rest', async () => {
    const { findings } = await runChecks([check('a', async () => Array.from({ length: 73 }, () => item('tip')))], null, 1000, plain);
    expect([findings[0].items.length, findings[0].more]).toEqual([50, 23]);
  });

  it('goes on when one question cannot be answered, and says why', async () => {
    const result = await runChecks(
      [
        check('a', async () => { throw new NotChecked('Not measured.', 'SWITCH IT ON;'); }),
        check('b', async () => { throw Object.assign(new Error('permission denied for view x'), { code: '42501' }); }),
        check('c', async () => { throw Object.assign(new Error('canceling statement due to statement timeout'), { code: '57014' }); }),
        check('d', async () => []),
      ],
      null, 1000, plain
    );
    expect(result.notChecked).toEqual([
      { title: 'a found', reason: 'Not measured.', fix: 'SWITCH IT ON;' },
      { title: 'b found', reason: 'This database user is not allowed to read it.' },
      { title: 'c found', reason: 'The database took too long to answer.' },
    ]);
    expect(result.fine).toEqual(['d fine']);
  });

  it('stops asking when the time is over', async () => {
    const late = jest.fn(async () => []);
    const result = await runChecks([check('a', () => new Promise((done) => setTimeout(() => done([]), 30))), check('b', late)], null, 5, plain);
    expect(late).not.toHaveBeenCalled();
    expect(result.notChecked[0]).toMatchObject({ title: 'b found' });
  });

  it('ends at once when the connection is gone, and does not hide a mistake of ours', async () => {
    const reason = new Error('Connection terminated');
    const next = jest.fn(async () => []);
    await expect(runChecks([check('a', async () => []), check('b', next)], null, 1000, async () => { throw new ConnectionLost(reason); })).rejects.toBe(reason);
    expect(next).not.toHaveBeenCalled();
    await expect(runChecks([check('a', async () => { throw new TypeError('x is undefined'); })], null, 1000, plain)).rejects.toThrow(TypeError);
  });
});

it('writes numbers for people', () => {
  expect([count(1, 'row'), count(12345.4, 'row'), count(2, 'entry', 'entries')]).toEqual(['1 row', '12,345 rows', '2 entries']);
  expect([size(1), size(5 * 1024 ** 2), size(3 * 1024 ** 3)]).toEqual(['1 KB', '5.0 MB', '3.0 GB']);
  expect([duration(0.0123), duration(4.2), duration(600), duration(7200), duration(864000)]).toEqual(['12 ms', '4.2 s', '10 min', '2 hours', '10 days']);
  expect([percent(0.031), percent(0.75)]).toEqual(['3.1 %', '75 %']);
});
