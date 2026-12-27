import { BSON } from 'mongodb';

/** How many rows each table has. The key is made by `keyOf`. */
export type Counts = Map<string, number>;

export const keyOf = (schema: string, table: string): string => `${schema}\0${table}`;

/** As it is written on the page: "shop.orders", and without the schema everyone has. */
export const nameOf = (key: string): string => key.replace(/^public\0/, '').replace('\0', '.');

/** The file itself is wrong. The text is for the user. */
export class BrokenFile extends Error {}

/** Counts what is in a dump while it is read once from the beginning to the end. */
export interface Reader {
  push(chunk: Buffer): void;
  /** Throws when the dump ends too early. */
  end(): Counts;
}

const NEWLINE = 10;
const unquote = (name: string) => (name.startsWith('"') ? name.slice(1, -1).replace(/""/g, '"') : name);

/** What `pg_restore --data-only` writes: for each table a COPY line, one line for each row, and a line with "\." */
export class PostgresReader implements Reader {
  private readonly tables: Counts = new Map();
  private table: string | null = null;
  private rows = 0;
  /** The beginning of a line that goes on in the next chunk. */
  private rest: Buffer = Buffer.alloc(0);

  push(chunk: Buffer): void {
    let from = 0;
    for (let to = chunk.indexOf(NEWLINE); to >= 0; from = to + 1, to = chunk.indexOf(NEWLINE, from)) {
      if (this.rest.length) {
        this.line(Buffer.concat([this.rest, chunk.subarray(from, to)]));
        this.rest = Buffer.alloc(0);
      } else if (this.table !== null && !(to - from === 2 && chunk[from] === 92 && chunk[from + 1] === 46)) {
        this.rows++;
      } else {
        this.line(chunk.subarray(from, to));
      }
    }
    // Of a row only its first characters matter; of anything else the names in a COPY line
    if (from < chunk.length && this.rest.length < 65_536) {
      const more = chunk.subarray(from);
      this.rest = Buffer.concat([this.rest, this.table !== null ? more.subarray(0, 3) : more.subarray(0, 65_536)]);
    }
  }

  private line(line: Buffer): void {
    if (this.table !== null) {
      if (line.length === 2 && line[0] === 92 && line[1] === 46) {
        this.tables.set(this.table, (this.tables.get(this.table) ?? 0) + this.rows);
        this.table = null;
      } else {
        this.rows++;
      }
      return;
    }
    if (line[0] !== 67) return;
    const names = /^COPY ("(?:[^"]|"")+"|[^\s".(]+)\.("(?:[^"]|"")+"|[^\s".(]+)(?: \(.*\))? {1,2}FROM stdin;$/.exec(line.toString('utf8'));
    if (!names) return;
    this.table = keyOf(unquote(names[1]), unquote(names[2]));
    this.rows = 0;
  }

  end(): Counts {
    if (this.table !== null) throw new BrokenFile('The file ends in the middle of a table.');
    return this.tables;
  }
}

const INSERT = 'INSERT INTO `';
const INTO = /^INSERT INTO `((?:[^`]|``)+)` (?:\((?:`(?:[^`]|``)+`(?:, ?)?)*\) )?VALUES\s*/;
const HEAD = 512 * 1024;

/** What `mysqldump` writes: statements, each on a line of its own, with many rows in one INSERT. */
export class MySqlReader implements Reader {
  private readonly tables: Counts = new Map();
  private schema: string;
  private state: 'start' | 'rows' | 'skip' = 'start';
  /** The beginning of a line that goes on in the next chunk. */
  private rest: Buffer = Buffer.alloc(0);
  private table = '';
  private depth = 0;
  private inText = false;
  private escaped = false;
  /** Between two DELIMITER lines are the bodies of triggers and routines. */
  private inBody = false;
  private complete = false;

  /** `database`: the one the dump is about, as its lines do not name it. */
  constructor(database: string) {
    this.schema = database;
  }

  push(input: Buffer): void {
    const chunk = this.rest.length ? Buffer.concat([this.rest, input]) : input;
    this.rest = Buffer.alloc(0);
    let at = 0;
    while (at < chunk.length) {
      if (this.state === 'rows') {
        at = this.readRows(chunk, at);
        continue;
      }
      const end = chunk.indexOf(NEWLINE, at);
      if (this.state === 'skip') {
        if (end < 0) return;
        this.state = 'start';
        at = end + 1;
        continue;
      }
      const isInsert = !this.inBody && chunk.toString('latin1', at, at + INSERT.length) === INSERT;
      if (isInsert) {
        const into = INTO.exec(chunk.toString('utf8', at, at + 1024)) ?? INTO.exec(chunk.toString('utf8', at, at + HEAD));
        // Blanks and rows can still follow in the next chunk
        if (into && at + Buffer.byteLength(into[0]) < chunk.length) {
          this.table = keyOf(this.schema, into[1].replace(/``/g, '`'));
          this.state = 'rows';
          this.depth = 0;
          at += Buffer.byteLength(into[0]);
          continue;
        }
        if (chunk.length - at < HEAD) {
          this.rest = Buffer.from(chunk.subarray(at));
          return;
        }
      }
      if (end < 0) {
        if (chunk.length - at > HEAD) this.state = 'skip';
        else this.rest = Buffer.from(chunk.subarray(at));
        return;
      }
      if (!isInsert) this.line(chunk.toString('utf8', at, Math.min(end, at + 1024)));
      at = end + 1;
    }
  }

