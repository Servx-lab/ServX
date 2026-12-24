import { describe, expect, it } from 'vitest';

import { cell, formatBytes, formatCount, formatUptime } from './format';

describe('cell', () => {
  it('tells a missing field, NULL and an empty text apart', () => {
    const row = { a: null, b: '', c: 0, d: false, e: { x: 1 } };
    expect(cell(row, 'a')).toEqual({ text: 'NULL', faint: true });
    expect(cell(row, 'b')).toEqual({ text: 'empty', faint: true });
    expect(cell(row, 'c')).toEqual({ text: '0' });
    expect(cell(row, 'd')).toEqual({ text: 'false' });
    expect(cell(row, 'e')).toEqual({ text: '{"x":1}' });
    expect(cell(row, 'z')).toEqual({ text: '' });
  });
});

describe('numbers', () => {
  it('are short and never "0h" or "undefined"', () => {
    expect(formatUptime(120)).toBe('2m');
    expect(formatUptime(3700)).toBe('1h 1m');
    expect(formatUptime(90000)).toBe('1d 1h');
    expect(formatBytes(0)).toBe('0 Bytes');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(5 * 1024 ** 5)).toBe('5120 TB');
    expect(formatCount(300000)).toBe('300K');
  });
});
