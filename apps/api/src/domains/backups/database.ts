import { MongoDbAdapter } from '../databases/adapters/mongodb.adapter';
import { MySqlAdapter } from '../databases/adapters/mysql.adapter';
import { PostgresAdapter } from '../databases/adapters/postgres.adapter';
import { sqlEngine } from '../databases/adapters/shared';
import { keyOf, type Counted, type Counts } from './counts';

/** Looks at the database from the moment of the dump on. */
export interface Witness {
  /** For pg_dump: it then shows the very same moment. */
  snapshot?: string;
  /** Call it when the dump is finished. */
  count: () => Promise<Counted>;
  close: () => void;
}

const HOURS = 3 * 60 * 60_000;
const quote = (name: string) => `"${name.replace(/"/g, '""')}"`;
const quoteMySql = (name: string) => `\`${name.replace(/`/g, '``')}\``;

async function watchPostgres(config: Record<string, unknown>): Promise<Witness> {
  const { client } = await new PostgresAdapter(config).connect();
  const close = () => void client.end().catch(() => undefined);
  const query = async (text: string) => (await client.query({ text, query_timeout: HOURS } as any)).rows as any[];
  const begin = async () => {
    await query('BEGIN ISOLATION LEVEL REPEATABLE READ, READ ONLY');
    await query("SELECT set_config(name, '0', true) FROM pg_settings WHERE name IN ('statement_timeout', 'idle_in_transaction_session_timeout', 'transaction_timeout')");
  };
  try {
    await begin();
    // Some copies of a database cannot hand out their view
    const snapshot: string | undefined = await query('SELECT pg_export_snapshot() AS id').then(
      ([row]) => row.id,
      async () => {
        await query('ROLLBACK');
        await begin();
        return undefined;
      }
    );
    // The tables pg_dump writes rows for: not those of extensions, and not the parents of partitions, which hold none
    const list = await query(`
      SELECT n.nspname AS schema, c.relname AS name FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE c.relkind = 'r' AND c.relpersistence <> 't' AND n.nspname <> 'information_schema' AND n.nspname !~ '^pg_'
        AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.deptype = 'e' AND (
          (d.classid = 'pg_class'::regclass AND d.objid = c.oid) OR (d.classid = 'pg_namespace'::regclass AND d.objid = n.oid)))
      ORDER BY 1, 2`);
    const counting = (async () => {
      const tables: Counts = new Map();
      for (const { schema, name } of list) {
        const [{ n }] = await query(`SELECT count(*) AS n FROM ONLY ${quote(schema)}.${quote(name)}`);
        tables.set(keyOf(schema, name), Number(n));
      }
      return { exact: snapshot !== undefined, tables };
    })();
    counting.catch(() => undefined);
    return { snapshot, close, count: () => counting };
  } catch (err) {
    close();
    throw err;
  }
}

async function watchMySql(config: Record<string, unknown>): Promise<Witness> {
  const { conn } = await new MySqlAdapter(config).connect();
  const close = () => conn.destroy();
  const query = async (sql: string) => (await conn.query(sql))[0] as any[];
  try {
    // Each of the two servers knows only its own setting
    await query('SET SESSION max_execution_time = 0').catch(() => query('SET SESSION max_statement_time = 0')).catch(() => undefined);
    await query('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY');
    const list = await query(`
      SELECT table_schema AS \`schema\`, table_name AS name FROM information_schema.tables
      WHERE table_type = 'BASE TABLE' AND table_schema = COALESCE(DATABASE(), table_schema)
        AND table_schema NOT IN ('information_schema', 'performance_schema', 'mysql', 'sys')
      ORDER BY 1, 2`);
    const counting = (async () => {
      const tables: Counts = new Map();
      for (const { schema, name } of list) {
        const [{ n }] = await query(`SELECT COUNT(*) AS n FROM ${quoteMySql(schema)}.${quoteMySql(name)}`);
        tables.set(keyOf(schema, name), Number(n));
      }
      return { exact: false, tables };
    })();
    counting.catch(() => undefined);
    return { close, count: () => counting };
  } catch (err) {
    close();
    throw err;
  }
}

/** The database a MongoDB address names. mongodump writes all of them when it names none. */
const databaseIn = (uri: unknown): string | null => decodeURIComponent(/^mongodb(?:\+srv)?:\/\/[^/]+\/([^?]+)/i.exec(String(uri).trim())?.[1] ?? '') || null;

const countMongo = (config: Record<string, unknown>): Promise<Counts> =>
  new MongoDbAdapter(config).withClient(async (client) => {
    const named = databaseIn(config.connectionUri);
    const names = named
      ? [named]
      : (await client.db('admin').admin().listDatabases({ nameOnly: true })).databases.map((d) => d.name).filter((name) => !['admin', 'config', 'local'].includes(name));
    const tables: Counts = new Map();
    for (const name of names) {
      // Views hold nothing, and collections of measurements are stored in another form than they show
      const list = await client.db(name).listCollections({ type: 'collection' }, { nameOnly: true }).toArray();
      for (const { name: collection } of list) {
        if (!collection.startsWith('system.')) tables.set(keyOf(name, collection), await client.db(name).collection(collection).estimatedDocumentCount());
      }
    }
    return tables;
  });

async function watchMongo(config: Record<string, unknown>): Promise<Witness> {
  // It keeps these numbers itself, so asking twice costs nothing
  const tables = await countMongo(config);
  return { close: () => undefined, count: async () => ({ exact: false, tables, after: await countMongo(config) }) };
}

/** Opens its own connection to the database, before the dump starts. */
export function watchDatabase(provider: string, config: Record<string, unknown>): Promise<Witness> {
  if (provider === 'MongoDB') return watchMongo(config);
  return sqlEngine(provider, config) === 'mysql' ? watchMySql(config) : watchPostgres(config);
}
