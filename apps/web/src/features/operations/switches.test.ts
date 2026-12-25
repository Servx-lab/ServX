import { describe, expect, it } from 'vitest';
import { mayFlip, onlyLocal, sitesOf } from './switches';

const permissions = (isFullControl: boolean, maintenancePins?: string[]) =>
  ({ repos: [], dbs: [], global: { isFullControl }, granularAllow: maintenancePins ? { maintenancePins } : null }) as any;

describe('maintenance switches', () => {
  it('lists the site that asked last first', () => {
    const sites = sitesOf({ seen_origins: { 'https://old.example': '2026-01-01T00:00:00Z', 'https://new.example': '2026-02-01T00:00:00Z' } });
    expect(sites.map(([origin]) => origin)).toEqual(['https://new.example', 'https://old.example']);
  });

  it('warns while no public site listens', () => {
    const at = (...origins: string[]) => onlyLocal(origins.map((o) => [o, '']));
    expect(at()).toBe(true);
    expect(at('http://localhost:5173', 'http://192.168.1.4:3000')).toBe(true);
    expect(at('http://localhost:5173', 'https://shop.example.com')).toBe(false);
    expect(at('https://localhost.example.com')).toBe(false);
  });

  it('lets a teammate flip only what was shared', () => {
    expect(mayFlip(permissions(false), 'p')).toBe(false);
    expect(mayFlip(permissions(false, ['q']), 'p')).toBe(false);
    expect(mayFlip(permissions(false, ['p']), 'p')).toBe(true);
    expect(mayFlip(permissions(true), 'p')).toBe(true);
  });
});
