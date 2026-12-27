/** The questions for MongoDB. They only read statistics; no document is looked at. */

import { MongoNetworkError, MongoServerSelectionError, type Db, type Document } from 'mongodb';

import type { MongoDbAdapter } from '../adapters/mongodb.adapter';
import { mapWithConcurrency } from '../../exposure/discovery';
import { ConnectionLost, count, duration, NotChecked, percent, runChecks, size, type Check, type CheckUp, type Item } from './check';
import { needless, type Index } from './indexes';

const BUDGET_MS = 24_000;
const QUESTION_MS = 5_000;
const DAY = 86_400;
const MB = 1024 ** 2;
const LARGE = 10_000;
/** Each collection is asked by itself. */
const MAX_COLLECTIONS = 300;

export interface MongoIndex extends Index {
  fields: string[];
  bytes: number;
  special: boolean;
}

export interface Collection {
  name: string;
  documents: number;
  /** Whole reads since `uptime`, null when the server does not say. */
  scans: number | null;
  /** Bytes in the file that hold nothing. */
  free: number;
  used: number;
  sizes: Record<string, number>;
}

export interface MongoContext {
  db: Db;
  /** Seconds since the server started, null when this user may not ask. */
  uptime: number | null;
  /** Names of the collections, without views, system and time series ones. */
  names: string[];
  collections(): Promise<Collection[]>;
  indexes(): Promise<MongoIndex[]>;
}

export type MongoCheck = Check<MongoContext>;

const text = (value: unknown) => JSON.stringify(value);
const place = (name: string) => `db.getCollection(${text(name)})`;
const MAY_NOT = 'This database user may not see it. It needs the role "clusterMonitor".';
const denied = (err: any) => err?.code === 13 || err?.code === 8000 || err?.codeName === 'Unauthorized';

const wholeReads: MongoCheck = {
  id: 'whole-table-reads',
  area: 'speed',
  title: 'Large collections that are read from start to end',
  fine: 'No large collection is read from start to end again and again',
  why: 'A query that finds no fitting index reads every document. That gets slower with every document that is added. Backups read whole collections too and count here.',
  async run({ collections, uptime }) {
    const all = await collections();
    if (all.length && all.every((c) => c.scans === null)) throw new NotChecked('The server does not count this, or this user may not see it. MongoDB 4.4 or newer does.');
    return all
      .filter((c) => c.documents >= LARGE && (c.scans ?? 0) >= 100)
      .sort((a, b) => b.scans! * b.documents - a.scans! * a.documents)
      .map((c): Item => ({
        target: c.name,
        detail: `Read whole ${count(c.scans!, 'time')}${uptime ? ` in ${duration(uptime)}` : ''}. It holds ${count(c.documents, 'document')}.`,
        level: c.scans! >= 1000 ? 'warning' : 'tip',
      }));
  },
};

