# Database check-up

Looks at one database for what makes it slow, large or unsafe. For each finding it says why it matters and shows the command that changes it. **ServX never runs that command.**

Page: **Databases** → choose a connection and a database → **Check-up**. It starts when the user presses the button, takes a second or two, and nothing about it is stored.

## What it looks for

| Area | PostgreSQL | MySQL, MariaDB | MongoDB |
|---|---|---|---|
| **Access** (Supabase only) | tables without row level security that a browser can reach; views that go around it; policies that let everyone write; policies that trust `user_metadata`; `SECURITY DEFINER` functions anyone can call | | |
| **Speed** | slow queries, with an index where one would help; foreign keys without an index; large tables read from start to end; policies that ask `auth.uid()` for every row; old statistics | slow queries; large tables read from start to end | slow queries; large collections read from start to end; very many indexes |
| **Space** | indexes nobody uses; indexes another one makes needless; tables full of deleted rows; automatic cleaning switched off | indexes nobody uses; needless ones; empty space | the same |
| **Safety** | counters near their last number; old transaction numbers; transactions left open; forgotten replication slots; few connections left; unfinished indexes; no primary key | counters near their last number; few connections left; MyISAM and Aria tables; no primary key | few connections left |

It works with PostgreSQL 11 or newer (also Supabase, Neon, Render), MySQL 8, MariaDB, both also on AWS RDS, and MongoDB. A Supabase project that is connected with its API key only shows its tables, not how they are built: the page says how to connect it with its address.

## How to read the result

| Tag | Means |
|---|---|
| **Serious** | data is open to others, or the database will stop |
| **Look at it** | costs noticeably, or will |
| **Tip** | small, or only a matter of tidiness |

Below the findings are two closed lists. **Not checked** says what could not be answered, why, and how to change that. **In order** says what was looked at and is fine. A question without an answer is never shown as fine.

## Rules the code keeps

- **It only reads.** PostgreSQL and MySQL are asked inside one read-only transaction. A slow query is *planned* (`EXPLAIN`), never run.
- **No data on the page.** Slow queries are shown as the server keeps them, with `$1` or `?` in place of values. For MongoDB, ServX replaces the values itself.
- **It does not get in the way.** 8 seconds for one question (5 for MongoDB), about 25 for all, 2 seconds at most waiting for a lock. What does not fit is listed under "Not checked".
- **One question that fails does not stop the rest.** A lost connection does.
- **A connection of the user only**, or one that a team owner shared. Any other id is answered with 404.

## When it stays silent on purpose

- **Unused indexes** are judged after 7 days of counting, from 1 MB (MySQL: 10,000 rows). Unique indexes and those that carry a foreign key are left out: the first are a rule, and without the second, the next check-up would ask for it again.
- **Needless indexes** have to match in everything: order, sorting rules, conditions, stored columns.
- **An index for a slow query** is only suggested where the condition compares a column with one value, the table has 10,000 rows or more, and less than a tenth of them is left. Planning a query without its values needs PostgreSQL 16; before that, the page shows how to look at it by hand.
- **Objects of the server, of extensions and of Supabase itself** are not listed: the user cannot change them.

## Limits

- A table that is only *loosely packed* (bloat) is not estimated: the known formulas are often far off. Deleted rows that wait for cleaning are counted.
- On a cluster, each server counts its own queries. An index that only a reading copy uses looks unused on the main server. The page says so.
- MySQL and MariaDB need `performance_schema` for slow queries and unused indexes. MariaDB has it off by default.
- MongoDB only notes slow queries when its profiler is on. The free and shared tiers of Atlas do not allow that.
- The rules for access are those of Supabase. Other databases are not open to a browser.

## Checked against

| Against | Result |
|---|---|
| [Splinter](https://github.com/supabase/splinter), the open rules behind Supabase's advisors, on databases with deliberate faults | what Splinter reported of the kinds above, ServX found too. On purpose it leaves out small unused indexes, and those that carry a foreign key |
| `sys.schema_redundant_indexes` and `sys.schema_unused_indexes` of MySQL 8 | the same, less indexes in another order, foreign keys and tables under 10,000 rows |
| The suggested commands, run on copies of three PostgreSQL databases | all 52 ran; the next check-up no longer listed what they changed |
| A user with few rights, a locked table, a connection that is cut, 3,000 tables with 6,000 indexes | each answered with a sentence; under one second for the large one |

## Code

- API: `apps/api/src/domains/databases/checkup`. `check.ts` runs the questions, `indexes.ts` compares indexes for all three kinds, `postgres*.ts`, `mysql.ts` and `mongodb.ts` hold the questions. A new one is one more `Check` in a list.
- Page: `Checkup.tsx` and `checkupWords.ts` in `apps/web/src/features/databases`.
- Tests: `apps/api/__tests__/checkup*.test.ts`, `apps/web/src/features/databases/checkupWords.test.ts`.

Several questions follow [Splinter](https://github.com/supabase/splinter) (PostgreSQL License, Copyright (c) 2024, Supabase) and [PgHero](https://github.com/ankane/pghero) (MIT License).
