import type { SettingNote, SettingRow, SettingsPlaceInfo, SettingsSide } from './types';

export type Names = Record<SettingsSide, string>;

/** One text for a place, to choose it and to find it again. */
export const placeId = (p: Pick<SettingsPlaceInfo, 'connectionId' | 'serviceId' | 'environment'>) => [p.connectionId, p.serviceId, p.environment].join(' ');

export const placeName = (p: SettingsPlaceInfo) => [p.name, p.environmentName].filter(Boolean).join(' · ');

const sameService = (a: SettingsPlaceInfo, b: SettingsPlaceInfo) => a.connectionId === b.connectionId && a.serviceId === b.serviceId;

/** "Store · production" and "Store · staging" → "production" and "staging". */
function withoutCommon(left: string, right: string): Names {
  const [a, b] = [left.split(' · '), right.split(' · ')];
  while (a.length > 1 && b.length > 1 && a[0] === b[0]) {
    a.shift();
    b.shift();
  }
  while (a.length > 1 && b.length > 1 && a[a.length - 1] === b[b.length - 1]) {
    a.pop();
    b.pop();
  }
  return { left: a.join(' · '), right: b.join(' · ') };
}

/** How to call both in one sentence: as short as still tells them apart. */
export function shortNames(left: SettingsPlaceInfo, right: SettingsPlaceInfo): Names {
  const [a, b] = [placeName(left), placeName(right)];
  if (a !== b) return withoutCommon(a, b);
  return left.account !== right.account ? { left: `${a} (${left.account})`, right: `${b} (${right.account})` } : { left: 'the first', right: 'the second' };
}

/** What the user most likely wants to compare a service with: its other environment, or its namesake elsewhere. */
export function guessPair(places: SettingsPlaceInfo[], connectionId: string, serviceId: string): { left?: SettingsPlaceInfo; right?: SettingsPlaceInfo } {
  const own = places.filter((p) => p.connectionId === connectionId && p.serviceId === serviceId);
  const [left] = own; // Vercel lists production first
  if (!left) return {};
  const others = places.filter((p) => !sameService(p, left));
  const right =
    own.find((p) => p.environment === 'preview') ??
    others.find((p) => p.connectionId === left.connectionId && p.name === left.name) ??
    others.find((p) => p.name === left.name) ??
    others.find((p) => p.connectionId === left.connectionId && (p.name.startsWith(left.name) || left.name.startsWith(p.name)));
  return { left, right };
}

export function stateOf(row: SettingRow, names: Names): { tone: 'redline' | 'hold' | 'neutral' | 'approved'; word: string } {
  if (row.state === 'missing') return { tone: 'redline', word: `Missing in ${names[row.missingIn!]}` };
  if (row.state === 'different') return { tone: 'hold', word: 'Different' };
  if (row.state === 'hidden') return { tone: 'neutral', word: 'Not known' };
  return { tone: 'approved', word: 'Same' };
}

export function noteText({ kind, side, name }: SettingNote, names: Names): string {
  const where = side ? names[side] : 'both';
  switch (kind) {
    case 'empty': return `Empty in ${where}.`;
    case 'spaces': return `The values differ only in a space or line break around the one in ${where}.`;
    case 'quotes': return `The values differ only in quotes around the one in ${where}. Most hosts keep the quotes as part of the value.`;
    case 'slash': return `The values differ only in a slash at the end of the one in ${where}.`;
    case 'renamed': return `${name} has the same value in ${where}. Maybe it is only named differently.`;
    case 'branch': return `In ${where} it is set only for the branch ${name}.`;
    case 'localhost': return `Leads to localhost in ${where}, which is the server itself and not your computer.`;
    case 'hidden': return `Set in both. The value in ${where} is never shown by the provider, so it cannot be compared.`;
  }
}

/** What deserves a look: not equal, or equal and still suspicious. */
export const isWorthALook = (row: SettingRow) => row.state !== 'same' || row.notes.length > 0;

/** The result in one sentence. */
export function summary(rows: SettingRow[], names: Names): string {
  if (!rows.length) return 'Neither has variables of its own.';
  const count = (state: SettingRow['state'], side?: SettingsSide) => rows.filter((r) => r.state === state && (!side || r.missingIn === side)).length;
  const parts = [
    count('missing', 'left') && `${count('missing', 'left')} missing in ${names.left}`,
    count('missing', 'right') && `${count('missing', 'right')} missing in ${names.right}`,
    count('different') && `${count('different')} different`,
    count('hidden') && `${count('hidden')} not known`,
    count('same') && `${count('same')} the same`,
  ].filter(Boolean);
  return `${parts.join(', ')}.`;
}

/** Lines for the "paste a .env" box of the provider, with the values to fill in. */
export const missingLines = (rows: SettingRow[], side: SettingsSide) => rows.filter((r) => r.missingIn === side).map((r) => `${r.key}=`).join('\n');
