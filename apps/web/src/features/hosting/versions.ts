import type { HostingVersion } from './types';

export const isNewer = (version: HostingVersion, online?: HostingVersion) => !!online && (version.created ?? 0) > (online.created ?? 0);

/** The version most people want: the last one that worked before the one online now. `versions` are newest first. */
export function suggested(versions: HostingVersion[]): HostingVersion | undefined {
  const online = versions.find((v) => v.online);
  const possible = versions.filter((v) => !v.online && !v.refused);
  // The same commit deployed twice is no way back
  const other = possible.filter((v) => !v.sha || v.sha !== online?.sha);
  return other.find((v) => !isNewer(v, online)) ?? other[0] ?? possible[0];
}

export const whenMade = ({ created }: HostingVersion) =>
  created ? new Date(created).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';

export const nameOfVersion = (version: HostingVersion) => (version.created ? `The version of ${whenMade(version)}` : 'The version');
