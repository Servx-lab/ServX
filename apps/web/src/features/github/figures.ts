import type { RepoOverview } from "@servx/types";

/** The server reads the commits of this many weeks. */
export const ACTIVITY_WEEKS = 16;
const DAY_MS = 86_400_000;

/** Every day of the last 16 weeks (UTC, as GitHub dates are), so quiet days show as empty squares. */
export function everyDay({ days }: RepoOverview["activity"]) {
  const counts = new Map(days.map(({ date, count }) => [date, count]));
  const start = Math.floor(Date.now() / DAY_MS) * DAY_MS - (ACTIVITY_WEEKS * 7 - 1) * DAY_MS;
  return Array.from({ length: ACTIVITY_WEEKS * 7 }, (_, i) => {
    const date = new Date(start + i * DAY_MS).toISOString().slice(0, 10);
    return { date, count: counts.get(date) ?? 0 };
  });
}

/** The six largest languages, the rest as one, each with its share of all code. */
export function languageShares(languages: RepoOverview["languages"]) {
  const total = languages.reduce((sum, { bytes }) => sum + bytes, 0);
  const rest = languages.slice(6).reduce((sum, { bytes }) => sum + bytes, 0);
  return [...languages.slice(0, 6), ...(rest ? [{ name: "Other", bytes: rest }] : [])].map(({ name, bytes }) => ({
    name,
    share: ((bytes / total) * 100).toFixed(1),
  }));
}
