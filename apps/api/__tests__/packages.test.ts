import axios from 'axios';

import { WORKS_AGAIN } from '../src/domains/automedic/incidents';
import { compose } from '../src/domains/alerts/message';
import { plan, type Channel } from '../src/domains/alerts/plan';
import { asIncidents, type NewsRow } from '../src/domains/packages/events';
import { toFindings } from '../src/domains/packages/findings';
import { isLockfile, manifestsOf, readLockfile } from '../src/domains/packages/lockfiles';
import { checkPackages, cvss3 } from '../src/domains/packages/osv';
import { readRepository } from '../src/domains/packages/repository';
import { compareVersions, firstGood } from '../src/domains/packages/versions';

jest.mock('axios');
const http = axios.request as unknown as jest.Mock;
beforeEach(() => http.mockReset());

/** "name version", with "dev", "direct" and what brings it along. */
const read = (path: string, text: string, manifests?: Record<string, string>) =>
  readLockfile(path, text, manifests).packages.map((p) => [`${p.name} ${p.version}`, p.dev && 'dev', p.direct && 'direct', p.via && `via ${p.via}`].filter(Boolean).join(' ')).sort();

describe('lock files', () => {
  it('package-lock.json: who brings a package along, and other names for a package', () => {
    const lock = {
      lockfileVersion: 3,
      packages: {
        '': { dependencies: { express: '^4', old: 'npm:axios@0.21.0' }, devDependencies: { mocha: '^5' } },
        lib: { version: '1.0.0', dependencies: { qs: '5.0.0' } },
        'node_modules/lib': { link: true, resolved: 'lib' },
        'node_modules/express': { version: '4.16.0', dependencies: { qs: '6.5.1' } },
        'node_modules/express/node_modules/qs': { version: '6.5.1' },
        'node_modules/qs': { version: '5.0.0' },
        'node_modules/old': { name: 'axios', version: '0.21.0' },
        'node_modules/mocha': { version: '5.2.0', dev: true, dependencies: { he: '1' } },
        'node_modules/he': { version: '1.1.1', dev: true },
        'node_modules/fork': { version: '1.0.0', resolved: 'git+ssh://git@github.com/a/fork.git#abc' },
      },
    };
    expect(read('package-lock.json', JSON.stringify(lock))).toEqual([
      'axios 0.21.0 direct', 'express 4.16.0 direct', 'he 1.1.1 dev via mocha', 'mocha 5.2.0 dev direct', 'qs 5.0.0 direct', 'qs 6.5.1 via express',
    ]);
  });

  it('package-lock.json of npm 6', () => {
    const lock = { lockfileVersion: 1, dependencies: { a: { version: '1.0.0', dependencies: { b: { version: '2.0.0', dev: true } } }, c: { version: 'npm:@x/real@3.0.0' }, d: { version: 'file:../d' } } };
    expect(read('package-lock.json', JSON.stringify(lock))).toEqual(['@x/real 3.0.0', 'a 1.0.0', 'b 2.0.0 dev']);
  });

  it('yarn.lock, both kinds, with the package.json that tells what is for development', () => {
    const manifests = { 'package.json': JSON.stringify({ dependencies: { express: '4.16.0', old: 'npm:axios@0.21.0' }, devDependencies: { mocha: '^5.0.0' } }) };
    const expected = ['axios 0.21.0 direct', 'express 4.16.0 direct', 'mocha 5.2.0 dev direct', 'qs 6.5.1 via express'];
    const classic = `# yarn lockfile v1\n\nexpress@4.16.0:\n  version "4.16.0"\n  resolved "https://registry.yarnpkg.com/x"\n  dependencies:\n    qs "6.5.1"\n\nmocha@^5.0.0, mocha@^5.1.0:\n  version "5.2.0"\n  resolved "https://registry.yarnpkg.com/x"\n  dependencies:\n    qs "6.5.1"\n\n"old@npm:axios@0.21.0":\n  version "0.21.0"\n  resolved "https://registry.yarnpkg.com/x"\n\nqs@6.5.1:\n  version "6.5.1"\n  resolved "https://registry.yarnpkg.com/x"\n`;
    expect(read('yarn.lock', classic, manifests)).toEqual(expected);
    const modern = `__metadata:\n  version: 8\n\n"express@npm:4.16.0":\n  version: 4.16.0\n  resolution: "express@npm:4.16.0"\n  dependencies:\n    qs: "npm:6.5.1"\n\n"mocha@npm:^5.0.0":\n  version: 5.2.0\n  resolution: "mocha@npm:5.2.0"\n\n"old@npm:axios@0.21.0":\n  version: 0.21.0\n  resolution: "axios@npm:0.21.0"\n\n"qs@npm:6.5.1":\n  version: 6.5.1\n  resolution: "qs@npm:6.5.1"\n\n"shop@workspace:.":\n  version: 0.0.0-use.local\n  resolution: "shop@workspace:."\n  dependencies:\n    express: "npm:4.16.0"\n    mocha: "npm:^5.0.0"\n`;
    expect(read('yarn.lock', modern, manifests)).toEqual(expected);
    // Without package.json nothing is called development
    expect(read('yarn.lock', modern)).not.toContainEqual(expect.stringContaining('dev'));
  });

  it('pnpm-lock.yaml of three generations', () => {
    const nine = `lockfileVersion: '9.0'\nimporters:\n  .:\n    dependencies:\n      old:\n        specifier: npm:axios@0.21.0\n        version: axios@0.21.0\n    devDependencies:\n      ws-server:\n        specifier: ^3\n        version: 3.1.4(webpack@4.47.0)\npackages:\n  axios@0.21.0: {}\n  follow@1.10: {}\n  ws-server@3.1.4: {}\nsnapshots:\n  axios@0.21.0:\n    dependencies:\n      follow: 1.10\n  follow@1.10: {}\n  ws-server@3.1.4(webpack@4.47.0): {}\n`;
    expect(read('pnpm-lock.yaml', nine)).toEqual(['axios 0.21.0 direct', 'follow 1.10 via axios', 'ws-server 3.1.4 dev direct']);
    const six = `lockfileVersion: '6.0'\ndependencies:\n  '@a/b':\n    specifier: ^1\n    version: 1.0.0\npackages:\n  /@a/b@1.0.0:\n    dependencies:\n      c: 2.0.0\n    dev: false\n  /c@2.0.0:\n    dev: false\n`;
    expect(read('pnpm-lock.yaml', six)).toEqual(['@a/b 1.0.0 direct', 'c 2.0.0 via @a/b']);
    const five = `lockfileVersion: 5.4\ndevDependencies:\n  '@a/b': 1.0.0_react@17.0.2\npackages:\n  /@a/b/1.0.0_react@17.0.2:\n    dev: true\n`;
    expect(read('pnpm-lock.yaml', five)).toEqual(['@a/b 1.0.0 dev direct']);
  });

  it('bun.lock', () => {
    const lock = `{ "lockfileVersion": 1, "workspaces": { "": { "name": "x", "dependencies": { "a": "1", }, "devDependencies": { "m": "1" }, }, "lib": { "name": "lib", "dependencies": { "b": "3" }, }, },
      "packages": { "a": ["a@1.0.0", "", { "dependencies": { "b": "1" } }, "sha"], "a/b": ["b@1.0.0", "", {}, "sha"], "b": ["b@3.0.0", "", {}, "sha"], "m": ["m@1.0.0", "", {}, "sha"], "lib": ["lib@workspace:lib"], } }`;
    expect(read('bun.lock', lock)).toEqual(['a 1.0.0 direct', 'b 1.0.0 via a', 'b 3.0.0 direct', 'm 1.0.0 dev direct']);
  });

  it('Python: uv, poetry, pdm, Pipfile, requirements', () => {
    const uv = `version = 1\n\n[[package]]\nname = "app"\nversion = "0.1.0"\nsource = { virtual = "." }\ndependencies = [\n    { name = "django" },\n]\n\n[package.dev-dependencies]\ndev = [\n    { name = "jinja2" },\n]\n\n[[package]]\nname = "django"\nversion = "3.2"\nsource = { registry = "https://pypi.org/simple" }\ndependencies = [\n    { name = "pytz" },\n]\n\n[[package]]\nname = "jinja2"\nversion = "2.11.0"\nsource = { registry = "https://pypi.org/simple" }\n\n[[package]]\nname = "pytz"\nversion = "2024.1"\nsource = { registry = "https://pypi.org/simple" }\n`;
    expect(read('uv.lock', uv)).toEqual(['django 3.2 direct', 'jinja2 2.11.0 dev direct', 'pytz 2024.1 via django']);
    const poetry = `[[package]]\nname = "Django"\nversion = "3.2"\ngroups = ["main", "dev"]\n\n[package.dependencies]\npytz = "*"\n\n[[package]]\nname = "jinja2"\nversion = "2.11.0"\ngroups = ["dev"]\nfiles = [\n    {file = "x", hash = "y"},\n]\n\n[[package]]\nname = "old"\nversion = "1.0"\ncategory = "dev"\n\n[[package]]\nname = "mine"\nversion = "1.0"\n\n[package.source]\ntype = "git"\n\n[metadata]\nname = "no"\n`;
    expect(read('poetry.lock', poetry)).toEqual(['django 3.2', 'jinja2 2.11.0 dev', 'old 1.0 dev']);
    expect(read('Pipfile.lock', JSON.stringify({ default: { Django: { version: '==3.2' }, mine: { path: '.' } }, develop: { pytest: { version: '==7.0' } } }))).toEqual(['django 3.2', 'pytest 7.0 dev']);
    const plain = '# all\n-r base.txt\n--index-url https://x\nDjango[argon2]==3.2 ; python_version > "3"\nrequests >= 2.0\nflask\npillow==8.0.0 \\\n    --hash=sha256:abc\nmine @ git+https://github.com/a/b\nold==1.*\n';
    expect(read('requirements.txt', plain)).toEqual(['django 3.2', 'pillow 8.0.0']);
    expect(readLockfile('requirements.txt', plain).unpinned).toBe(4);
    expect(read('requirements-dev.txt', 'pytest==7.0')).toEqual(['pytest 7.0 dev']);
  });

  it('Go, Rust, Ruby, PHP, Java, .NET, Dart and Elixir', () => {
    const go = 'module x\n\ngo 1.21\n\nrequire (\n\tgithub.com/gin-gonic/gin v1.6.0\n\tgithub.com/a/b v1.0.0 // indirect\n\tgithub.com/c/d v3.0.0+incompatible\n\tgithub.com/e/f v1.0.0\n)\n\nrequire golang.org/x/text v0.3.2\n\nreplace github.com/a/b => github.com/fork/b v1.2.0\n\nreplace github.com/e/f => ../f\n';
    expect(read('go.mod', go)).toEqual(['github.com/c/d 3.0.0 direct', 'github.com/fork/b 1.2.0', 'github.com/gin-gonic/gin 1.6.0 direct', 'golang.org/x/text 0.3.2 direct']);
    const cargo = '[[package]]\nname = "app"\nversion = "0.1.0"\ndependencies = [\n "hyper",\n]\n\n[[package]]\nname = "hyper"\nversion = "0.13.1"\nsource = "registry+https://github.com/rust-lang/crates.io-index"\ndependencies = [\n "h2 0.2.7",\n]\n\n[[package]]\nname = "h2"\nversion = "0.2.7"\nsource = "registry+https://github.com/rust-lang/crates.io-index"\n';
    expect(read('Cargo.lock', cargo)).toEqual(['h2 0.2.7 via hyper', 'hyper 0.13.1 direct']);
    const gem = 'PATH\n  remote: .\n  specs:\n    mine (0.1.0)\n\nGEM\n  remote: https://rubygems.org/\n  specs:\n    nokogiri (1.15.0-x86_64-linux)\n      racc (~> 1.4)\n    racc (1.7.0)\n\nPLATFORMS\n  ruby\n\nDEPENDENCIES\n  mine!\n  nokogiri (~> 1.15)\n\nCHECKSUMS\n  racc (1.7.0) sha256=x\n';
    expect(read('Gemfile.lock', gem)).toEqual(['nokogiri 1.15.0 direct', 'racc 1.7.0 via nokogiri']);
    expect(read('composer.lock', JSON.stringify({ packages: [{ name: 'Symfony/http-kernel', version: 'v5.4.0' }, { name: 'a/b', version: 'dev-main' }], 'packages-dev': [{ name: 'phpunit/phpunit', version: '8.5.0' }] }))).toEqual(['phpunit/phpunit 8.5.0 dev', 'symfony/http-kernel 5.4.0']);
    expect(read('gradle.lockfile', '# x\norg.a:b:1.0=runtimeClasspath,testRuntimeClasspath\njunit:junit:4.12=testCompileClasspath\nempty=annotationProcessor\n')).toEqual(['junit:junit 4.12 dev', 'org.a:b 1.0']);
    expect(read('packages.lock.json', JSON.stringify({ dependencies: { 'net8.0': { 'Newtonsoft.Json': { type: 'Direct', resolved: '12.0.1' }, mine: { type: 'Project' } } } }))).toEqual(['Newtonsoft.Json 12.0.1 direct']);
    expect(read('pubspec.lock', 'packages:\n  http:\n    dependency: "direct main"\n    source: hosted\n    version: "0.13.0"\n  test:\n    dependency: "direct dev"\n    source: hosted\n    version: "1.0.0"\n  flutter:\n    dependency: "direct main"\n    source: sdk\n    version: "0.0.0"\n')).toEqual(['http 0.13.0 direct', 'test 1.0.0 dev direct']);
    expect(read('mix.lock', '%{\n  "plug": {:hex, :plug, "1.10.0", "abc", [:mix], [], "hexpm", "x"},\n  "mine": {:git, "https://x", "abc", []},\n}\n')).toEqual(['plug 1.10.0']);
  });

  it('knows which files to read', () => {
    const paths = ['package-lock.json', 'web/yarn.lock', 'web/package.json', 'web/lib/package.json', 'package.json', 'node_modules/x/yarn.lock', 'test/fixtures/go.mod', 'requirements/base.txt', 'dev-requirements.txt', 'package.json.lock'];
    expect(paths.filter(isLockfile)).toEqual(['package-lock.json', 'web/yarn.lock', 'dev-requirements.txt']);
    expect(manifestsOf('web/yarn.lock', paths)).toEqual(['web/package.json', 'web/lib/package.json']);
    expect(manifestsOf('package-lock.json', paths)).toEqual([]);
  });

  it('says so when a file cannot be read', () => {
    expect(() => readLockfile('package-lock.json', '{ "a": 1\n<<<<<<< HEAD\n')).toThrow('unfinished merge');
    expect(() => readLockfile('package-lock.json', '{')).toThrow();
  });
});

