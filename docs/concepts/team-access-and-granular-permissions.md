# Concept: Team Access & Granular Permissions

This document outlines the administration and authorization model utilized by `/admin` routes and the internal API access control logic.

## Supabase Identity & MongoDB Roles

### `Admin` (`models/Admin.js`)

Maintains one document per dashboard **team member**, determining their global workspace role:

- `uid` — Supabase Auth UID  
- `email` — Registered email address
- `role` — Determines privilege (`owner` | `editor` | `viewer`)  
- `addedAt` — Timestamp

Inviting a new member creates a row after verifying the email exists within **Supabase Auth** (`inviteUserAsAdmin` in the admin service).

### `AccessControl` (`models/AccessControl.js`)

Maintains strict, per-user permission boundaries based on the `ownerUid` and `userUid`, storing granular `permissions`:

- Global/Legacy flags (repos, dbs, `global` flags).
- **`granularAllow`** — An explicitly defined allowlist limiting visibility:
  - `repoKeys` — GitHub `full_name` strings.
  - `serverIds` — Hosting `UserConnection` IDs.
  - `databaseIds` — Database connection IDs.

When `granularAllow` is **null**, the UI correctly defaults to treating access as **full/unrestricted** for available resources.
Each list works the same way on its own: a missing list means no limit, an empty list means nothing of that kind. `maintenancePins` is the exception: a missing list means none.

> **Not enforced for most resources yet.** Every user sees only their own connections and repositories, so these settings currently affect one route: repository vulnerabilities (`requireRepoEditorOrAdmin`). The connection, repository and scan routes call `getEffectivePermissions(uid, uid)`, which always returns full control over the caller's own resources.

## User Search (`GET /api/users/search`)

Resolves **Supabase `user_profiles`** documents by email, username, or name for the team invite autocomplete widget. Only a team **owner** can use it.
