# Databases

Connect a database, look at its tables and read its rows. ServX never changes the data.

What makes a database slow, large or unsafe is on its own page: [check-up](./database-checkup.md).

## What it does

| Database | Tables | Sort and filter | Notes |
| --- | --- | --- | --- |
| PostgreSQL, also on AWS RDS and Aurora | tables, views, partitions, foreign tables | yes, "contains" | |
| MySQL, MariaDB, also on AWS RDS and Aurora | tables, views | yes, "contains" | |
| MongoDB | collections, views | yes, "contains" | |
| Oracle, also on AWS RDS | tables, views | yes, "contains", not for LONG, RAW and BLOB columns | thin mode, no SSL yet |
| Supabase | everything the REST API exposes | yes; "contains" for text, exact for other types | needs the secret (service_role) key |
| Firebase | top-level Firestore collections | yes, exact values | |
| Redis | keys, with a search over all of them | no | strings, hashes, lists, sets, sorted sets, streams |

Rows come in pages of 50, ordered by the primary key so that no row repeats or goes missing, up to row 10,000. Row counts are the
estimates the database keeps itself. Long texts, files and binary data are shortened.

## Rules the code keeps

- **Read only.** SQL databases are read inside one read-only transaction, so a function behind a view cannot write either. A user
  with read-only rights is still the best choice.
- **Limits.** 8 seconds to connect, 15 seconds per query, 30 seconds in all. Large values are cut by the database, not by the API server.
- **Public addresses only, in production.** The check happens when the socket connects (`utils/publicNetwork.ts`), so a name that points
  at a private address is refused as well. MongoDB cluster members are checked too. For a self-hosted ServX next to its databases, set
  `ALLOW_PRIVATE_DATABASES=true`.
- **SSL.** PostgreSQL and MySQL use SSL when the server offers it. `sslmode=require` insists on it, `sslmode=verify-full` also checks the
  certificate, `sslmode=disable` turns it off. Redis uses SSL with `rediss://` and checks the certificate, unless the address says
  `sslmode=require`. The form warns when a connection is not encrypted.
- **Errors are answers.** Whatever a driver throws becomes a sentence for the user with status 422 (`errors.ts`) and is not an incident.

## Code

- API: `apps/api/src/domains/databases` (`controller` → `service` → `adapters/*`). A new database is one more adapter for `IDbAdapter`.
- Page: `apps/web/src/features/databases`.
- Tests: `apps/api/__tests__/databases.test.ts`, `apps/web/src/features/databases/format.test.ts`.