describe('versions', () => {
  it.each([
    ['npm', '1.9.0', '1.10.0'], ['npm', '1.0.0-rc.2', '1.0.0-rc.10'], ['npm', '1.0.0-rc.1', '1.0.0'], ['npm', '1.0.0-1', '1.0.0-a'],
    ['PyPI', '3.2', '3.2.1'], ['PyPI', '3.2rc1', '3.2'], ['PyPI', '1.0a2', '1.0b1'], ['PyPI', '1.0', '1.0.post1'], ['PyPI', '1.0.dev1', '1.0a1'],
    ['RubyGems', '5.2.0.beta1', '5.2.0'], ['Packagist', '8.0.0-alpha1', '8.0.0-beta1'], ['Maven', '2.0-SNAPSHOT', '2.0'], ['Maven', '1.0', '1.0.1'],
    ['Go', '0.0.0-20200116001909-b77594299b42', '0.1.0'],
  ])('%s: %s is older than %s', (ecosystem, older, newer) => {
    expect(compareVersions(ecosystem, older, newer)).toBeLessThan(0);
    expect(compareVersions(ecosystem, newer, older)).toBeGreaterThan(0);
  });
  it.each([['PyPI', '3.2', '3.2.0'], ['npm', 'v1.0.0', '1.0.0+build'], ['Maven', '1.0.RELEASE', '1.0']])('%s: %s is the same as %s', (e, a, b) => expect(compareVersions(e, a, b)).toBe(0));

  it('finds the first version that closes all holes, staying as near as it can', () => {
    // The first hole is closed in both lines; the second begins in between
    expect(firstGood('npm', '4.0.0', [[{ from: '0', fixed: '4.1.0' }, { from: '5.0.0', fixed: '5.2.0' }], [{ from: '4.1.0', fixed: '4.1.3' }]])).toBe('4.1.3');
    expect(firstGood('npm', '4.0.0', [[{ from: '0', last: '4.5.0' }]])).toBeNull();
    expect(firstGood('npm', '4.0.0', [[]])).toBeNull();
  });
});