const slowQueries: MongoCheck = {
  id: 'slow-queries',
  area: 'speed',
  title: 'Slow queries',
  fine: 'No query that runs often is slow',
  why: 'These took the most time of all the profiler wrote down. Values are left out: only the names of the fields are shown.',
  async run({ db, names }) {
    const enable = 'db.setProfilingLevel(1, { slowms: 100 })';
    const status = await db.command({ profile: -1, maxTimeMS: QUESTION_MS }).catch((err) => {
      if (denied(err) || err.codeName === 'CommandNotFound' || err.codeName === 'CommandNotSupported') return null;
      throw err;
    });
    if (!status) throw new NotChecked('This database does not let ServX see its profiler. At MongoDB Atlas, look at "Query Insights" instead.');
    const written = await db.collection('system.profile').find({}, { sort: { $natural: -1 }, limit: 5000, maxTimeMS: QUESTION_MS, projection: { op: 1, ns: 1, millis: 1, planSummary: 1, docsExamined: 1, keysExamined: 1, nreturned: 1, command: 1 } }).toArray();
    if (!written.length) {
      if (status.was) return [];
      throw new NotChecked('The database does not write down slow queries. With this command it notes those over 100 ms, in a small space that never grows.', enable);
    }
    const groups = new Map<string, { shape: string; name: string; plan: string; times: number; millis: number; keys: number; looked: number; found: number }>();
    for (const entry of written) {
      const name = String(entry.ns ?? '').slice(db.databaseName.length + 1);
      if (!names.includes(name)) continue;
      const shape = shapeOf(name, entry);
      if (!shape) continue;
      const group = groups.get(shape) ?? { shape, name, plan: '', times: 0, millis: 0, keys: 0, looked: 0, found: 0 };
      group.times++;
      group.millis += Number(entry.millis ?? 0);
      group.keys += Number(entry.keysExamined ?? 0);
      group.looked += Number(entry.docsExamined ?? 0);
      group.found += Number(entry.nreturned ?? 0);
      group.plan = String(entry.planSummary ?? group.plan);
      groups.set(shape, group);
    }
    return [...groups.values()]
      .filter((g) => g.millis / g.times >= 20)
      .sort((a, b) => b.millis - a.millis)
      .slice(0, 10)
      .map((g): Item => ({
        target: g.shape,
        detail: `${duration(g.millis / g.times / 1000)} on average, noted ${count(g.times, 'time')}. It looks at ${g.keys ? `${count(g.keys / g.times, 'index entry', 'index entries')} and ` : ''}${count(g.looked / g.times, 'document')} for ${count(g.found / g.times, 'result')}.${g.plan.startsWith('COLLSCAN') ? ' No index is used.' : ''}`,
        level: g.millis / g.times >= 1000 || g.plan.startsWith('COLLSCAN') ? 'warning' : 'tip',
      }));
  },
};

/** The query with a "?" in place of every value, so that nothing of the data shows. */
export function shapeOf(name: string, entry: Document): string | null {
  const command = entry.command ?? {};
  const hide = (value: any, depth = 0): any => {
    if (depth > 8) return '?';
    if (Array.isArray(value)) return value.length && value.every((v) => v && Object.getPrototypeOf(v) === Object.prototype) ? value.slice(0, 10).map((v) => hide(v, depth + 1)) : '?';
    if (!value || Object.getPrototypeOf(value) !== Object.prototype) return '?';
    return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, hide(inner, depth + 1)]));
  };
  const words = (value: unknown) => text(hide(value ?? {})).replace(/"\?"/g, '?');
  if (command.find) return `${name}.find(${words(command.filter)})${command.sort ? `.sort(${text(command.sort)})` : ''}`;
  if (command.aggregate) return `${name}.aggregate(${words(command.pipeline)})`;
  if (command.count) return `${name}.count(${words(command.query)})`;
  if (command.distinct) return `${name}.distinct(${text(command.key)}, ${words(command.query)})`;
  if (entry.op === 'update' || entry.op === 'remove') return `${name}.${entry.op}(${words(command.q)})`;
  return null;
}

const drop = (index: MongoIndex) => `${place(index.table)}.dropIndex(${text(index.name)})`;

const doubled: MongoCheck = {
  id: 'needless-index',
  area: 'space',
  title: 'Indexes that another one makes needless',
  fine: 'No index is there twice',
  why: 'Every index takes space and memory and is written to with every change. One whose fields are the first fields of another index brings nothing.',
  async run({ indexes }) {
    return needless((await indexes()).filter((i) => !i.special)).map(({ index, keep }): Item => ({
      target: index.name,
      detail: `On ${index.table} (${index.fields.join(', ')}), ${size(index.bytes)}. ${keep.name} (${keep.fields.join(', ')}) does the same.`,
      level: index.bytes >= 100 * MB ? 'warning' : 'tip',
      fix: drop(index),
      caution: 'A query that names this index with hint() fails afterwards.',
    }));
  },
};

