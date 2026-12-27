# Database Explorer

**Route:** `/databases`  
**Feature:** `apps/web/src/features/databases/`

Provides a powerful, unified explorer for all connected tenant databases. Features include connection management, the **DataGrid** layout and the **QuickViewDrawer**.

## Check-up

The button at the end of the bar with the databases, for PostgreSQL, MySQL, MariaDB, AWS RDS, MongoDB and Supabase. The result takes the place of the tables: serious findings are open, the rest is closed, each with a command to copy. It is asked again only by "Check again". See [features/database-checkup.md](../../features/database-checkup.md).

## API Surface (Standard Explorer)

- `GET/POST /api/db/*` — Explores database connections, tables, and rows, and validates connection strings. See [api/domain-databases.md](../../api/domain-databases.md).

## Core Architecture Files

- `index.tsx` — The primary feature shell and route entry point.
- `Checkup.tsx`, `checkupWords.ts` — The check-up of one database, and its result in one sentence.
- `api.ts`, `hooks.ts`, `types.ts` — The data fetching and type definition layers.