describe('OSV', () => {
  const report = (id: string, name: string, from: string, fixed: string | undefined, more: object = {}) => ({
    id, summary: `About ${id}`, modified: 'm', affected: [{ package: { ecosystem: 'npm', name }, ranges: [{ type: 'SEMVER', events: [{ introduced: from }, ...(fixed ? [{ fixed }] : [])] }] }], ...more,
  });
  /** A small OSV: it knows the reports and answers in pages. */
  const osv = (reports: any[], pages = false) => {
    http.mockImplementation(async ({ url, data }: any) => {
      if (url.includes('/vulns/')) return { data: reports.find((r) => url.endsWith(r.id)) };
      return {
        data: {
          results: data.queries.map(({ package: { name }, version, page_token }: any) => {
            const hit = reports.filter((r) => r.affected.some((a: any) => a.package.name === name && a.ranges.some(({ events: [f, t] }: any) => compareVersions('npm', version, f.introduced) >= 0 && (!t || compareVersions('npm', version, t.fixed) < 0))));
            if (!pages) return hit.length ? { vulns: hit.map(({ id, modified }) => ({ id, modified })) } : {};
            const at = Number(page_token ?? 0);
            return { vulns: hit.slice(at, at + 1).map(({ id, modified }) => ({ id, modified })), ...(at + 1 < hit.length && { next_page_token: String(at + 1) }) };
          }),
        },
      };
    });
  };
  const pkg = (name: string, version: string) => ({ ecosystem: 'npm', name, version, dev: false });

  it('puts reports about the same hole together and reads all pages', async () => {
    osv([
      report('CVE-1', 'a1', '0', '1.5.0', { aliases: ['GHSA-1'] }),
      report('GHSA-1', 'a1', '0', '1.5.0', { aliases: ['CVE-1'], database_specific: { severity: 'MODERATE' } }),
      report('GHSA-2', 'a1', '0', '1.2.0', { database_specific: { severity: 'HIGH' } }),
      report('GHSA-3', 'a1', '0', '9.0.0', { withdrawn: '2026-01-01' }),
      report('RUSTSEC-1', 'a1', '0', undefined, { affected: [{ ...report('', 'a1', '0', undefined).affected[0], database_specific: { informational: 'unmaintained' } }] }),
    ], true);
    const [found, ...others] = await checkPackages([pkg('fine', '1.0.0'), pkg('a1', '1.0.0')]);
    expect(others).toEqual([]);
    expect(found).toMatchObject({ package: { name: 'a1' }, upgrade: '1.5.0', left: 0 });
    expect(found.holes.map((h) => [h.id, h.severity, h.ids.length])).toEqual([['GHSA-1', 'medium', 2], ['GHSA-2', 'high', 1]]);
  });

  it('does not suggest a version with a hole of its own', async () => {
    osv([report('GHSA-b1', 'b1', '0', '1.5.0'), report('GHSA-b2', 'b1', '1.4.0', '1.5.2')]);
    expect(await checkPackages([pkg('b1', '1.0.0')])).toMatchObject([{ upgrade: '1.5.2', left: 0, holes: [{ id: 'GHSA-b1' }] }]);
  });

  it('says how many holes stay open', async () => {
    osv([report('GHSA-c1', 'c1', '0', '1.5.0'), report('GHSA-c2', 'c1', '0', undefined)]);
    expect(await checkPackages([pkg('c1', '1.0.0')])).toMatchObject([{ upgrade: '1.5.0', left: 1 }]);
    osv([report('GHSA-c3', 'c2', '0', undefined)]);
    expect(await checkPackages([pkg('c2', '1.0.0')])).toMatchObject([{ upgrade: null, left: 1 }]);
  });

  it('knows malware, and scores', async () => {
    osv([report('MAL-1', 'd1', '0', undefined)]);
    expect(await checkPackages([pkg('d1', '1.0.0')])).toMatchObject([{ holes: [{ malware: true, severity: 'critical' }] }]);
    // From the examples of FIRST
    expect(cvss3('CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H')).toBe(9.8);
    expect(cvss3('CVSS:3.1/AV:N/AC:L/PR:L/UI:N/S:C/C:L/I:L/A:N')).toBe(6.4);
    expect(cvss3('CVSS:3.0/AV:N/AC:H/PR:N/UI:R/S:U/C:L/I:N/A:N')).toBe(3.1);
    expect(cvss3('CVSS:3.1/AV:N')).toBeNull();
  });

  it('gives up rather than calling a package safe when OSV leaves something out', async () => {
    http.mockResolvedValue({ data: { results: [] } });
    await expect(checkPackages([pkg('e', '1.0.0')])).rejects.toThrow('OSV');
    // Nothing of the question is in the error, as it goes into the log
    http.mockRejectedValue({ response: { status: 400 }, config: { data: 'secret-package' } });
    const err: any = await checkPackages([pkg('e', '1.0.0')]).catch((e) => e);
    expect(err.message).toBe('OSV did not answer: 400');
    expect(JSON.stringify(err)).not.toContain('secret-package');
  });
});

