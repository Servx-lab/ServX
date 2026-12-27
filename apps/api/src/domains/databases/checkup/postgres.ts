import { ValidationError } from '@servx/errors';

import type { PostgresAdapter } from '../adapters/postgres.adapter';
import { ConnectionLost, runChecks, type CheckUp } from './check';
import { ACCESS_CHECKS } from './postgresAccess';
import { openContext } from './postgresContext';
import { SAFETY_CHECKS, TABLE_CHECKS } from './postgresHealth';
import { QUERY_CHECKS } from './postgresQueries';

const BUDGET_MS = 24_000;
const QUESTION_MS = 8_000;

/** Everything runs in one read-only transaction, so not even a mistake in here could change data. */
export async function checkPostgres(adapter: PostgresAdapter, dbName: string): Promise<CheckUp> {
  const { client } = await adapter.connect(dbName);
  try {
    // Only the server's own functions are found, whatever the database defines under the same name
    await client.query(`BEGIN READ ONLY; SET LOCAL statement_timeout = ${QUESTION_MS}; SET LOCAL lock_timeout = 2000; SET LOCAL search_path = pg_catalog`);
    const context = await openContext(client);
    if (context.version < 110_000) throw new ValidationError('The check-up needs PostgreSQL 11 or newer. This version has not received security fixes since 2022.');
    return await runChecks([...ACCESS_CHECKS, ...SAFETY_CHECKS, ...QUERY_CHECKS, ...TABLE_CHECKS], context, BUDGET_MS, async (work) => {
      await client.query('SAVEPOINT question');
      try {
        const answer = await work();
        await client.query('RELEASE SAVEPOINT question');
        return answer;
      } catch (err) {
        await client.query('ROLLBACK TO SAVEPOINT question').catch(() => { throw new ConnectionLost(err); });
        throw err;
      }
    });
  } finally {
    client.end().catch(() => undefined);
  }
}
