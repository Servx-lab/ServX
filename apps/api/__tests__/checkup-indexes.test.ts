import { needless, type Index } from '../src/domains/databases/checkup/indexes';

const index = (name: string, keys: string[], more: Partial<Index> = {}): Index => ({ table: 'orders', name, keys, sorted: true, ...more });
const names = (...indexes: Index[]) => needless(indexes).map(({ index: i, keep }) => `${i.name} < ${keep.name}`);

describe('an index is needless', () => {
  it('when another one begins with the same columns', () => {
    expect(names(index('a', ['x']), index('b', ['x', 'y']))).toEqual(['a < b']);
    expect(names(index('a', ['y']), index('b', ['x', 'y']))).toEqual([]);
    expect(names(index('a', ['x desc']), index('b', ['x', 'y']))).toEqual([]);
  });

  it('when it is there twice: the one with a rule stays', () => {
    expect(names(index('key', ['x'], { unique: true, bound: true }), index('a', ['x']))).toEqual(['a < key']);
    expect(names(index('a', ['x']), index('b', ['x']))).toEqual(['b < a']);
  });

  it('and names the one that stays when several are needless', () => {
    expect(names(index('a', ['x']), index('b', ['x', 'y']), index('c', ['x', 'y', 'z']))).toEqual(['a < c', 'b < c']);
  });
});

describe('an index is needed', () => {
  it('when it is a rule for the data', () => {
    expect(names(index('a', ['x'], { unique: true }), index('b', ['x', 'y'], { unique: true }))).toEqual([]);
    expect(names(index('a', ['x'], { bound: true }), index('b', ['x', 'y']))).toEqual([]);
  });

  it('when it holds other rows, other columns or another table', () => {
    expect(names(index('a', ['x'], { scope: 'x > 5' }), index('b', ['x', 'y']))).toEqual([]);
    expect(names(index('a', ['x'], { extra: ['z'] }), index('b', ['x', 'y']))).toEqual([]);
    expect(names(index('a', ['x'], { extra: ['y'] }), index('b', ['x 1', 'y 1'].map((k) => k.slice(0, 1))))).toEqual(['a < b']);
    expect(names(index('a', ['x']), index('b', ['x', 'y'], { table: 'items' }))).toEqual([]);
  });

  it('when it is not sorted, so its first column cannot be searched alone', () => {
    expect(names(index('a', ['x'], { sorted: false }), index('b', ['x', 'y'], { sorted: false }))).toEqual([]);
    expect(names(index('a', ['x'], { sorted: false }), index('b', ['x'], { sorted: false }))).toEqual(['b < a']);
  });
});
