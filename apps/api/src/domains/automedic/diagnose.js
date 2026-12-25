'use strict';

/**
 * Reads the log of a failed build, test run or start, and says what broke, where, and what to do.
 * Rules only: no AI, so it answers at once, costs nothing and never invents a cause.
 *
 * The same file lives in the Automedic-Pipeline repository (src/services/diagnose.js). Change both.
 *
 * @typedef {{
 *   kind: string, title: string, fix: string,
 *   errorLine: string, excerpt: string[],
 *   file?: string, line?: number, missingFile?: string,
 * }} Diagnosis
 */

const RUNNER = /^(?:##\[(?:group|endgroup)\]|shell: \/|\[command\])/;
const MAX_LINES = 4000;
const MAX_LINE = 500; // keeps every pattern fast on minified code
const CONTEXT = { before: 2, after: 9 };

 
const COLOURS = /\u001b\[[0-9;?]*[ -/]*[@-~]/g;
// "[2026-01-01T00:00:00.000Z] ", "2026-01-01T00:00:00.0000000Z ", "##[error]"
const PREFIX = /^\uFEFF?(?:\[?\d{4}-\d\d-\d\dT[\d:.]+Z\]?\s?)?(?:##\[(?:error|warning)\])?(?:\[WebServer\] )?/;

const clean = (line) => String(line ?? '').replace(COLOURS, '').replace(PREFIX, '').slice(0, MAX_LINE).trimEnd();

const isPath = (name) => /^[./@~]|^[a-z]:[\\/]/i.test(name) && !/^@[^/]+\/[^/]+/.test(name);
/** "@scope/name/part" -> "@scope/name", "name/part" -> "name" */
const packageOf = (name) => name.split('/').slice(0, name.startsWith('@') ? 2 : 1).join('/');
const list = (names) => [...new Set(names)].slice(0, 5).join(', ');

const missingModule = (name, from) => {
  if (isPath(name)) {
    return {
      kind: 'missing-file',
      title: `${from ? `${short(from)} imports` : 'The code imports'} "${name}", and that file does not exist.`,
      fix: 'Check the spelling of the path, capital letters included (servers tell them apart, Windows and macOS do not), and that the file was committed.',
      missingFile: name,
    };
  }
  const pkg = packageOf(name);
  return {
    kind: 'missing-package',
    title: `The package "${pkg}" is used, but it is not installed.`,
    fix: `Add it with \`npm install ${pkg}\` and commit package.json together with the lockfile. If it is there already, check its spelling, and that it is not only in devDependencies while the server installs production packages.`,
  };
};

const missingVariable = (name) => ({
  kind: 'missing-variable',
  title: `The environment variable ${name} is not set.`,
  fix: `Add ${name} to the environment variables of this service at your host (and to the secrets of the pipeline, if it failed there), then deploy again.`,
});

/** The first name on the line that looks like an environment variable: DATABASE_URL, not ENOENT or JSON. */
const variableIn = (line) => /\b([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+)\b/.exec(line)?.[1];

const UNSET =
  /\b[A-Z][A-Z0-9]*_[A-Z0-9_]+\b.*\b(?:not (?:set|defined|configured|provided)|(?:is )?(?:missing|required|undefined)|must be (?:set|defined|provided))\b|\b(?:missing|undefined|required)\b.*\benv(?:ironment)?\b.*\b[A-Z][A-Z0-9]*_[A-Z0-9_]+\b|Environment variable not found: [A-Z]/;
const readUnset = (line) => {
  const name = variableIn(line);
  return name ? missingVariable(name) : null;
};

const noConnection = (line) => {
  const where = /\b(?:ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EAI_AGAIN)\s+([\w.:[\]-]+)/.exec(line)?.[1];
  return {
    kind: 'no-connection',
    title: `It could not reach ${where ? short(where) : 'another server'}.`,
    fix: 'Check the address in the environment variables, that the other server is running, and that it accepts connections from this host.',
  };
};

const noPermission = () => ({
  kind: 'no-permission',
  title: 'The program may not use a file or port it needs.',
  fix: 'Check who owns the file, whether a script is marked executable (`git update-index --chmod=+x <file>`), and use a port above 1024.',
});

/** Shown in a sentence: the end of a long path says enough. */
function short(path) {
  return path.length <= 48 ? path : `…/${path.split(/[\\/]/).slice(-2).join('/')}`;
}

/**
 * From the most telling to the vaguest. Of all lines that match, the best rule wins,
 * and with the same rule the first line: what follows an error is often only its consequence.
 * `read(match, lines, at)` returns null when the line only looked like it.
 */
const RULES = [
  // ── The machine ──
  {
    test: /JavaScript heap out of memory|Reached heap limit|Out of memory \(used over|\bOOMKilled\b|exceeded its memory limit|Killed process \d+|out of memory\b.*\bkilled/i,
    read: () => ({
      kind: 'out-of-memory',
      title: 'It ran out of memory and was stopped.',
      fix: 'Give Node more room with NODE_OPTIONS=--max-old-space-size=<MB> if the machine has it, use a larger plan, or find what loads too much at once.',
    }),
  },
  {
    test: /ENOSPC|no space left on device/i,
    read: () => ({ kind: 'disk-full', title: 'The disk of the build machine is full.', fix: 'Clear the build cache, and look for large files or packages that need not be there.' }),
  },
  // ── Installing packages ──
  {
    test: /can only install packages when your package\.json and (?:package-lock|npm-shrinkwrap)|ERR_PNPM_OUTDATED_LOCKFILE|lockfile (?:had changes, but lockfile is frozen|would have been modified|needs to be updated)|Your lockfile needs to be updated/i,
    read: (_m, lines, at) => {
      const missing = lines.slice(at, at + 40).map((l) => /Missing: (\S+) from lock file/.exec(l)?.[1]).filter(Boolean);
      return {
        kind: 'lockfile',
        title: `The lockfile does not match package.json${missing.length ? `: ${list(missing)} ${missing.length > 1 ? 'are' : 'is'} missing from it` : ''}.`,
        fix: 'Run the install on your machine (`npm install`, `pnpm install`, `yarn` or `bun install`) and commit the changed lockfile.',
        file: 'package.json',
      };
    },
  },
  {
    test: /['"]?((?:@[\w.-]+\/)?[\w.-]+)@([^\s'"]+)['"]? is not in (?:this|the npm) registry|ERR_PNPM_FETCH_404.*\/([\w@.%-]+): Not Found|GET\s+https?:\/\/registry\.npmjs\.org\/(\S+?)(?: failed)? - 404/i,
    read: (m) => {
      const name = m[1] || decodeURIComponent(m[3] || m[4]);
      return {
        kind: 'unknown-package',
        title: `The package "${name}" does not exist in the npm registry.`,
        fix: 'Check its spelling in package.json. If it is private, the build needs a token that may read it.',
        file: 'package.json',
      };
    },
  },
  {
    test: /No matching version found for ((?:@[\w.-]+\/)?[\w.-]+)@([^\s]+?)\.?$/i,
    read: (m) => ({
      kind: 'unknown-version',
      title: `Version ${m[2]} of "${m[1]}" does not exist.`,
      fix: `See the versions there are with \`npm view ${m[1]} versions\`, and correct package.json.`,
      file: 'package.json',
    }),
  },
  {
    test: /ERESOLVE (?:unable to resolve|could not resolve)|ERR_PNPM_PEER_DEP_ISSUES/i,
    read: (_m, lines, at) => {
      const peer = lines.slice(at, at + 25).map((l) => /peer (\S+?)@"([^"]+)" from (\S+)/.exec(l)).find(Boolean);
      return {
        kind: 'package-conflict',
        title: peer ? `${peer[3]} needs ${peer[1]} ${peer[2]}, but the project uses another version.` : 'Two packages need different versions of the same package.',
        fix: 'Move the packages to versions that fit together. `--legacy-peer-deps` only hides the conflict.',
        file: 'package.json',
      };
    },
  },
  {
    test: /EJSONPARSE/,
    read: () => ({ kind: 'broken-json', title: 'package.json is not valid JSON.', fix: 'Look for a comma too many, a missing quote, or leftover conflict marks (<<<<<<<).', file: 'package.json' }),
  },
  {
    test: /Missing script: "?([^"\s]+)"?|error: Script not found "([^"]+)"/i,
    read: (m) => ({
      kind: 'missing-script',
      title: `package.json has no script named "${m[1] || m[2]}".`,
      fix: 'Correct the build or start command at your host, or add the script to package.json.',
      file: 'package.json',
    }),
  },
  {
    test: /(?:Could not find a version that satisfies the requirement|No matching distribution found for) ([^\s(]+)/,
    read: (m) => ({ kind: 'unknown-package', title: `pip cannot find "${m[1]}".`, fix: 'Check the name and version in requirements.txt, and that the package supports this version of Python.', file: 'requirements.txt' }),
  },
  // ── Code that cannot be built ──
  {
    test: /^(.+?\.[cm]?tsx?)(?:\((\d+),\d+\)|:(\d+):\d+)(?::| -)+ error (TS\d+): (.+)$/,
    read: (m, lines) => {
      const module = /Cannot find module '([^']+)'/.exec(m[5]);
      const total = lines.filter((l) => /error TS\d+:/.test(l)).length;
      const more = total > 1 ? ` There ${total === 2 ? 'is 1 more type error' : `are ${total - 1} more type errors`} in the log.` : '';
      return {
        ...(module
          ? missingModule(module[1], m[1])
          : { kind: 'type-error', title: `TypeScript: ${m[5].trim()}`, fix: `Correct ${short(m[1])} at line ${m[2] || m[3]}. \`npx tsc --noEmit\` shows the same on your machine.` }),
        ...(more && { note: more.trim() }),
        file: m[1].trim(),
        line: Number(m[2] || m[3]),
      };
    },
  },
  {
    test: /^Type error: (.+)$/, // Next.js names the file on the line before
    read: (m, lines, at) => {
      const above = lines.slice(Math.max(0, at - 3), at).map((l) => /^\.?\/?(\S+\.[cm]?tsx?):(\d+)/.exec(l.trim())).filter(Boolean).pop();
      const module = /Cannot find module '([^']+)'/.exec(m[1]);
      return {
        ...(module ? missingModule(module[1], above?.[1]) : { kind: 'type-error', title: `TypeScript: ${m[1].trim()}`, fix: 'Correct the named line. `npx tsc --noEmit` shows the same on your machine.' }),
        ...(above && { file: above[1], line: Number(above[2]) }),
      };
    },
  },
  {
    test: /(?:Could not resolve|failed to resolve import) "([^"]+)" from "([^"]+)"|Module not found: (?:Error: )?Can't resolve '([^']+)'(?: in '([^']+)')?/i,
    read: (m, lines, at) => {
      // Webpack and Next name the file on the line before, as "./src/app/page.tsx:3:1"
      const above = lines.slice(Math.max(0, at - 3), at).map((l) => /^\.?\/?([\w@()[\]./-]+\.[cm]?[jt]sx?)(?::(\d+))?/.exec(l.trim())).filter(Boolean).pop();
      const file = m[2] || above?.[1];
      return { ...missingModule(m[1] || m[3], file), file, line: above && !m[2] ? Number(above[2]) || undefined : undefined };
    },
  },
  {
    test: /"([^"]+)" is not exported by "([^"]+)", imported by "([^"]+)"|export '([^']+)' .*was not found in '([^']+)'/i,
    read: (m) => ({
      kind: 'missing-export',
      title: `"${m[1] || m[4]}" is imported from ${short(m[2] || m[5])}, which does not export it.`,
      fix: 'Export it there, or correct the name in the import.',
      file: m[3],
    }),
  },
  // ── Code that does not start ──
  {
    test: /Cannot find (?:module|package) '([^']+)'(?: (?:imported )?from '?([^'\s]+)'?)?/,
    read: (m, lines, at) => {
      const from = m[2] || lines.slice(at, at + 4).map((l) => /^\s*- (\S+)$/.exec(l)?.[1]).find(Boolean);
      return { ...missingModule(m[1], from), file: from };
    },
  },
  {
    test: /ModuleNotFoundError: No module named '([^']+)'/,
    read: (m) => ({
      kind: 'missing-package',
      title: `The Python package "${m[1]}" is used, but it is not installed.`,
      fix: `Add it to requirements.txt (its name there can differ from "${m[1]}") and deploy again.`,
    }),
  },
  {
    test: /KeyError: '([A-Z][A-Z0-9_]+)'/,
    read: (m) => missingVariable(m[1]),
  },
  {
    test: new RegExp(`^(?:Uncaught )?\\w*Error\\b.*(?:${UNSET.source})`, 'i'),
    read: (m) => readUnset(m.input),
  },
  {
    test: /EADDRINUSE.*?(?::|port )(\d{2,5})\b/,
    read: (m) => ({ kind: 'port-in-use', title: `Port ${m[1]} is already taken by another process.`, fix: 'Listen on process.env.PORT, and make sure the program starts only once.' }),
  },
  {
    test: /No open ports detected|Port scan timeout reached|failed to bind to \$PORT/i,
    read: () => ({
      kind: 'no-open-port',
      title: 'The program started, but the host saw no open port, so it stopped the deployment.',
      fix: 'Listen on process.env.PORT and on host 0.0.0.0, not on localhost, and open the port before slow work such as connecting to a database.',
    }),
  },
  {
    test: /^SyntaxError: (.+)$|^\s*(?:\[\S+\] )*(?:.*: )?(?:Failed to parse source|Unexpected token|Parse error|Expected ["'`][^"'`]+["'`] but found).*$|Transform failed with \d+ error/,
    read: (m) => {
      if (/^SyntaxError: .*(?:JSON|module '|does not provide an export)/.test(m.input)) {
        const name = /does not provide an export named '([^']+)'/.exec(m.input);
        return name
          ? { kind: 'missing-export', title: `"${name[1]}" is imported from a file that does not export it.`, fix: 'Export it there, or correct the name in the import.' }
          : { kind: 'broken-json', title: `Something that should be JSON is not: ${m[1]}.`, fix: 'Look at what the named line reads: the file or answer is empty, cut off or not JSON.' };
      }
      const file = /([\w@[\]./-]+\.\w+): Failed to parse source/.exec(m.input)?.[1];
      return { ...(file && { file }), kind: 'syntax-error', title: `${file ? short(file) : 'The code'} has a syntax error, so it cannot be read.`, fix: 'Look at the named place for a missing bracket, quote or comma, or leftover conflict marks (<<<<<<<).' };
    },
  },
  // ── Checks ──
  {
    tests: true,
    test: /^\s*FAIL\s+(\S+)|^\s*(?:×|✕|✗)\s+(.+?)(?:\s+\d+\s?ms|\s+\(\d+ ms\))?$|^FAILED (\S+?)::/,
    read: (m, lines) => {
      if (/^Build failed/.test(m[2] || '')) return null;
      const name = m[2] || /●\s+(.+)$/.exec(lines.find((l) => /^\s*● /.test(l)) || '')?.[1] || lines.map((l) => /^\s*FAIL\s+\S+ > (.+)$/.exec(l)?.[1]).find(Boolean);
      const file = m[1] || m[3] || lines.map((l) => /^\s*FAIL\s+(\S+\.\w+)/.exec(l)?.[1]).find(Boolean);
      const report = lines.slice(Math.max(0, lines.findIndex((l) => /^\s*● (?!Console)|^\s*FAIL\s+\S+ > /.test(l))));
      const expected = report.find((l) => /^\s*(?:AssertionError|Error): |^E\s+assert/.test(l))?.trim();
      return {
        kind: 'test-failed',
        title: name ? `The test "${name.trim()}" fails${expected ? `: ${expected.replace(/^\w*Error: /, '').replace(/ \/\/ Object\.is equality$/, '')}` : ''}.` : 'A test fails.',
        fix: TEST_FIX,
        file,
      };
    },
  },
  {
    test: /^\s*(\d+):\d+\s+error\s+(.+?)\s{2,}(\S+)\s*$/,
    read: (m, lines, at) => ({
      kind: 'lint-error',
      title: `The code check stops at: ${m[2]} (${m[3]}).`,
      fix: 'Correct the line, or run the check with `--fix` if the rule supports it.',
      file: lines.slice(0, at).reverse().find((l) => /^\S*[\\/]\S+\.\w+$/.test(l)),
      line: Number(m[1]),
    }),
  },
  {
    test: /^\.?\/?([\w./-]+\.(?:go|c|cc|cpp|h|java|kt|swift)):(\d+)(?::\d+)?:\s+(?:error:\s*)?(.+)$/,
    read: (m) => ({ kind: 'compile-error', title: `The compiler stops at: ${m[3].trim()}`, fix: `Correct ${short(m[1])} at line ${m[2]}.`, file: m[1], line: Number(m[2]) }),
  },
  // ── Everything else that says something ──
  {
    test: /(?:^|: )(?:line \d+: )?([\w./-]+): (?:command )?not found$/,
    read: (m) => ({
      kind: 'missing-command',
      title: `The command "${m[1]}" does not exist on the build machine.`,
      fix: 'Check its spelling in the build command. If it comes with a package, add that package to the project.',
    }),
  },
  { test: /^\S*Error\b.*\b(?:ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EAI_AGAIN)\b/, read: (m) => noConnection(m.input) },
  { test: /^\S*Error\b.*(?:\bEACCES\b|permission denied)/i, read: noPermission },
  {
    test: /^(?:Uncaught )?((?:[A-Z]\w*)?(?:Error|Exception))(?: \[[^\]]+\])?: (.+)$/,
    read: (m) => ({
      kind: 'crash',
      title: `The program stopped with: ${m[1] === 'Error' ? '' : `${m[1]}: `}${m[2].trim()}`,
      fix: 'Look at the named line, and at what the value holds when it gets there.',
    }),
  },
  // Programs also say this and carry on, so an error that stopped them comes first
  { test: UNSET, read: (m) => readUnset(m.input) },
  { test: /\b(?:ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EAI_AGAIN)\b/, read: (m) => noConnection(m.input) },
  { test: /\bEACCES\b|permission denied/i, read: noPermission },
  {
    test: /^(?:npm (?:ERR!|error) (?!code|errno|path|command|A complete log|Lifecycle)|error:? |✗ |fatal: |ERROR:? )(.{8,})$/i,
    read: (m) => ({ kind: 'other', title: m[1].trim(), fix: 'The lines around this one in the log tell more.' }),
  },
];

// Folders may be named "(group)" or "[id]", as Next.js does
const OWN_FILE = /(?:^|[\s("'])((?:file:\/\/)?(?:[A-Za-z]:)?[\\/]?(?:(?:\([\w.-]+\)|[\w@[\].-]+)[\\/])*[\w@[\].-]+\.(?:[cm]?[jt]sx?|vue|svelte|py|rb|go|rs|java|php))[:(](\d+)/;
const FOREIGN = /node_modules|node:|\(<anonymous>\)|<anonymous_script>|<frozen|site-packages|\/rustc\//;

/** The first place in the user's own code that is named near the error. */
function findPlace(lines, at) {
  const near = [...lines.slice(at, at + 40), ...lines.slice(Math.max(0, at - 8), at).reverse()];
  for (const line of near) {
    if (FOREIGN.test(line)) continue;
    const python = /File "([^"]+)", line (\d+)/.exec(line);
    const m = python || OWN_FILE.exec(line);
    if (m) return { file: m[1], line: Number(m[2]) };
  }
  return {};
}

const TEST_FIX = 'Run this test on your machine. Either the code broke something it checks, or the test needs to follow a change you made on purpose.';
const PLAYWRIGHT_TEST = /^\s+(?:\d+\) )?(?:\[[^\]]+\] › )?(\S+?\.[cm]?[jt]sx?):(\d+):\d+ › (.+?)[\s─=]*$/;

/** Where the runner reports the first test that failed: its name, the line of its report, and its own file. */
const REPORTS = [
  // Playwright. Tests that passed at the second try have a report too, so the list at the end decides
  (lines) => {
    const end = lines.findLastIndex((l) => /^\s+\d+ failed$/.test(l));
    const name = end >= 0 && PLAYWRIGHT_TEST.exec(lines[end + 1] || '')?.[3];
    const at = name ? lines.findIndex((l) => /^\s+\d+\) /.test(l) && PLAYWRIGHT_TEST.exec(l)?.[3] === name) : -1;
    if (at < 0) return null;
    const test = PLAYWRIGHT_TEST.exec(lines[at]);
    return { name, at, file: test[1], line: Number(test[2]) };
  },
  // Jest. A file that could not be loaded is for the rules
  (lines) => {
    if (!lines.some((l) => /^Tests:\s.*\b\d+ failed/.test(l)) || lines.some((l) => /Test suite failed to run/.test(l))) return null;
    const at = lines.findIndex((l) => /^\s+● (?!Console$)/.test(l));
    const file = lines.slice(0, Math.max(0, at)).reverse().map((l) => /^\s*FAIL\s+(\S+\.\w+)/.exec(l)?.[1]).find(Boolean);
    return at < 0 ? null : { name: lines[at].replace(/^\s+● /, ''), at, file };
  },
  // Mocha and Cypress
  (lines) => {
    const end = lines.findIndex((l) => /^\s+\d+ failing$/.test(l));
    const at = end < 0 ? -1 : lines.findIndex((l, i) => i > end && /^\s+1\) /.test(l));
    const last = at < 0 ? -1 : lines.findIndex((l, i) => i >= at && /:$/.test(l));
    if (last < 0 || last > at + 10) return null;
    return { name: lines.slice(at, last + 1).map((l) => l.trim()).join(' › ').replace(/^1\) |:$/g, ''), at: last };
  },
  // node --test
  (lines) => {
    const end = lines.findIndex((l) => /^✖ failing tests:$/.test(l));
    const at = end < 0 ? -1 : lines.findIndex((l, i) => i > end && /^✖ /.test(l));
    return at < 0 ? null : { name: lines[at].replace(/^✖ | \([\d.]+ms\)$/g, ''), at };
  },
  // node --test and others that write TAP
  (lines) => {
    if (!lines.some((l) => /^TAP version/.test(l))) return null;
    const at = lines.findIndex((l) => /^\s*not ok \d+ - /.test(l));
    return at < 0 ? null : { name: lines[at].replace(/^\s*not ok \d+ - /, ''), at };
  },
];

/** Code under test prints errors on purpose, so what the runner reports comes before anything else in the log. */
function readTestReport(lines) {
  for (const read of REPORTS) {
    const test = read(lines);
    // A file as the name: it could not even be loaded, and the rules know why
    if (!test || /^\S+\.[cm]?[jt]sx?$/.test(test.name)) continue;

    const after = lines.slice(test.at + 1, test.at + 45);
    const next = after.findIndex((l) => /^\s+● |^\s+\d+\) |^✖ |^\s*not ok \d/.test(l));
    const report = next < 0 ? after : after.slice(0, next);
    const why = (report.map((l) => /^\s*error: '(.+)'$/.exec(l)?.[1]).find(Boolean) || report.find((l) => /\w/.test(l) && !/^\s*---$/.test(l)) || '')
      .trim()
      .replace(/^\w*Error(?: \[\w+\])?: /, '')
      .replace(/^thrown: "/, '')
      .replace(/ \/\/ .*$|[.:]$/, '');
    const [expected, received] = ['Expected', 'Received'].map((word) => report.map((l) => new RegExp(`^\\s+${word}(?: \\w+)?:\\s+(.+)$`).exec(l)?.[1]).find(Boolean));
    const place = findPlace(report, 0);
    // Jest may name it from its own folder, and in the heading from the root
    if (test.file?.endsWith(`/${place.file}`)) place.file = test.file;
    const deep = report.findIndex((l) => place.line && l.includes(`:${place.line}`));
    return {
      kind: 'test-failed',
      title: `The test "${test.name}" fails${why ? `: ${why}` : ''}${expected && received ? ` (expected ${expected}, received ${received})` : ''}.`.slice(0, 300),
      fix: TEST_FIX,
      ...(place.file || test.file ? { file: tidyPath(place.file ?? test.file) } : {}),
      ...(place.line || test.line ? { line: place.line ?? test.line } : {}),
      errorLine: lines[test.at].trim(),
      excerpt: [lines[test.at], ...report.slice(0, Math.min(30, Math.max(CONTEXT.after, deep + 1)))],
    };
  }
  return null;
}

const tidyPath = (file) => file?.replace(/^file:\/\//, '').replace(/\\/g, '/').replace(/^\.\//, '').trim();

/**
 * The log without times, colours, and what GitHub's machine writes about itself before and after the user's commands.
 * @param {string[]|string} log
 * @returns {string[]}
 */
function tidy(log) {
  const lines = (Array.isArray(log) ? log : String(log ?? '').split('\n')).slice(-MAX_LINES).map(clean);
  const cleanup = lines.lastIndexOf('Post job cleanup.');
  return (cleanup > 0 ? lines.slice(0, cleanup) : lines).filter((l) => !RUNNER.test(l));
}

/**
 * @param {string[]|string} log
 * @returns {Diagnosis|null} null when the log says nothing that looks like an error
 */
function diagnose(log) {
  const lines = tidy(log);

  const report = readTestReport(lines);
  if (report) return report;

  // The same for Vitest, and for Jest when a file could not be loaded
  const tested = lines.some((l) => /^\s*(?:Tests?|Test Suites|Test Files):?\s.*\b\d+ failed/.test(l));
  const suite = tested ? lines.findIndex((l) => /Test suite failed to run|Failed Suites/.test(l)) : -1;
  const rules = tested && suite < 0 ? RULES.filter((rule) => rule.tests) : RULES;

  for (const rule of rules) {
    for (let at = Math.max(0, suite); at < lines.length; at++) {
      if (/\bwarn(?:ing)?\b/i.test(lines[at]) && !/error/i.test(lines[at])) continue;
      const match = rule.test.exec(lines[at]);
      const found = match && rule.read(match, lines, at);
      if (!found) continue;

      const { note, ...diagnosis } = found;
      const place = diagnosis.line || diagnosis.file === 'package.json' || diagnosis.file === 'requirements.txt' ? {} : findPlace(lines, at);
      const file = tidyPath(diagnosis.file ?? place.file);
      // A line number belongs to its own file only
      const line = diagnosis.line ?? (!diagnosis.file || tidyPath(place.file)?.endsWith(file.split('/').pop()) ? place.line : undefined);
      return {
        ...diagnosis,
        title: diagnosis.title.slice(0, 300),
        fix: note ? `${diagnosis.fix} ${note}` : diagnosis.fix,
        ...(file ? { file } : {}),
        ...(line ? { line } : {}),
        errorLine: lines[at].trim(),
        excerpt: lines.slice(Math.max(0, at - CONTEXT.before), at + CONTEXT.after + 1),
      };
    }
  }
  return null;
}

module.exports = { diagnose, tidy };
