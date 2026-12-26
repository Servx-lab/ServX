/** Kinds of packages whose versions follow semver.org to the letter. */
const SEMVER = new Set(['npm', 'crates.io', 'Go', 'Pub', 'Hex', 'NuGet']);

/** Words for something before the release are below nothing, words for a repair after it are above. */
const RANK: Record<string, number> = {
  dev: -6, a: -5, alpha: -5, b: -4, beta: -4, m: -3, milestone: -3, c: -2, rc: -2, cr: -2, pre: -2, preview: -2, snapshot: -1,
  final: 0, release: 0, ga: 0, sp: 1, p: 1, pl: 1, patch: 1, post: 1, r: 1, rev: 1,
};

const sign = (n: number) => (n > 0 ? 1 : n < 0 ? -1 : 0);

function compareParts(a: string[], b: string[], semver: boolean): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const [x, y] = [a[i], b[i]];
    if (x === y) continue;
    const numbers = [x, y].map((part) => (part !== undefined && /^\d+$/.test(part) ? BigInt(part) : null));
    if (semver) {
      // 1.0.0-rc is below 1.0.0-rc.1, and a number is below a word
      if (x === undefined || y === undefined) return x === undefined ? -1 : 1;
      if (numbers[0] !== null && numbers[1] !== null) return numbers[0] < numbers[1] ? -1 : 1;
      if (numbers[0] !== null || numbers[1] !== null) return numbers[0] !== null ? -1 : 1;
      return x < y ? -1 : 1;
    }
    if ((numbers[0] !== null || x === undefined) && (numbers[1] !== null || y === undefined)) {
      const [m, n] = [numbers[0] ?? 0n, numbers[1] ?? 0n];
      if (m !== n) return m < n ? -1 : 1;
      continue;
    }
    // Number against word: 1.0.1 is above 1.0.beta, and 1.0 is above it too
    const rank = (part: string | undefined, number: bigint | null) => (part === undefined ? 0 : number !== null ? 0.5 : RANK[part] ?? -1);
    const [m, n] = [rank(x, numbers[0]), rank(y, numbers[1])];
    if (m !== n) return sign(m - n);
    if (x !== undefined && y !== undefined && !(x in RANK)) return x < y ? -1 : 1;
  }
  return 0;
}

/** Below 0 when `a` is the older version. */
export function compareVersions(ecosystem: string, a: string, b: string): number {
  const plain = (v: string) => v.trim().toLowerCase().replace(/^v/, '').replace(/\+.*$/, '');
  const [x, y] = [plain(a), plain(b)];
  if (x === y) return 0;
  if (!SEMVER.has(ecosystem)) {
    const parts = (v: string) => v.match(/\d+|[a-z]+/g) ?? [];
    return compareParts(parts(x), parts(y), false);
  }
  const cut = (v: string) => (v.includes('-') ? [v.slice(0, v.indexOf('-')), v.slice(v.indexOf('-') + 1)] : [v, '']);
  const [[coreX, preX], [coreY, preY]] = [cut(x), cut(y)];
  const core = compareParts(coreX.split('.'), coreY.split('.'), false);
  if (core || preX === preY) return core;
  if (!preX || !preY) return preX ? -1 : 1;
  return compareParts(preX.split('.'), preY.split('.'), true);
}

/** Versions with a hole: from `from` on, until `fixed` (which is good) or up to `last` (which is not). */
export interface Affected {
  from: string;
  fixed?: string;
  last?: string;
}

export const holds = (ecosystem: string, { from, fixed, last }: Affected, version: string): boolean =>
  (from === '0' || compareVersions(ecosystem, version, from) >= 0) &&
  (!fixed || compareVersions(ecosystem, version, fixed) < 0) &&
  (!last || compareVersions(ecosystem, version, last) <= 0);

/** The first version from here on without any of these holes, or null when there is none yet. */
export function firstGood(ecosystem: string, version: string, holes: Affected[][]): string | null {
  let candidate = version;
  // Closing one hole can lead into the range of another
  for (let step = 0; step <= holes.flat().length; step++) {
    const open = holes.flatMap((ranges) => ranges.filter((range) => holds(ecosystem, range, candidate)));
    if (!open.length) return candidate === version ? null : candidate;
    if (open.some((range) => !range.fixed)) return null;
    candidate = open.map((range) => range.fixed!).reduce((a, b) => (compareVersions(ecosystem, a, b) > 0 ? a : b));
  }
  return null;
}
