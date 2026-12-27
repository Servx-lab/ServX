# Whose data is whose

Every user has one id: `auth.users.id` in Supabase, a UUID that never changes and is never used twice. Everything ServX stores carries it. The API reads it from the checked session, never from the request.

## The rule

1. The browser never reads a table. Only the API does, and `anon` and `authenticated` have no rights on any table, also not on tables made later.
2. The API answers with rows of the signed-in user. A row of someone else is "not found": the answer does not tell that it exists.
3. The only exception is what a team owner shares on the Administration page. It ends when either of the two leaves the team.

## Supabase

| Table | Tied to the user by | When the account is deleted |
|---|---|---|
| `user_profiles`, `github_vault` | the user id is the primary key | deleted |
| `db_vault`, `hosting_vault`, `project_groups`, `monitored_assets` | `user_id`, required, foreign key | deleted |
| `alert_channels`, `alert_messages` | `user_id`, required, foreign key | deleted |
| `monitors`, `monitor_hours`, `monitor_events` | `user_id`, required, foreign key | deleted |
| `package_watches`, `package_findings` | `user_id`, required, foreign key | deleted |
| `backup_stores`, `backup_plans`, `backup_runs` | `user_id`, required, foreign key. The files are in the user's own storage and stay there | deleted |
| `exposure_assets`, `exposure_findings` | `user_id`, required, foreign key; the same domain can be listed by two users without them meeting | deleted |
| `servx_repositories`, `user_devices` | `user_uuid`, required, foreign key | deleted |
| `team_access_control` | `owner_id` and `user_id`, both required foreign keys | deleted with either of them |
| `incidents` | `user_id`, foreign key. Required for a failed deployment. Empty only for errors of the ServX server itself, which no page shows | deleted |
| `error_cache`, `runbooks` | nobody's: explanations of ServX's own errors | kept |

## MongoDB

| Collection | Tied to the user by |
|---|---|
| `userconnections` (Gmail) | `ownerUid` |
| `attackpathsjobs` | `requestedBy`, checked before every read, stream and cancel |
| `accesscontrols` | `ownerId` and `userId` |
| `users` (GitHub App key), `admins` | `id` |

MongoDB has no foreign keys to Supabase, so these stay when an account is deleted in Supabase by hand. ServX has no "delete my account" yet; it has to clear both.

## Memory

| Where | Key |
|---|---|
| Redis and the server's own memory: GitHub, hosting | contains the user id |
| Live streams (audit log, incidents, devices, feed) | an event goes to the user id it belongs to |
| Backups that wait for their download | 256-bit random key, one per user, 15 minutes |
| What the browser stores (`servx_cached_data`) | holds the user id; ignored and deleted for anyone else |
| What the open page holds | thrown away when the user changes, also when that happens in another tab |

Shared by everyone on purpose: the DEFCON level and the circuit breakers, which only a team owner can change, and the public address that tells an app whether its maintenance switch is on.

## Adding something new

- A new table gets `user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE`, and row-level security.
- Every read, change and delete has `.eq('user_id', req.user.id)`, also when the row's own id is known.
- A cache key contains the user id. A stream compares the user id, not the email address.
- In the browser, a request that carries data of one user is sent with that user's session (`accessToken`).
