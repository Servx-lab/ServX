// Installs the programs that database backups need. Render's servers lack the MySQL and MongoDB ones, and their
// pg_dump may be older than the databases of the users, which it then refuses.
// Runs after `bun install` on Render only. A failure never stops the deploy: the page then says what is missing.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const POSTGRES = 'https://apt-archive.postgresql.org/pub/repos/apt/pool/main/p';

/** Built for Debian 12, which Render's servers run. Each checksum is the publisher's. */
const TOOLS = [
  {
    url: `${POSTGRES}/postgresql-18/libpq5_18.7-1.pgdg12+2_amd64.deb`,
    sha256: '1da70ff2dbebd26da6b6a225f65b0d2a9a959dd6cfa7b0119af763c5e8b3a9e0',
    files: { 'usr/lib/x86_64-linux-gnu': 'lib' },
  },
  {
    url: `${POSTGRES}/postgresql-18/postgresql-client-18_18.7-1.pgdg12+5_amd64.deb`,
    sha256: '196d499b4e965fe379bf7a51c7515c39e3553e839258b335d0ee6859e90742bb',
    files: { 'usr/lib/postgresql/18/bin/pg_dump': 'bin/pg_dump', 'usr/lib/postgresql/18/bin/pg_restore': 'bin/pg_restore' },
  },
  {
    url: 'https://repo.mysql.com/apt/debian/pool/mysql-8.4-lts/m/mysql-community/mysql-community-client-core_8.4.13.1-1debian12_amd64.deb',
    sha256: 'ab8fac7ca189182e6079a929e00c7ead57dc01b2513be05bdfbcb1f734d24495',
    files: { 'usr/bin/mysqldump': 'bin/mysqldump' },
  },
  {
    url: 'https://fastdl.mongodb.org/tools/db/mongodb-database-tools-debian12-x86_64-100.20.1.tgz',
    sha256: '8f25dcd1d769560fae1b5e724dc0c5eba54f2410dd293a9bab62be055507e521',
    files: { 'mongodb-database-tools-debian12-x86_64-100.20.1/bin/mongodump': 'bin/mongodump' },
  },
];

async function install({ url, sha256, files }, target) {
  const dir = mkdtempSync(path.join(tmpdir(), 'backup-tools-'));
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(120_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = Buffer.from(await res.arrayBuffer());
    if (createHash('sha256').update(data).digest('hex') !== sha256) throw new Error('the checksum does not match');

    const archive = path.join(dir, 'archive');
    const content = path.join(dir, 'content');
    writeFileSync(archive, data);
    mkdirSync(content);
    if (url.endsWith('.deb')) execFileSync('dpkg-deb', ['-x', archive, content]);
    else execFileSync('tar', ['-xzf', archive, '-C', content, ...Object.keys(files)]);
    for (const [from, to] of Object.entries(files)) {
      cpSync(path.join(content, from), path.join(target, to), { recursive: true, verbatimSymlinks: true });
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (process.env.RENDER) {
  const target = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../.tools');
  rmSync(target, { recursive: true, force: true });
  mkdirSync(path.join(target, 'bin'), { recursive: true });

  const results = await Promise.allSettled(TOOLS.map((tool) => install(tool, target)));
  results.forEach(({ reason }, i) => reason && console.warn(`[backup-tools] ${path.basename(TOOLS[i].url)}: ${reason.message}`));

  for (const name of ['pg_dump', 'pg_restore', 'mysqldump', 'mongodump']) {
    const file = path.join(target, 'bin', name);
    try {
      if (!existsSync(file)) throw new Error('not installed');
      const env = { ...process.env, LD_LIBRARY_PATH: path.join(target, 'lib') };
      console.log(`[backup-tools] ${execFileSync(file, ['--version'], { env }).toString().split('\n')[0]}`);
    } catch (err) {
      // One that does not start would hide the server's own
      rmSync(file, { force: true });
      console.warn(`[backup-tools] ${name}: ${err.message}`);
    }
  }
}