const unused: MongoCheck = {
  id: 'unused-index',
  area: 'space',
  title: 'Indexes nobody uses',
  fine: 'Every larger index is used',
  why: 'They take space and memory and slow down every change. Each server of a cluster counts only its own queries: if your app reads from secondary servers, look there as well.',
  async run({ db, names, indexes }) {
    const all = (await indexes()).filter((i) => !i.special && !i.unique && !i.bound && i.bytes >= MB);
    const twice = new Set(needless(await indexes()).map(({ index }) => index));
    const items: Item[] = [];
    let young = Infinity;
    await mapWithConcurrency([...new Set(all.map((i) => i.table))].filter((name) => names.includes(name)), 4, async (name) => {
      const counted = await db.collection(name).aggregate([{ $indexStats: {} }], { maxTimeMS: QUESTION_MS }).toArray().catch((err) => {
        if (denied(err)) throw new NotChecked(MAY_NOT);
        throw err;
      });
      for (const index of all.filter((i) => i.table === name)) {
        // A sharded cluster answers once per shard
        const answers = counted.filter((c) => c.name === index.name);
        if (!answers.length || answers.some((c) => Number(c.accesses.ops) > 0) || twice.has(index)) continue;
        const seconds = (Date.now() - Math.max(...answers.map((c) => +c.accesses.since))) / 1000;
        if (seconds < 7 * DAY) {
          young = Math.min(young, seconds);
          continue;
        }
        items.push({
          target: index.name,
          detail: `On ${name} (${index.fields.join(', ')}), ${size(index.bytes)}. Not used in ${duration(seconds)}.`,
          level: index.bytes >= 100 * MB ? 'warning' : 'tip',
          fix: `${place(name)}.hideIndex(${text(index.name)})\n// Nothing got slower after some days? Then:\n${drop(index)}`,
          caution: 'Something that runs once a month or year may still need it. A hidden index can be shown again at once with unhideIndex().',
        });
      }
    });
    if (!items.length && young < Infinity) {
      throw new NotChecked(`The server has only been counting for ${duration(young)}. After 7 days the answer can be trusted.`);
    }
    return items;
  },
};

const wasted: MongoCheck = {
  id: 'wasted-space',
  area: 'space',
  title: 'Collections with much empty space',
  fine: 'No collection holds much empty space',
  why: 'Deleted documents leave gaps that only this collection can fill again. After a large clean-up they stay on the disk.',
  async run({ collections }) {
    return (await collections())
      .filter((c) => c.free >= 100 * MB && c.free > c.used * 0.5)
      .sort((a, b) => b.free - a.free)
      .map((c): Item => ({
        target: c.name,
        detail: `${size(c.free)} empty beside ${size(c.used)} in use.`,
        level: 'tip',
        fix: `db.runCommand({ compact: ${text(c.name)} })`,
        caution: 'Run it on one server of the cluster at a time, at a quiet hour. Only worth it if the space is not filled again soon.',
      }));
  },
};

const manyIndexes: MongoCheck = {
  id: 'many-indexes',
  area: 'speed',
  title: 'Collections with very many indexes',
  fine: 'No collection has too many indexes',
  why: 'Every new document has to be written into each of them. MongoDB allows 64, but far fewer already make writing slow.',
  async run({ indexes }) {
    const byName = new Map<string, number>();
    for (const index of await indexes()) byName.set(index.table, (byName.get(index.table) ?? 0) + 1);
    return [...byName].filter(([, n]) => n > 20).map(([name, n]): Item => ({ target: name, detail: `${n} indexes.`, level: n > 50 ? 'warning' : 'tip' }));
  },
};

const connections: MongoCheck = {
  id: 'connections',
  area: 'safety',
  title: 'Few connections are left',
  fine: 'Enough connections are free',
  why: 'When all are taken, every new visitor gets an error.',
  async run({ db }) {
    const status = await db.command({ serverStatus: 1, maxTimeMS: QUESTION_MS }).catch((err) => {
      if (denied(err)) throw new NotChecked(MAY_NOT);
      throw err;
    });
    const used = Number(status.connections.current);
    const max = used + Number(status.connections.available);
    if (used / max < 0.8) return [];
    return [{ target: 'The whole server', detail: `${used} of ${max} are taken (${percent(used / max)}). Create one MongoClient in your app and use it everywhere.`, level: used / max >= 0.95 ? 'serious' : 'warning' }];
  },
};

