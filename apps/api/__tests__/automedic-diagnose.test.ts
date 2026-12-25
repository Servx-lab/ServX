import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from '@jest/globals';

import { diagnose, tidy } from '../src/domains/automedic/diagnose';
import { redact } from '../src/domains/automedic/redact';

const FOLDER = join(__dirname, 'failures');

/** What broke, and where, in logs of real failures (see docs/features/auto-medic-monitoring.md). */
const ANSWERS: Record<string, [kind: string, place?: string] | null> = {
  cmd: ['missing-command'],
  eslint: ['lint-error', '/app/src/l.js:1'],
  // The first run of the checks of this repository
  'gha-first-run': ['missing-package', 'apps/web/src/pages/SdkTest.tsx:2'],
  gha: ['type-error', 'src/pages/Home.tsx:12'],
  go: ['compile-error', 'main.go:5'],
  'jest-suite': ['missing-file', '__tests__/tax.test.ts'],
  jest: ['test-failed', '__tests__/jj/y.test.js:1'],
  'jest-reason': ['test-failed', 'tests/numbers.test.js:4'],
  'next-module': ['missing-file', 'app/page.tsx'],
  'next-type': ['type-error', 'app/(shop)/[id]/page.tsx:7'],
  'node-env': ['missing-variable', '/app/src/env.cjs:1'],
  'node-json': ['broken-json', '/app/src/j.cjs:1'],
  'node-module': ['missing-package', '/app/src/srv.cjs:1'],
  'node-oom': ['out-of-memory'],
  'node-port': ['port-in-use'],
  'node-type': ['crash', '/app/src/te.cjs:2'],
  'node-test': ['test-failed', '/app/test/n.test.cjs:2'],
  'node-tap': ['test-failed', '/app/test/n.test.cjs:2'],
  mocha: ['test-failed', 't.cjs:2'],
  // The server under test prints warnings and an unhandled error in both
  playwright: ['test-failed', '/app/tests/notes.spec.js:5'],
  'playwright-gha': ['test-failed', '/app/tests/notes.spec.js:5'],
  nothing: null,
  'npm-404': ['unknown-package', 'package.json'],
  'npm-ci': ['lockfile', 'package.json'],
  'npm-json': ['broken-json', 'package.json'],
  'npm-peer': ['package-conflict', 'package.json'],
  'npm-script': ['missing-script', 'package.json'],
  'npm-version': ['unknown-version', 'package.json'],
  pip: ['unknown-package', 'requirements.txt'],
  'py-env': ['missing-variable', '/app/c.py:2'],
  'py-module': ['missing-package', '/app/a.py:1'],
  'py-syntax': ['syntax-error', '/app/b.py:1'],
  'render-port': ['no-open-port'],
  'trap-tests': ['test-failed', '__tests__/tax.test.ts:9'],
  'trap-warning': ['crash', '/app/src/server.js:14'],
  tsc: ['type-error', 'src/a.ts:1'],
  'vite-export': ['missing-export', 'src/main.js:1'],
  'vite-file': ['missing-file', 'src/main.js'],
  'vite-package': ['missing-package', '/app/src/main.js'],
  'vite-syntax': ['syntax-error', 'src/main.js'],
  vitest: ['test-failed', 'src/x.test.ts:2'],
};

describe('reading the log of a failure', () => {
  const names = readdirSync(FOLDER).map((name) => name.replace('.txt', ''));

  it('has an answer for every log in the folder', () => expect(names.sort()).toEqual(Object.keys(ANSWERS).sort()));

  it.each(names)('%s', (name) => {
    const found = diagnose(readFileSync(join(FOLDER, `${name}.txt`), 'utf8'));
    const place = found?.file && `${found.file}${found.line ? `:${found.line}` : ''}`;
    expect(found && (place ? [found.kind, place] : [found.kind])).toEqual(ANSWERS[name]);
    if (found) expect(found.title && found.fix && found.excerpt.length).toBeTruthy();
  });

  it.each([
    ['trap-tests', 'The test "tax › adds 20 percent" fails: expect(received).toBe(expected).'],
    ['playwright', 'The test "shares a note with a teammate" fails: expect(locator).toHaveText(expected) failed (expected "Shared", received "Notes").'],
    ['jest-reason', 'The test "Numbers › counts those who left" fails: expect(received).toBe(expected) (expected 3, received 2).'],
    ['mocha', 'The test "cart › adds tax" fails: 1.1 == 1.2.'],
    ['node-test', 'The test "adds tax" fails: 1.1 == 1.2.'],
    ['node-tap', 'The test "adds tax" fails: 1.1 == 1.2.'],
  ])('names the test, not what the program printed while it ran: %s', (name, title) => {
    expect(diagnose(readFileSync(join(FOLDER, `${name}.txt`), 'utf8'))?.title).toBe(title);
  });

  it('leaves out what the machine of GitHub writes about itself', () => {
    const log = ['2026-01-01T10:00:00.0000000Z Checking\r', '2026-01-01T10:00:01.0000000Z ##[error]Something odd', '2026-01-01T10:00:02.0000000Z Post job cleanup.\r', '2026-01-01T10:00:03.0000000Z [command]git config'];
    expect(tidy(log)).toEqual(['Checking', 'Something odd']);
  });

  it('stays fast on a huge minified log', () => {
    const started = Date.now();
    diagnose(Array.from({ length: 200_000 }, () => 'a.'.repeat(100)));
    diagnose(Array(500).fill('A_'.repeat(5000)));
    expect(Date.now() - started).toBeLessThan(5000);
  });
});

describe('hiding secrets', () => {
  // Joined here, so that no scanner takes them for real ones
  const token = ['gh', 'p_', 'a1B2'.repeat(9)].join('');
  it.each([
    [`remote: ${token} was refused`, 'remote: [hidden] was refused'],
    ['connect postgres://admin:hunter22@db.example.com/app', 'connect postgres://admin:[hidden]@db.example.com/app'],
    ['STRIPE_SECRET_KEY=abcdef123456', 'STRIPE_SECRET_KEY=[hidden]'],
    ['{"password": "letmein99"}', '{"password": "[hidden]"}'],
    ['Authorization: Bearer abcdefghijklmnop', 'Authorization: Bearer [hidden]'],
  ])('%s', (line, safe) => expect(redact(line)).toBe(safe));

  it.each(['SyntaxError: Unexpected token: }', 'DATABASE_URL is not set', "Cannot find name 'useToken'.", 'apiKey: undefined', 'http://127.0.0.1:5173/@vite'])('leaves "%s" alone', (line) =>
    expect(redact(line)).toBe(line)
  );
});
