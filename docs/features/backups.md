# Backups

Copies databases every day or every week into the user's own storage, reads each file back, and compares it with the database. A backup that failed or is not right goes to the channels under Settings → Alerts.

Page: **Backups** in the menu, under Infrastructure. For one copy to download at once there is also the task on [Global Operations](./global-operations.md#backups).

## What the user sets up

1. **A storage**: Amazon S3, Cloudflare R2, Backblaze B2 or another one that speaks the S3 protocol, with an access key.
2. **A plan**: which database, every day or on one day of the week, the hour in the user's own time zone, how many to keep.

Databases: PostgreSQL, MySQL, MariaDB and MongoDB that are connected with their address. A connection with an API key (Supabase, Firebase, DynamoDB) cannot export a whole database; the page says how to add it with its address.

### The key

Give it one bucket and nothing else. ServX tries it before it is stored, and shows what it may not do.

| The key may | Then |
|---|---|
| write | backups are made, shown as **not tested** |
| write and read | each backup is **tested**, and can be downloaded from the page |
| write, read and delete | old backups make room for new ones |

For Amazon S3, with the name of the bucket in both places:

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Action": ["s3:PutObject", "s3:AbortMultipartUpload", "s3:GetObject", "s3:DeleteObject", "s3:DeleteObjectVersion"],
    "Resource": "arn:aws:s3:::BUCKET/servx-backups/*"
  }]
}
```

| Storage | Where the key is made |
|---|---|
| Cloudflare R2 | R2 → Manage API tokens → "Object Read & Write", for one bucket |
| Backblaze B2 | Application Keys → Add, for one bucket. The endpoint is shown with the bucket |
| Supabase Storage | choose "Another S3 storage"; the endpoint, region and keys are in the settings of Storage |

## What "tested" means

| Shown | Meaning |
|---|---|
| **Tested** | The whole file was read back from the storage. It has the same check number as what was sent, the program of the database can read it to its end, and every table in it has as many rows as the database |
| **Not tested** | The file is there, but could not be compared: the key may not read, the storage did not answer, or the server stopped before the test |
| **Not right** | The file cannot be read, or a table is missing or has another number of rows. Told as an alert. It does not count as one of those to keep |
| **Failed** | No file was made. Told as an alert, with the reason |

**How exact is the comparison?**

- **PostgreSQL**: to the row. ServX counts in the same snapshot that `pg_dump` copies, so rows written meanwhile change neither.
- **MySQL, MariaDB, MongoDB**: they have no snapshot two programs can share. ServX counts after the copy and allows for 10 rows plus 1 % per table.

It does not put the file into a second database: ServX has none. Putting one back now and then is still the best test.

## When something goes wrong

| | |
|---|---|
| A planned backup fails | tried again after 10 and 20 minutes. Only the third time counts as failed and is told |
| One made by hand fails | shown at once, not tried again |
| The next one works again | told, if the failure was told |
| The ServX server restarts meanwhile | noticed within 3 minutes. An unfinished upload is removed and the backup starts afresh. A file that was complete stays, as "not tested" |
| The storage says "slow down" or loses the connection | the part is sent again, up to three times |
| Paused or removed while it runs | stops within 20 seconds, nothing is left in the storage |

## Which files are kept

- Name: `servx-backups/<database>-<plan>/<database>-<date and time, UTC>.dump` (PostgreSQL), `.sql.gz` (MySQL, MariaDB) or `.archive.gz` (MongoDB).
- The newest N that can be put back stay. Older ones are deleted only after a new one worked.
- The last one that was tested always stays, even if that is one more than N.
- ServX deletes only files it wrote itself, by their exact name. In a bucket with versions it deletes the version too, if the key may.
- Removing a plan or a storage deletes no file.

## Putting one back

Download it from the page and restore into an **empty** database first. The page shows the command for each database; all three are in [Global Operations](./global-operations.md#restoring).

## Limits

| | |
|---|---|
| Largest file | 2 GB, packed. That is about 7 GB of an ordinary PostgreSQL database |
| Longest time | 3 hours |
| At once | one per server, the others wait |
| Plans | 20 per user |

**Measured** with the whole API held to what the free server has, a tenth of a processor and 512 MB of memory:

| Database | File | Copy and test | Most memory | ServX answered meanwhile |
|---|---|---|---|---|
| PostgreSQL, 347 MB, 1.5 million rows | 90 MB | 82 s | 49 MB more | half within 83 ms, at most 0.4 s |
| MariaDB, 1.3 million rows | 64 MB | 130 s | 48 MB more | half within 2 ms, at most 0.3 s |
| MongoDB, 175 MB, 600,000 documents | 14 MB | 36 s | 151 MB more | half within 2 ms, at most 0.2 s |

A file of 2 GB takes about half an hour there for PostgreSQL and a little over an hour for MySQL. The memory does not grow with the file: nothing is kept, 8 MB at a time go from the database to the storage.

## How it works

`apps/api/src/domains/backups`

| File | Does |
|---|---|
| `schedule.ts` | the next time, by the clock of the user; summer time included |
| `watch.ts` | the round every 30 seconds: takes what is due, one at a time |
| `run.ts` | one backup from the start to the message: copy, test, tidy up |
| `dump.ts` | starts `pg_dump`, `mysqldump` or `mongodump` and hands on what it writes. Global Operations uses it too |
| `database.ts` | counts the rows of the database, for PostgreSQL in the snapshot of the copy |
| `counts.ts` | counts tables and rows in the file while it passes by, and compares |
| `storage.ts` | talks to the storage: signature, upload in parts, reading, deleting |
| `events.ts` | gives a backup the form alerts know |
| `service.ts`, `router.ts` | the [API](../api/domain-backups.md) for the page |

**Two servers** never make the same backup: `claim_backup_plan` hands a due plan to one of them for 3 minutes, and that one renews it every 20 seconds. A server that lost its claim changes nothing any more.

**Parts of the same size.** Cloudflare R2 requires it, so a file goes up in parts of 8 MB. The size need not be known before.

**The last piece is sent only when the program ended well.** A dump that broke off never becomes a file in the storage.

## Safety

- Every storage, plan and backup belongs to one user id and goes with the account. The tables are closed to the browser.
- The keys are stored encrypted and never sent back; the page gets the last four characters of the access key.
- A storage must be `https` and on the public internet, checked when the connection is made.
- The file does not pass through ServX when the user downloads it: the page gets an address at the storage that works for 5 minutes.
- **The files are not encrypted by ServX.** Whoever can read the bucket can read the data. Keep the bucket private.
- ServX never writes into the user's database.

## Learned from

| Tool | The same | Different |
|---|---|---|
| [Coolify](https://coolify.io/docs/databases/backups) | the database's own program, any S3 storage, how many to keep, a message when one fails | ServX tests every file |
| [Dokploy](https://www.mintlify.com/Dokploy/dokploy/databases/backups) | old ones go only after a new one worked | testing a restore is handwork there |

## Tested

| Test | Result |
|---|---|
| PostgreSQL, MariaDB (one and all databases) and MongoDB (one and all) with odd names, empty tables, tables without columns, partitions, binary data, views and time series; into MinIO and Versity Gateway | all passed, each table and row counted |
| The files put back with `pg_restore`, `mysql` and `mongorestore` into empty databases | the same as the original |
| 1.1 GB PostgreSQL, 5 million rows | 314 MB in parts; the download has the same check number |
| Thousands of rows written during the copy | PostgreSQL exact, MariaDB within the slack |
| A byte changed in the storage | "not right", told once with the reason |
| The connection breaks while reading back | "not tested" |
| The storage goes away in the middle; says "slow down" for every third part | failed with the reason and nothing left; passed |
| ServX killed during the copy, and during the test | made again, unfinished upload gone, nobody told; file kept as "not tested" |
| Three failures in a row, then one that works | one alert after the third, one that it works again |
| Two servers, six backups due at once | each made once |
| "Back up now" pressed three times at once, paused, changed and removed while it runs | made once; stopped with nothing left; the new schedule counts |
| A key that may only write, or not delete; a bucket with versions; one that locks its files | works, and the page says what is not possible |
| Wrong key, bucket, address; an address inside a private network | refused with the reason |
| Another user reads, changes, runs, removes or downloads | 404 |
| Page: connect, plan, back up, download, pause, change, remove, link from an alert | works; dark, light and phone |
| Readers, signature, schedule, parts, messages | `apps/api/__tests__/backups.test.ts`, `apps/web/src/features/backups/words.test.ts` |

**Not tested yet:** the real services of Amazon, Cloudflare and Backblaze, as that needs an account of the owner. The two storages above speak the same protocol, and the signature gives the result Amazon publishes as its example.
