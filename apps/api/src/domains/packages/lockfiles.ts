import { FAILSAFE_SCHEMA, load } from 'js-yaml';

/** Every value stays the text it is: 1.10 is a version and not the number 1.1. */
const parseYaml = (text: string) => load(text, { schema: FAILSAFE_SCHEMA }) as any;

/** A package at the exact version a lock file names. */
export interface Package {
  /** As OSV calls it: npm, PyPI, Go, … */
  ecosystem: string;
  name: string;
  version: string;
  /** Only used while developing. False where the lock file does not tell. */
  dev: boolean;
  /** Asked for by the project itself. Undefined where the lock file does not tell. */
  direct?: boolean;
  /** The package of the project that brings this one along. */
  via?: string;
}

export interface Reading {
  packages: Package[];
  /** Lines that name no exact version, so nothing can be said about them. */
  unpinned?: number;
}

/** Texts of other files a lock file cannot be understood without, by path. */
type Manifests = Record<string, string>;

interface Kind {
  test: RegExp;
  read: (text: string, manifests: Manifests, path: string) => Reading;
  manifests?: string;
}

const clean = (list: (Package | null)[]): Reading => {
  const found = new Map<string, Package>();
  for (const p of list) {
    if (!p?.name || !/^\d/.test(p.version ?? '')) continue; // from a folder or a Git address: no published version
    const key = `${p.name} ${p.version}`;
    const old = found.get(key);
    // Used by the product as well as for development: it is in the product
    if (!old || (old.dev && !p.dev) || (old.dev === p.dev && !old.direct && p.direct)) found.set(key, p);
  }
  return { packages: [...found.values()] };
};

// ─── Who brings a package along ───────────────────────────────────────────────

interface Node {
  name: string;
  version: string;
  needs: string[];
}

/** Goes from what the project asks for to everything that comes with it. The product goes first. */
function trace(ecosystem: string, nodes: Map<string, Node>, roots: { product: string[]; dev: string[] }): Package[] {
  const result = new Map<string, Package>();
  for (const dev of [false, true]) {
    let round = (dev ? roots.dev : roots.product).map((key) => ({ key, via: undefined as string | undefined }));
    while (round.length) {
      const next: typeof round = [];
      for (const { key, via } of round) {
        const node = nodes.get(key);
        if (!node || result.has(key)) continue;
        result.set(key, { ecosystem, name: node.name, version: node.version, dev, direct: !via, ...(via && { via }) });
        for (const need of node.needs) next.push({ key: need, via: via ?? node.name });
      }
      round = next;
    }
  }
  // Not reached: better taken for part of the product than left out
  for (const [key, node] of nodes) if (!result.has(key)) result.set(key, { ecosystem, name: node.name, version: node.version, dev: false });
  return [...result.values()];
}

type Dependencies = Record<string, any> | undefined;
const all = (entry: { dependencies?: Dependencies; optionalDependencies?: Dependencies; peerDependencies?: Dependencies } = {}): [string, any][] =>
  Object.entries({ ...entry.peerDependencies, ...entry.dependencies, ...entry.optionalDependencies });
const roots = <T>(projects: T[], find: (project: T, dev: boolean) => (string | undefined)[]) => ({
  product: projects.flatMap((p) => find(p, false)).filter((key) => key !== undefined),
  dev: projects.flatMap((p) => find(p, true)).filter((key) => key !== undefined),
});

/** "@scope/name@1.2.3" */
const split = (text: string): [string, string] => {
  const at = text.indexOf('@', 1);
  return at < 0 ? [text, ''] : [text.slice(0, at), text.slice(at + 1)];
};

// ─── JavaScript ───────────────────────────────────────────────────────────────

