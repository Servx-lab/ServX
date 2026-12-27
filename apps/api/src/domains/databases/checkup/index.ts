import { ValidationError } from '@servx/errors';

import type { IDbAdapter } from '../adapters/base.adapter';
import { MongoDbAdapter } from '../adapters/mongodb.adapter';
import { MySqlAdapter } from '../adapters/mysql.adapter';
import { PostgresAdapter } from '../adapters/postgres.adapter';
import { SupabaseAdapter } from '../adapters/supabase.adapter';
import type { CheckUp } from './check';
import { checkMongo } from './mongodb';
import { checkMySql } from './mysql';
import { checkPostgres } from './postgres';

/** Looks at one database for what makes it slow, large or unsafe. Changes nothing. */
export async function checkDatabase(adapter: IDbAdapter, dbName: string): Promise<CheckUp> {
  if (adapter instanceof PostgresAdapter) return checkPostgres(adapter, dbName);
  if (adapter instanceof MySqlAdapter) return checkMySql(adapter, dbName);
  if (adapter instanceof MongoDbAdapter) return checkMongo(adapter, dbName);
  if (adapter instanceof SupabaseAdapter) {
    throw new ValidationError('With its API key ServX only sees the tables, not how they are built. Connect this project as "PostgreSQL" with the address from Supabase under Connect, Session pooler.');
  }
  throw new ValidationError('The check-up works with PostgreSQL, MySQL, MariaDB and MongoDB.');
}
