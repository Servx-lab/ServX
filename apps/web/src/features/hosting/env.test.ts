import { describe, expect, it } from 'vitest';
import { formatLine } from './HostingEnvDialog';

describe('copying environment variables', () => {
  it.each([
    ['plain', 'KEY=plain'],
    ['with space #1', "KEY='with space #1'"],
    ['{"a":"$b"}', `KEY='{"a":"$b"}'`],
    ["it's $5", 'KEY="it\'s \\$5"'],
    ['two\nlines', 'KEY="two\\nlines"'],
    ['', 'KEY='],
  ])('writes %j so that a .env reader gets it back', (value, line) => {
    expect(formatLine({ key: 'KEY', value })).toBe(line);
  });

  it('leaves a comment for a value the provider does not show', () => {
    expect(formatLine({ key: 'KEY', value: '', hidden: 'Sensitive.' })).toBe('# KEY: Sensitive.');
  });
});
