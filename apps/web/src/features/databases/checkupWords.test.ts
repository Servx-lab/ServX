import { describe, expect, it } from 'vitest';

import { summary } from './checkupWords';
import type { Finding, Level } from './types';

const finding = (level: Level): Finding => ({ id: level, area: 'speed', title: '', why: '', level, items: [], more: 0 });

describe('the result in one sentence', () => {
  it('counts what was found', () => {
    expect(summary({ findings: [finding('serious'), finding('warning'), finding('warning'), finding('tip')], fine: [], notChecked: [] })).toBe('1 serious, 2 to look at, 1 tip.');
  });

  it('only calls a database fine as far as it was looked at', () => {
    const missing = [{ title: 'Slow queries', reason: 'Not measured.' }];
    expect(summary({ findings: [], fine: ['a'], notChecked: [] })).toBe('Nothing to change.');
    expect(summary({ findings: [], fine: ['a'], notChecked: missing })).toBe('Nothing to change in what could be checked.');
    expect(summary({ findings: [], fine: [], notChecked: missing })).toBe('Nothing could be checked.');
  });
});
