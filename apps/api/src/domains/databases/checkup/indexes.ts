/** What the indexes of a database say about each other. The same rules for PostgreSQL, MySQL and MongoDB. */

export interface Index {
  table: string;
  name: string;
  /** Each column with everything that makes it different from another one: order, sorting rules, length. */
  keys: string[];
  /** Columns that are only stored in it. */
  extra?: string[];
  /** Two values that are the same may not be stored twice. */
  unique?: boolean;
  /** A primary key or another rule stands on it, so it cannot simply be dropped. */
  bound?: boolean;
  /** Which rows are in it, and everything else that has to be the same. */
  scope?: string;
  /** Sorted, so its first columns can be searched alone. */
  sorted?: boolean;
}

const within = (short: string[], long: string[]) => short.every((key, i) => long[i] === key);

/** Whether everything `a` is used for can be done with `b`. */
function covers(b: Index, a: Index): boolean {
  if (a === b || a.table !== b.table || (a.scope ?? '') !== (b.scope ?? '')) return false;
  const same = a.keys.length === b.keys.length;
  if (same ? !within(a.keys, b.keys) : !(a.sorted && b.sorted && a.keys.length < b.keys.length && within(a.keys, b.keys))) return false;
  // A unique index is a rule for the data: only the same rule replaces it
  if (a.unique && !(b.unique && same)) return false;
  const held = new Set([...b.keys.map((key) => key.split(' ')[0]), ...(b.extra ?? [])]);
  return (a.extra ?? []).every((key) => held.has(key));
}

/** Indexes that another one makes needless, each with the one that stays. */
export function needless<T extends Index>(indexes: T[]): { index: T; keep: T }[] {
  const byTable = new Map<string, T[]>();
  for (const index of indexes) byTable.set(index.table, [...(byTable.get(index.table) ?? []), index]);
  const found: { index: T; keep: T }[] = [];
  for (const group of byTable.values()) {
    const gone = new Map<T, T>();
    // Those with the fewest duties go first, so that a key or a rule is what stays
    const duties = (i: T) => (i.bound ? 4 : 0) + (i.unique ? 2 : 0) + (i.extra?.length ? 1 : 0);
    for (const index of [...group].sort((a, b) => duties(a) - duties(b) || a.keys.length - b.keys.length || b.name.localeCompare(a.name))) {
      if (index.bound) continue;
      const others = group.filter((other) => !gone.has(other) && covers(other, index));
      if (!others.length) continue;
      gone.set(index, others.sort((a, b) => b.keys.length - a.keys.length || duties(b) - duties(a))[0]);
    }
    for (const [index, other] of gone) {
      // The one that covers it can be needless itself
      let keep = other;
      while (gone.has(keep)) keep = gone.get(keep)!;
      found.push({ index, keep });
    }
  }
  return found;
}