function npm(text: string): Reading {
  const lock = JSON.parse(text);
  if (!lock.packages) return clean(npmOld(lock.dependencies));

  const nodes = new Map<string, Node & { dev: boolean }>();
  /** A package is looked for in the folder of the one that needs it, then in the folders above. */
  const find = (from: string, name: string): string | undefined => {
    for (let folder = from; ; folder = folder.slice(0, Math.max(0, folder.lastIndexOf('/')))) {
      const key = `${folder ? `${folder}/` : ''}node_modules/${name}`;
      if (lock.packages[key]) return key;
      if (!folder) return undefined;
    }
  };
  const projects: string[] = [];
  for (const [key, entry] of Object.entries<any>(lock.packages)) {
    if (!key.includes('node_modules/')) projects.push(key);
    else if (!entry.link && !/^(git|file:)/.test(entry.resolved ?? '')) {
      const name = entry.name ?? key.slice(key.lastIndexOf('node_modules/') + 13);
      nodes.set(key, { name, version: entry.version, dev: !!entry.dev, needs: all(entry).flatMap(([need]) => find(key, need) ?? []) });
    }
  }
  const list = trace('npm', nodes, roots(projects, (key, dev) => (dev ? Object.entries(lock.packages[key].devDependencies ?? {}) : all(lock.packages[key])).map(([name]) => find(key, name))));
  return clean(list);
}

/** Before npm 7: folders inside folders, and no word about what the project itself asks for. */
const npmOld = (dependencies: Dependencies): Package[] =>
  Object.entries(dependencies ?? {}).flatMap(([key, entry]) => {
    const [name, version] = String(entry.version).startsWith('npm:') ? split(entry.version.slice(4)) : [key, entry.version];
    return [{ ecosystem: 'npm', name, version, dev: !!entry.dev }, ...npmOld(entry.dependencies)];
  });

/** Version 1 looks like YAML and is not. */
function yarnClassic(text: string): Record<string, any> {
  const entries: Record<string, any> = {};
  let entry: any;
  let part: any;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.startsWith('#')) continue;
    const unquoted = (t: string) => t.replace(/^"|"$/g, '');
    if (!line.startsWith(' ')) entries[line.replace(/:$/, '')] = entry = {};
    else if (/^ {2}\S.*:$/.test(line)) entry[line.trim().slice(0, -1)] = part = {};
    else {
      const [, key, value] = /^\s+("[^"]+"|\S+)\s+(.*)$/.exec(line) ?? [];
      if (key) (line.startsWith('    ') ? part : entry)[unquoted(key)] = unquoted(value);
    }
  }
  return entries;
}

function yarn(text: string, manifests: Manifests): Reading {
  const modern = /^__metadata:/m.test(text);
  const entries: Record<string, any> = modern ? parseYaml(text) : yarnClassic(text);
  const nodes = new Map<string, Node>();
  const bySpec = new Map<string, string>();
  const byName = new Map<string, Set<string>>();
  for (const [key, entry] of Object.entries(entries)) {
    if (key === '__metadata') continue;
    const specs = key.split(/,\s*/).map((s) => s.replace(/^"|"$/g, ''));
    let [name] = split(specs[0]);
    byName.set(name, (byName.get(name) ?? new Set()).add(key));
    specs.forEach((spec) => bySpec.set(spec, key));
    const range = split(specs[0])[1];
    let version = String(entry.version);
    if (modern) {
      const [real, from] = split(entry.resolution ?? '');
      name = real;
      if (!/^(npm|patch):/.test(from)) version = '';
    } else {
      if (range.startsWith('npm:') && range.includes('@', 5)) [name] = split(range.slice(4));
      if (/^(git|file:|https:\/\/(codeload\.)?github\.com)/.test(entry.resolved ?? 'file:')) version = '';
    }
    nodes.set(key, { name, version, needs: all(entry).map(([n, r]) => `${n}@${r}`) });
  }
  const find = (spec: string): string | undefined => {
    const known = bySpec.get(spec) ?? bySpec.get(spec.replace(/^(.[^@]*@)/, '$1npm:'));
    if (known) return known;
    // The project can force another version than a package asks for
    const same = byName.get(split(spec)[0]);
    return same?.size === 1 ? [...same][0] : undefined;
  };
  for (const node of nodes.values()) node.needs = node.needs.flatMap((spec) => find(spec) ?? []);
  const projects = Object.values(manifests).flatMap((json) => {
    try {
      return [JSON.parse(json)];
    } catch {
      return [];
    }
  });
  const specs = (deps: [string, any][]) => deps.map(([name, range]) => find(`${name}@${range}`));
  const from = roots(projects, (p, dev) => specs(dev ? Object.entries(p.devDependencies ?? {}) : all({ ...p, peerDependencies: undefined })));
  // In a modern lock file the project's own entries mix what is for development with the rest
  for (const node of nodes.values()) if (!node.version) node.needs = projects.length ? [] : node.needs;
  return clean(trace('npm', nodes, from));
}

