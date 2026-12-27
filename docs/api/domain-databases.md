# API domain: Databases (`/api/db`)

**Router:** `apps/api/src/domains/databases/router.ts`  
**Controller / service:** `domains/databases/`

Exploration and adapter abstraction for multiple DB backends (MongoDB, Postgres, Supabase, etc.).

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/api/db/explore/databases` | requireAuth | List databases |
| GET | `/api/db/explore/collections` | requireAuth | List collections / schemas |
| POST | `/api/db/explore/documents` | requireAuth | Read documents / rows |
| GET | `/api/db/explore/tables` | requireAuth | Alias of collections |
| POST | `/api/db/explore/rows` | requireAuth | Alias of documents |
| POST | `/api/db/test-connection` | requireAuth | Validate credentials |
| GET | `/api/db/stats` | requireAuth | Aggregate stats |
| GET | `/api/db/checkup?connectionId&dbName` | requireAuth | What makes one database slow, large or unsafe |

### Check-up

Only reads, stores nothing. See [features/database-checkup.md](../features/database-checkup.md).

```json
{
  "findings": [{
    "id": "foreign-key-index", "area": "speed", "level": "warning",
    "title": "Foreign keys without an index", "why": "When a row is deleted…",
    "items": [{
      "target": "orders", "level": "warning",
      "detail": "customer_id points to customers. The table has 300,000 rows.",
      "fix": "CREATE INDEX CONCURRENTLY ON public.orders (customer_id);",
      "caution": "Run it alone…"
    }],
    "more": 0
  }],
  "fine": ["Every index is complete"],
  "notChecked": [{ "title": "Slow queries", "reason": "…", "fix": "CREATE EXTENSION …;" }]
}
```

`area` is `access`, `speed`, `space` or `safety`; `level` is `serious`, `warning` or `tip`, and a finding has that of its weightiest item. At most 50 items each, `more` counts the rest. `fix` and `caution` can be missing.

| Status | When |
|---|---|
| 404 | the connection is not the user's |
| 422 | a kind of database the check-up does not know, a missing `dbName`, or the database cannot be reached: `message` says why |

**Adapters:** `domains/databases/adapters/*.adapter.ts`