describe('reading a repository', () => {
  const lock = JSON.stringify({ lockfileVersion: 1, dependencies: { a: { version: '1.0.0' } } });
  const github = (tree: any[], more: object = {}) =>
    http.mockImplementation(async ({ url }: any) =>
      url.includes('/git/blobs/') ? { data: url.endsWith('bad') ? '{' : lock } : url.includes('/git/trees/') ? { data: { tree, ...more } } : { data: { full_name: 'me/shop', default_branch: 'main', private: true, pushed_at: 'p' } }
    );
  const blob = (path: string, sha: string, size = 10) => ({ type: 'blob', path, sha, size });

  it('reads the lock files, and only when they changed', async () => {
    github([blob('package-lock.json', 's1'), blob('b/package-lock.json', 'bad'), blob('c/package-lock.json', 's3', 99e6), blob('README.md', 's4')]);
    const seen = await readRepository('t', 'me/shop');
    expect(seen).toMatchObject({ private: true, pushedAt: 'p', files: [{ path: 'package-lock.json', packages: 1 }, { problem: 'It could not be understood.' }, { problem: 'It is too large.' }] });
    http.mockClear();
    expect((await readRepository('t', 'me/shop', seen.signature)).files).toBeUndefined();
    expect(http).toHaveBeenCalledTimes(2);
    github([blob('package-lock.json', 'new')]);
    expect((await readRepository('t', 'me/shop', seen.signature)).files).toHaveLength(1);
  });

  it('says so when GitHub leaves files out, and takes an empty repository', async () => {
    github([], { truncated: true });
    expect((await readRepository('t', 'me/shop')).files).toMatchObject([{ problem: expect.stringContaining('more files') }]);
    http.mockImplementation(async ({ url }: any) => {
      if (url.includes('/git/trees/')) throw { response: { status: 409 } };
      return { data: { full_name: 'me/shop', default_branch: 'main', private: false, pushed_at: 'p' } };
    });
    expect((await readRepository('t', 'me/shop')).files).toEqual([]);
  });
});