function pnpm(text: string): Reading {
  // An installation of pnpm itself can stand before the one of the project
  const lock = parseYaml(text.slice(text.lastIndexOf('\n---\n') + 1).replace(/^---\n/, ''));
  const nodes = new Map<string, Node>();
  const slashes = Number.parseFloat(lock.lockfileVersion) < 6;
  const known = lock.snapshots ?? lock.packages ?? {};
  const find = (name: string, value: any): string | undefined => {
    const ref = String(value?.version ?? value);
    return [`${name}@${ref}`, ref, `/${name}@${ref}`, `/${name}/${ref}`].find((key) => known[key]);
  };
  for (const [key, entry] of Object.entries<any>(known)) {
    const plain = key.replace(/^\//, '').replace(/\(.*$/, '');
    const at = slashes ? plain.lastIndexOf('/') : plain.indexOf('@', 1);
    const more = lock.packages?.[plain] ?? entry;
    nodes.set(key, {
      name: more?.name ?? plain.slice(0, at),
      version: String(more?.version ?? plain.slice(at + 1).replace(slashes ? /_.*$/ : /^$/, '')),
      needs: all({ ...entry, peerDependencies: undefined }).flatMap(([name, ref]) => find(name, ref) ?? []),
    });
  }
  const projects = Object.values<any>(lock.importers ?? { '.': lock });
  return clean(trace('npm', nodes, roots(projects, (p, dev) => (dev ? Object.entries(p?.devDependencies ?? {}) : all(p ?? {})).map(([name, ref]) => find(name, ref)))));
}

function bun(text: string): Reading {
  const lock = JSON.parse(text.replace(/,(\s*[}\]])/g, '$1'));
  const nodes = new Map<string, Node>();
  const find = (from: string, name: string): string | undefined => {
    const path = from.match(/@[^/]+\/[^/]+|[^/]+/g) ?? [];
    for (; ; path.pop()) {
      const key = [...path, name].join('/');
      if (lock.packages[key]) return key;
      if (!path.length) return undefined;
    }
  };
  for (const [key, entry] of Object.entries<any>(lock.packages)) {
    const [name, version] = split(entry[0]);
    const more = entry.find((part: unknown) => part && typeof part === 'object') ?? {};
    nodes.set(key, { name, version, needs: all(more).flatMap(([need]) => find(key, need) ?? []) });
  }
  const projects = Object.entries<any>(lock.workspaces ?? {});
  return clean(trace('npm', nodes, roots(projects, ([path, p], dev) => (dev ? Object.entries(p.devDependencies ?? {}) : all(p)).map(([name]) => find(path ? p.name ?? '' : '', name)))));
}

// ─── Python, Rust: lists of [[package]] ───────────────────────────────────────

