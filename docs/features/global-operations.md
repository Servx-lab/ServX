# Global Operations

Two things: a maintenance switch per repository, and tasks (back up a database, clear Redis, sync GitHub).

## Maintenance switch

The app asks `GET /api/repositories/sdk/:pin/status` every 15 seconds and shows a maintenance screen while the answer is on. **It hides the app from people. It does not protect a server or an API**, and someone who changes the page in their own browser can get past it.

1. The owner creates a switch for a GitHub repository. ServX makes a PIN (`svx_` and 24 characters). The PIN is public: it can only read the switch.
2. `servx init --key=PIN`, run in the app's folder, checks the PIN, that the app uses React, and that the status address answers. Then the switch unlocks. A set-up that is not finished after 7 days is removed.
3. The app wraps its content in `<ServXProvider projectKey={PIN}>` from `@servx/react`.
4. **The PIN must also be set at the host** (Vercel, Netlify, Render …) before a deploy. `.env` stays on the developer's computer.
5. The page lists the sites that asked in "Sites that listen" (`seen_origins`, ten at most). While only a local copy or nothing asks, it warns that the switch does nothing yet.

### When something is down

The rule is: nobody's state changes because of an outage.

| What is away | What visitors see |
|---|---|
| Database of ServX | The last answer the server has. Without one it answers 5xx, never "off". |
| ServX itself | The last state the browser knows (`localStorage`). A first-time visitor sees the app. |
| GitHub | Nothing changes. The switches do not need GitHub. |

One server reads a PIN from the database at most every 5 seconds, however many visitors ask (`status.ts`). With several servers, a flip reaches the others within those 5 seconds.

### Teams

The owner picks which switches a teammate may flip (Administration, `granularAllow.maintenancePins`), or gives full control. Teammates flip; only the owner sets up and removes. `maintenance_changed_by` keeps who flipped last. "Access Preview" shows the owner what a teammate can flip.

### SDK files

`packages/cli` and `packages/react` are served as `/sdk/servx-*.tgz`. After a change: raise the version in both `package.json` files, in `sdk.ts` and in the README, then run `npm run pack:sdk`. Keep the older files: installed apps and lock files point at them.

## Tasks

Each task first says what it will do. Only the owner of a connection can run one.

### Backups

One copy at once, to download. On a schedule, into the user's own storage and tested: [Backups](./backups.md).

`pg_dump`, `mysqldump` or `mongodump` writes a temporary file on the server.

- **Without S3 settings** the file is offered as a download with a random key, for 15 minutes, up to 1 GB. The newest replaces the one before.
- **With `BACKUP_S3_*`** it is uploaded there instead, up to 5 GB.
- One backup at a time per user, 30 minutes at most.
- PostgreSQL, MySQL, MariaDB and MongoDB. Supabase, Firebase and DynamoDB connections use an API key, which cannot export a whole database: add the database again with its connection address.

`apps/api/scripts/install-backup-tools.mjs` installs the programs, and `pg_restore` for the tests, while Render builds (pinned versions, checked by checksum). The build log shows them as `[backup-tools]`. If one cannot be installed the server still starts, and the task says so before it runs. `pg_dump` refuses a server newer than itself, so raise its version when a new PostgreSQL comes out.

### Restoring

Restore into an **empty** database first and look at it.

```bash
pg_restore --no-owner --no-acl -d "postgresql://USER:PASSWORD@HOST/EMPTY_DB" backup.dump
gunzip -c backup.sql.gz | mysql -h HOST -u USER -p EMPTY_DB
mongorestore --uri "mongodb://HOST" --gzip --archive=backup.archive.gz
```

`mongorestore` puts the data back under its old database name. To choose another: `--nsFrom 'old.*' --nsTo 'new.*'`.