describe('what is news', () => {
  const hole = (id: string, severity: any = 'high', more: object = {}) => ({ id, ids: [id], summary: id, severity, malware: false, published: null, affected: [], ...more });
  const file = (holes: any[], dev = false, path = 'package-lock.json', version = '1.0.0') => ({ path, checked: [{ package: { ecosystem: 'npm', name: 'a', version, dev }, holes, upgrade: '2.0.0', left: 0 }] });
  const told = (files: any[], known: any[] = [], first = false) => toFindings(files, known, first, 'now').map((f) => [f.report, f.news_at]);

  it('is a serious hole in the product, or malware anywhere', () => {
    expect(told([file([hole('1'), hole('2', 'medium'), hole('3', 'unknown'), hole('4', 'critical')])])).toEqual([['1', 'now'], ['2', null], ['3', null], ['4', 'now']]);
    expect(told([file([hole('1'), hole('m', 'critical', { malware: true })], true)])).toEqual([['1', null], ['m', 'now']]);
  });

  it('is nothing at the first look, but malware', () => {
    expect(told([file([hole('1'), hole('m', 'critical', { malware: true })])], [], true)).toEqual([['1', null], ['m', 'now']]);
  });

  it('is one finding for several files and versions, and in the product if one of them is', () => {
    const [f, ...others] = toFindings([file([hole('1')], true, 'x.lock'), file([hole('1')], false, 'y.lock', '1.1.0')], [], false);
    expect(others).toEqual([]);
    expect(f).toMatchObject({ dev: false, installed: [{ file: 'y.lock' }, { file: 'x.lock' }] });
  });

  it('is not what was known, unless it became serious', () => {
    const [old] = toFindings([file([hole('1', 'medium')])], [], true, 'before');
    expect(toFindings([file([hole('1', 'medium')])], [old], false, 'now')).toMatchObject([{ id: old.id, found_at: 'before', news_at: null }]);
    expect(toFindings([file([hole('1', 'high')])], [old], false, 'now')).toMatchObject([{ id: old.id, news_at: 'now' }]);
    // Known since the first look, and never told: still no news
    expect(told([file([hole('1')])], toFindings([file([hole('1')])], [], true))).toEqual([['1', null]]);
    // Under another name
    expect(toFindings([file([hole('GHSA-9', 'medium', { ids: ['GHSA-9', '1'] })])], [old], false)).toMatchObject([{ id: old.id, report: 'GHSA-9' }]);
  });
});