/** Reads just what lock files use of TOML: strings, and arrays as they are written. */
function blocks(text: string): Record<string, string>[] {
  const list: Record<string, string>[] = [];
  let block: Record<string, string> | null = null;
  let prefix = '';
  let open = '';
  for (const line of text.split(/\r?\n/)) {
    if (open) {
      block![open] += `\n${line}`;
      if (/^\s*\]/.test(line)) open = '';
      continue;
    }
    const head = /^\[(\[?)([^\]]+)\]/.exec(line);
    if (head) {
      const [, twice, name] = head;
      if (twice && /^packages?$/.test(name)) list.push((block = {}));
      else if (!/^packages?\./.test(name)) block = null;
      prefix = twice && /^packages?$/.test(name) ? '' : `${name.replace(/^packages?\./, '')}.`;
      continue;
    }
    const [, key, value] = /^\s*("[^"]+"|[\w.-]+)\s*=\s*(.*)$/.exec(line) ?? [];
    if (!key || !block) continue;
    const name = prefix + key.replace(/"/g, '');
    block[name] = /^"[^"]*"$/.test(value) ? value.slice(1, -1) : value;
    if (value.startsWith('[') && !/\]\s*(#.*)?$/.test(value)) open = name;
  }
  return list;
}
const strings = (array = '') => [...array.matchAll(/"([^"]*)"/g)].map((m) => m[1]);
const pypi = (name: string) => name.toLowerCase().replace(/[-_.]+/g, '-');

function uv(text: string): Reading {
  const list = blocks(text);
  const nodes = new Map<string, Node>();
  const find = (array: string): string[] =>
    [...array.matchAll(/\{ name = "([^"]+)"(?:, version = "([^"]+)")?/g)].flatMap(([, name, version]) =>
      list.filter((p) => p.name === name && (!version || p.version === version)).map((p) => `${p.name} ${p.version}`)
    );
  const parts = (p: Record<string, string>, start: string) => Object.keys(p).filter((k) => k.startsWith(start)).map((k) => p[k]).join('\n');
  const isProject = (p: Record<string, string>) => /\b(virtual|editable|directory) =/.test(p.source ?? '');
  for (const p of list) {
    if (isProject(p)) continue;
    nodes.set(`${p.name} ${p.version}`, { name: pypi(p.name), version: /\bregistry =/.test(p.source ?? '') ? p.version : '', needs: find(`${p.dependencies ?? ''}${parts(p, 'optional-dependencies.')}`) });
  }
  return clean(trace('PyPI', nodes, roots(list.filter(isProject), (p, dev) => find(dev ? parts(p, 'dev-dependencies.') : `${p.dependencies ?? ''}${parts(p, 'optional-dependencies.')}`))));
}

/** poetry.lock, pdm.lock and pylock.toml */
const pythonBlocks = (text: string): Reading =>
  clean(
    blocks(text).map((p) => {
      const local = /^(git|directory|file|url)$/.test(p['source.type'] ?? '') || p.git || p.path || p.vcs || p.directory;
      const groups = strings(p.groups);
      const dev = p.category === 'dev' || (groups.length > 0 && !groups.some((g) => g === 'main' || g === 'default'));
      return local ? null : { ecosystem: 'PyPI', name: pypi(p.name ?? ''), version: p.version, dev };
    })
  );

function pipfile(text: string): Reading {
  const lock = JSON.parse(text);
  const part = (deps: Dependencies, dev: boolean) =>
    Object.entries(deps ?? {}).map(([name, p]) => ({ ecosystem: 'PyPI', name: pypi(name), version: String(p.version ?? '').replace(/^==/, ''), dev }));
  return clean([...part(lock.default, false), ...part(lock.develop, true)]);
}

