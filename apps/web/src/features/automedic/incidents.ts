import type { Incident } from './types';

/** Older failures were there before the page was opened, so they are no news. */
const FRESH = 10 * 60 * 1000;

/** Open failures the user was not told about yet. `known` is null when the page has just opened. */
export function newFailures(incidents: Incident[], known: Set<string> | null, now = Date.now()): Incident[] {
  return incidents.filter(
    (i) => i.status !== 'RESOLVED' && (known ? !known.has(i.id) : now - Date.parse(i.metadata.detectedAt ?? i.timestamp) < FRESH)
  );
}

/** A link names an incident, or only the deployment it is about. */
export const findIncident = (incidents: Incident[], id: string | null): Incident | undefined =>
  id ? incidents.find((i) => i.id === id) ?? incidents.find((i) => i.id.endsWith(`-${id}`)) : undefined;

/** The one to look at first: the latest open failure, else the latest. */
export const firstToShow = (incidents: Incident[]): Incident | undefined => incidents.find((i) => i.status !== 'RESOLVED') ?? incidents[0];

export const nameOf = (i: Incident): string => i.metadata.name ?? i.path.split(' - ').slice(1).join(' - ') ?? i.path;

export const isBeingRead = (i: Incident): boolean => i.status !== 'RESOLVED' && Boolean(i.metadata.source) && !i.metadata.diagnosis;