describe('alerts', () => {
  const at = '2026-12-26T12:00:00.000Z';
  const NOW = Date.parse('2026-12-26T12:01:00Z');
  const row = (name: string, more: Partial<NewsRow> = {}): NewsRow => ({
    watch_id: 'w1', user_id: 'u1', package: name, summary: 'Prototype pollution.', severity: 'high', malware: false, news_at: at, hidden_at: null, ended_at: null, package_watches: { repo: 'me/shop' },
    installed: [{ version: '1.0.0', file: 'f', dev: false, upgrade: '1.2.0', left: 0 }], ...more,
  });
  const channel: Channel = { id: 'c1', user_id: 'u1', since: '2026-12-01T00:00:00Z', last_sent_at: null, tell_fixed: true, tell_previews: false };
  const told = (run_id: string) => ({ channel_id: 'c1', run_id, thing: run_id, sha: null, state: 'told' as const, attempts: 1, next_try: at });

  it('says in one message what one check found', () => {
    const rows = asIncidents([row('lodash'), row('lodash', { summary: 'Injection' }), row('ws', { installed: [{ version: '7.0.0', file: 'f', dev: false, upgrade: null, left: 1 }] })]);
    expect(rows).toHaveLength(1);
    expect(plan(channel, rows, [], NOW)).toMatchObject({ failed: [{ row: rows[0] }], fixed: [], over: [] });
    const { title, items } = compose('failed', rows);
    expect(title).toBe('shop: 2 packages have known holes');
    expect(items[0].cause).toBe('lodash 1.0.0: Prototype pollution and 1 more. Version 1.2.0 closes them. ws 7.0.0: Prototype pollution. No version closes it yet.');
    expect(items[0].url).toMatch(/\/packages\?repo=w1$/);
  });

  it('is over when all of them are, and says nothing when they were hidden', () => {
    const later = '2026-12-26T12:00:30.000Z';
    expect(asIncidents([row('a', { ended_at: later }), row('b')])[0].status).toBe('ACTIVE');
    const [closed] = asIncidents([row('a', { ended_at: later }), row('b', { ended_at: later })]);
    expect(closed).toMatchObject({ status: 'RESOLVED', metadata: { fixed: { at: later, how: WORKS_AGAIN } } });
    expect(plan(channel, [closed], [told(closed.id)], NOW).fixed).toHaveLength(1);
    expect(compose('fixed', [closed]).title).toBe('shop: the reported holes are closed');
    const [hidden] = asIncidents([row('a', { hidden_at: later })]);
    expect(plan(channel, [hidden], [told(hidden.id)], NOW)).toMatchObject({ failed: [], fixed: [], over: [{ run_id: hidden.id }] });
  });
});