function requirements(text: string, _: Manifests, path: string): Reading {
  const dev = /dev|test|lint|doc|(^|[-_.])ci\b/i.test(path.split('/').pop()!.replace(/requirements/i, ''));
  let unpinned = 0;
  const list = text.replace(/\\\r?\n/g, ' ').split(/\r?\n/).map((line): Package | null => {
    const [, name, rest] = /^\s*([A-Za-z0-9][\w.-]*)\s*(?:\[[^\]]*\])?\s*([^#;]*)/.exec(line) ?? [];
    if (!name) return null;
    const version = /^===?\s*([^\s,*]+)(\s|$)/.exec(rest)?.[1];
    if (version) return { ecosystem: 'PyPI', name: pypi(name), version, dev };
    unpinned++;
    return null;
  });
  return { ...clean(list), ...(unpinned && { unpinned }) };
}

function cargo(text: string): Reading {
  const list = blocks(text);
  const nodes = new Map<string, Node>();
  const find = (array?: string): string[] =>
    strings(array).flatMap((need) => {
      const [name, version] = need.split(' ');
      return list.filter((p) => p.name === name && (!version || p.version === version)).map((p) => `${p.name} ${p.version}`);
    });
  for (const p of list) if (p.source) nodes.set(`${p.name} ${p.version}`, { name: p.name, version: p.source.startsWith('registry+') || p.source.startsWith('sparse+') ? p.version : '', needs: find(p.dependencies) });
  return clean(trace('crates.io', nodes, roots(list.filter((p) => !p.source), (p, dev) => (dev ? [] : find(p.dependencies)))));
}

// ─── Go, Ruby, PHP, Java, .NET, Dart, Elixir ──────────────────────────────────

function go(text: string): Reading {
  const lines = text.split(/\r?\n/);
  const inside = (word: string) => {
    let open = false;
    return lines.flatMap((line) => {
      if (open && /^\s*\)/.test(line)) open = false;
      else if (open) return [line.trim()];
      else if (new RegExp(`^${word}\\s*\\(`).test(line)) open = true;
      else if (line.startsWith(`${word} `)) return [line.slice(word.length).trim()];
      return [];
    });
  };
  const replaced = new Map(
    inside('replace').map((line) => {
      const [from, to = ''] = line.replace(/\/\/.*$/, '').split('=>').map((side) => side.trim());
      return [from.split(/\s+/).slice(0, 2).join(' '), to.split(/\s+/)] as const;
    })
  );
  return clean(
    inside('require').map((line) => {
      const [name, version = ''] = line.split(/\s+/);
      const [newName, newVersion = ''] = replaced.get(`${name} ${version}`) ?? replaced.get(name) ?? [name, version];
      return { ecosystem: 'Go', name: newName, version: newVersion.replace(/^v|\+incompatible$/g, ''), dev: false, direct: !/\/\/\s*indirect/.test(line) };
    })
  );
}

function ruby(text: string): Reading {
  const nodes = new Map<string, Node>();
  const direct: string[] = [];
  let section = '';
  let gem: Node | undefined;
  for (const line of text.split(/\r?\n/)) {
    if (/^\S/.test(line)) section = line.trim();
    else if (section === 'DEPENDENCIES') direct.push(line.trim().split(/[\s!]/)[0]);
    else if (section === 'GEM') {
      const [, name, version] = /^ {4}(\S+) \(([^)]+)\)/.exec(line) ?? [];
      // "1.15.0-x86_64-linux": built for one system, the same version
      if (name) nodes.set(name, (gem = { name, version: version.split('-')[0], needs: nodes.get(name)?.needs ?? [] }));
      else if (/^ {6}\S/.test(line)) gem?.needs.push(line.trim().split(' ')[0]);
    }
  }
  return clean(trace('RubyGems', nodes, { product: direct, dev: [] }));
}

function composer(text: string): Reading {
  const lock = JSON.parse(text);
  const part = (list: any[] = [], dev: boolean) => list.map((p) => ({ ecosystem: 'Packagist', name: String(p.name).toLowerCase(), version: String(p.version).replace(/^v/, ''), dev }));
  return clean([...part(lock.packages, false), ...part(lock['packages-dev'], true)]);
}

