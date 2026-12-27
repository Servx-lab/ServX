import type { Area, CheckupResult, Level } from './types';

/** Kinds of databases the check-up has questions for. Supabase answers with how to connect it for that. */
export const CAN_CHECK = new Set(['PostgreSQL', 'AWS RDS', 'MySQL', 'MariaDB', 'MongoDB', 'Supabase']);

export const LEVEL: Record<Level, { tone: 'redline' | 'hold' | 'neutral'; word: string }> = {
  serious: { tone: 'redline', word: 'Serious' },
  warning: { tone: 'hold', word: 'Look at it' },
  tip: { tone: 'neutral', word: 'Tip' },
};

export const AREA: Record<Area, string> = { access: 'Access', speed: 'Speed', space: 'Space', safety: 'Safety' };

/** The result in one sentence. */
export function summary({ findings, fine, notChecked }: CheckupResult): string {
  const kinds = (level: Level) => findings.filter((f) => f.level === level).length;
  const parts = [
    kinds('serious') && `${kinds('serious')} serious`,
    kinds('warning') && `${kinds('warning')} to look at`,
    kinds('tip') && `${kinds('tip')} ${kinds('tip') === 1 ? 'tip' : 'tips'}`,
  ].filter(Boolean);
  if (parts.length) return `${parts.join(', ')}.`;
  if (!fine.length) return 'Nothing could be checked.';
  return notChecked.length ? 'Nothing to change in what could be checked.' : 'Nothing to change.';
}
