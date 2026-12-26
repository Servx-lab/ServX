# API Domain: Users (`/api/users`)

**Router:** `apps/api/src/domains/users/router.ts`  
**Controller:** `domains/users/controller.ts` (executes `ILIKE` queries against the **Supabase `user_profiles`** table).

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/api/users/search?q=` | `requireAuth` + `requireRole('owner')` | Returns `{ users: SafeUserSearchHit[] }` whose name or email contains the text. |

> [!IMPORTANT]
> **Only for team owners.** The search covers every account, and only an owner can invite someone. An empty team is no exception: the first owner comes from `ADMIN_EMAIL`.