const gradle = (text: string, _: Manifests, path: string): Reading =>
  clean(
    text.split(/\r?\n/).map((line) => {
      const [, group, artifact, version, uses] = /^([^#:=\s]+):([^:=]+):([^=]+)=(.*)$/.exec(line) ?? [];
      return group ? { ecosystem: 'Maven', name: `${group}:${artifact}`, version, dev: path.includes('buildscript') || uses.split(',').every((use) => /test/i.test(use)) } : null;
    })
  );

const nuget = (text: string): Reading =>
  clean(
    Object.values<any>(JSON.parse(text).dependencies ?? {}).flatMap((framework) =>
      Object.entries<any>(framework).map(([name, p]) => (p.type === 'Project' ? null : { ecosystem: 'NuGet', name, version: p.resolved, dev: false, direct: p.type === 'Direct' }))
    )
  );

const dart = (text: string): Reading =>
  clean(
    Object.entries<any>(parseYaml(text).packages ?? {}).map(([name, p]) =>
      p.source === 'hosted' ? { ecosystem: 'Pub', name, version: String(p.version), dev: p.dependency === 'direct dev', direct: /^direct/.test(p.dependency) } : null
    )
  );

const elixir = (text: string): Reading =>
  clean([...text.matchAll(/^\s*"[^"]+":\s*\{:hex, :"?([\w.]+)"?, "([^"]+)"/gm)].map(([, name, version]) => ({ ecosystem: 'Hex', name, version, dev: false })));

// ─── Which file is what ───────────────────────────────────────────────────────

const KINDS: Kind[] = [
  { test: /^(package-lock|npm-shrinkwrap)\.json$/, read: npm },
  { test: /^yarn\.lock$/, read: yarn, manifests: 'package.json' },
  { test: /^pnpm-lock\.yaml$/, read: pnpm },
  { test: /^bun\.lock$/, read: bun },
  { test: /^uv\.lock$/, read: uv },
  { test: /^(poetry|pdm)\.lock$|^pylock(\..+)?\.toml$/, read: pythonBlocks },
  { test: /^Pipfile\.lock$/, read: pipfile },
  { test: /^requirements([-_.].*)?\.txt$|^[\w.-]+[-_.]requirements\.txt$/i, read: requirements },
  { test: /^go\.mod$/, read: go },
  { test: /^Cargo\.lock$/, read: cargo },
  { test: /^(Gemfile\.lock|gems\.locked)$/, read: ruby },
  { test: /^composer\.lock$/, read: composer },
  { test: /^(buildscript-)?gradle\.lockfile$/, read: gradle },
  { test: /^packages\.lock\.json$/, read: nuget },
  { test: /^pubspec\.lock$/, read: dart },
  { test: /^mix\.lock$/, read: elixir },
];

/** Copies of other people's projects, and lock files that only serve as an example in a test. */
const ELSEWHERE = /(^|\/)(node_modules|vendor|bower_components|third_party|\.yarn|fixtures|__fixtures__|testdata)\//;

const nameOf = (path: string) => path.split('/').pop()!;
const folderOf = (path: string) => path.slice(0, path.length - nameOf(path).length);
const kindOf = (path: string) => (ELSEWHERE.test(path) ? undefined : KINDS.find((kind) => kind.test.test(nameOf(path))));

export const isLockfile = (path: string): boolean => Boolean(kindOf(path));

/** The other files that are needed to read this one. */
export function manifestsOf(path: string, paths: string[]): string[] {
  const wanted = kindOf(path)?.manifests;
  return wanted ? paths.filter((p) => nameOf(p) === wanted && p.startsWith(folderOf(path)) && !ELSEWHERE.test(p)) : [];
}

export function readLockfile(path: string, text: string, manifests: Manifests = {}): Reading {
  const kind = kindOf(path);
  if (!kind) throw new Error(`${path} is no lock file ServX knows`);
  if (/^(<{7}|>{7}) /m.test(text)) throw new Error('It holds an unfinished merge.');
  return kind.read(text, manifests, path);
}