  private line(line: string): void {
    if (line.startsWith('DELIMITER ')) this.inBody = line.trim() !== 'DELIMITER ;';
    if (this.inBody) return;
    const [, statement, name] = /^(CREATE TABLE|USE) `((?:[^`]|``)+)`/.exec(line) ?? [];
    const plain = name?.replace(/``/g, '`');
    if (statement === 'USE') this.schema = plain;
    if (statement === 'CREATE TABLE' && !this.tables.has(keyOf(this.schema, plain))) this.tables.set(keyOf(this.schema, plain), 0);
    this.complete = line.startsWith('-- Dump completed');
  }

  /** Counts the brackets that are not inside a text. Returns where the statement ends. */
  private readRows(chunk: Buffer, from: number): number {
    let { depth, inText, escaped } = this;
    let rows = 0;
    let at = from;
    for (; at < chunk.length; at++) {
      const c = chunk[at];
      if (inText) {
        if (escaped) escaped = false;
        else if (c === 92) escaped = true;
        else if (c === 39) inText = false;
      } else if (c === 39) inText = true;
      else if (c === 40) {
        if (depth++ === 0) rows++;
      } else if (c === 41) depth--;
      else if (c === 59 && depth === 0) {
        this.state = 'skip';
        break;
      }
    }
    Object.assign(this, { depth, inText, escaped });
    this.tables.set(this.table, (this.tables.get(this.table) ?? 0) + rows);
    return at;
  }

  end(): Counts {
    if (this.rest.length) this.line(this.rest.toString('utf8', 0, 1024));
    if (!this.complete) throw new BrokenFile('The file ends too early.');
    return this.tables;
  }
}

const MAGIC = 0x8199e26d;
const END = 0xffffffff;

/**
 * What `mongodump --archive` writes: a magic number, a header and what is known of each collection; then blocks,
 * each with a header that names a collection, documents, and an end mark. A last empty block says that a collection is whole.
 */
export class MongoReader implements Reader {
  private readonly tables: Counts = new Map();
  private readonly open = new Set<string>();
  private state: 'magic' | 'about' | 'header' | 'documents' = 'magic';
  /** A number or a header that goes on in the next chunk. */
  private rest: Buffer = Buffer.alloc(0);
  /** Bytes of a document that only have to be passed. */
  private skip = 0;
  private collection = '';

  push(input: Buffer): void {
    let at = Math.min(this.skip, input.length);
    this.skip -= at;
    if (at === input.length) return;
    const chunk = this.rest.length ? Buffer.concat([this.rest, input]) : input;
    this.rest = Buffer.alloc(0);

    while (at < chunk.length) {
      if (chunk.length - at < 4) break;
      const length = chunk.readUInt32LE(at);
      if (this.state === 'magic') {
        if (length !== MAGIC) throw new BrokenFile('This is not a MongoDB backup.');
        this.state = 'about';
        at += 4;
        continue;
      }
      if (length === END) {
        this.state = 'header';
        at += 4;
        continue;
      }
      if (length < 5 || length > 64 * 1024 ** 2) throw new BrokenFile('The file is damaged.');
      if (this.state === 'documents') {
        this.tables.set(this.collection, (this.tables.get(this.collection) ?? 0) + 1);
        const here = Math.min(length, chunk.length - at);
        this.skip = length - here;
        at += here;
        continue;
      }
      if (chunk.length - at < length) break;
      const about = BSON.deserialize(chunk.subarray(at, at + length));
      at += length;
      if (typeof about.collection !== 'string') continue;
      this.collection = keyOf(String(about.db), about.collection);
      if (!this.tables.has(this.collection)) this.tables.set(this.collection, 0);
      if (this.state === 'about') continue;
      if (about.EOF) this.open.delete(this.collection);
      else this.open.add(this.collection);
      this.state = 'documents';
    }
    if (at < chunk.length) this.rest = Buffer.from(chunk.subarray(at));
  }

  end(): Counts {
    if (this.state !== 'header' || this.rest.length || this.skip || this.open.size) throw new BrokenFile('The file ends too early.');
    return this.tables;
  }
}

/** What the database itself said while the dump was made. */
export interface Counted {
  /** Counted in the very moment the dump shows, so every row must be there. */
  exact: boolean;
  tables: Counts;
  /** Counted again afterwards, where the dump does not show one moment. */
  after?: Counts;
}

const LISTED = 3;
const rowsText = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'row' : 'rows'}`;

/** What is missing or too much in the file. Empty when it holds what the database had. */
export function differences(file: Counts, { exact, tables, after }: Counted): string[] {
  const found: string[] = [];
  for (const [key, before] of tables) {
    const later = after ? after.get(key) : before;
    // Dropped while the dump was made
    if (later === undefined) continue;
    const inFile = file.get(key);
    const name = nameOf(key);
    if (inFile === undefined) {
      found.push(`${name} is missing.`);
      continue;
    }
    // Rows can come and go between the count and the dump
    const slack = exact ? 0 : 10 + Math.ceil(Math.max(before, later) / 100);
    if (inFile < Math.min(before, later) - slack || inFile > Math.max(before, later) + slack) {
      found.push(`${name} has ${rowsText(inFile)} in the file and ${later.toLocaleString('en-US')} in the database.`);
    }
  }
  return found.length > LISTED ? [...found.slice(0, LISTED), `And ${found.length - LISTED} more tables differ.`] : found;
}