export function toIndex(table: string, spec: Document, bytes: number): MongoIndex {
  const { v: _v, ns: _ns, name, key, unique, background: _background, hidden: _hidden, ...rest } = spec;
  const fields = Object.keys(key);
  const kinds = Object.values(key);
  return {
    table, name, bytes, fields,
    keys: fields.map((field, i) => `${field} ${kinds[i]}`),
    unique: !!unique,
    bound: name === '_id_',
    // Part of the documents, another language, an end date: only an index with the same rules replaces it
    scope: text(Object.entries(rest).sort(([a], [b]) => a.localeCompare(b))),
    sorted: kinds.every((kind) => kind === 1 || kind === -1),
    // It deletes documents by itself, so nobody has to ask it
    special: 'expireAfterSeconds' in spec || spec.hidden === true,
  };
}

export const MONGO_CHECKS: MongoCheck[] = [connections, slowQueries, wholeReads, manyIndexes, doubled, unused, wasted];

export async function checkMongo(adapter: MongoDbAdapter, dbName: string): Promise<CheckUp> {
  return adapter.withClient(async (client) => {
    const db = client.db(dbName);
    const found = await db.listCollections({}, { nameOnly: true, authorizedCollections: true }).toArray();
    const names = found.filter((c) => c.type === 'collection' && !c.name.startsWith('system.')).map((c) => c.name).sort();
    const uptime = await db.command({ serverStatus: 1, maxTimeMS: QUESTION_MS }).then((s) => Number(s.uptime), () => null);
    const asked = names.slice(0, MAX_COLLECTIONS);

    let collections: Promise<Collection[]> | undefined;
    const getCollections = () => (collections ??= mapWithConcurrency(asked, 5, async (name) => {
      const stats = (stage: Document) => db.collection(name).aggregate([{ $collStats: stage }], { maxTimeMS: QUESTION_MS }).toArray();
      const parts = await stats({ storageStats: {} });
      const scans = await stats({ queryExecStats: {} }).catch(() => null);
      const sum = (pick: (part: Document) => unknown) => parts.reduce((total, part) => total + Number(pick(part.storageStats) ?? 0), 0);
      const sizes: Record<string, number> = {};
      for (const part of parts) for (const [index, bytes] of Object.entries(part.storageStats.indexSizes ?? {})) sizes[index] = (sizes[index] ?? 0) + Number(bytes);
      const free = sum((s) => s.wiredTiger?.['block-manager']?.['file bytes available for reuse'] ?? s.freeStorageSize);
      return {
        name, sizes, free, documents: sum((s) => s.count), used: Math.max(0, sum((s) => s.storageSize) - free),
        scans: scans && scans.reduce((total, part) => total + Number(part.queryExecStats?.collectionScans?.total ?? 0), 0),
      };
    }));
    let indexes: Promise<MongoIndex[]> | undefined;
    const getIndexes = () => (indexes ??= getCollections().then((all) =>
      mapWithConcurrency(all, 5, async (c) => (await db.collection(c.name).indexes()).map((spec) => toIndex(c.name, spec, c.sizes[spec.name!] ?? 0)))
    ).then((lists) => lists.flat()));

    const context: MongoContext = { db, uptime, names, collections: getCollections, indexes: getIndexes };
    const result = await runChecks(MONGO_CHECKS, context, BUDGET_MS, async (work) => {
      try {
        return await work();
      } catch (err) {
        if (err instanceof MongoNetworkError || err instanceof MongoServerSelectionError) throw new ConnectionLost(err);
        throw err;
      }
    });
    if (names.length > MAX_COLLECTIONS) {
      result.notChecked.push({ title: `${count(names.length - MAX_COLLECTIONS, 'more collection')}`, reason: `ServX looks at the first ${MAX_COLLECTIONS} by name.` });
    }
    return result;
  });
}
