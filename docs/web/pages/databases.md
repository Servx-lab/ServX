# Database Explorer

**Route:** `/databases`  
**Feature:** `apps/web/src/features/databases/`

Provides a powerful, unified explorer for all connected tenant databases. Features include connection management, the **DataGrid** layout and the **QuickViewDrawer**.

## API Surface (Standard Explorer)

- `GET/POST /api/db/*` — Explores database connections, tables, and rows, and validates connection strings. See [api/domain-databases.md](../../api/domain-databases.md).

## Core Architecture Files

- `index.tsx` — The primary feature shell and route entry point.
- `api.ts`, `hooks.ts`, `types.ts` — The data fetching and type definition layers.
