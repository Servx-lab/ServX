# Implementation

What was wrong in each feature, what was changed, where the code is, and how it works now.

## Contents

1. [Exposure Analysis](#1-exposure-analysis)
2. [Databases](#2-databases)
3. [Hosting & Servers](#3-hosting--servers)
4. [GitHub](#4-github)
5. [A server that stays awake](#5-a-server-that-stays-awake)
6. [Global Operations](#6-global-operations)
7. [Auto-Medic](#7-auto-medic)
8. [Automedic-Pipeline, the separate service](#8-automedic-pipeline-the-separate-service)
9. [Exposure-Analysis, the separate service](#9-exposure-analysis-the-separate-service)
10. [Checks on every pull request](#10-checks-on-every-pull-request)

---

## 1. Exposure Analysis

[#86](https://github.com/Servx-lab/ServX/pull/86) · server `apps/api/src/domains/exposure` · page `apps/web/src/pages/ExposureAnalysis.tsx` · [how it works](../features/exposure-analysis.md)

| Before | Now |
|---|---|
| Tried 15 fixed names. On a domain that answers for every name, all of them looked real | Reads the public certificate logs, and drops guesses on such domains |
| Asked whether 5 headers exist | Judges whether they protect, and checks HTTPS, the certificate, redirects, cookies and CORS |
| "DNS" was shown as checked, but never was | SPF, DMARC, DNSSEC, CAA, and names a stranger could take over |
| "Cloud storage" was shown as checked, but never was | Tests whether storage used by the pages lists its files |
| Open ports only with a paid key | Also tries sensitive ports on servers in the user's own DigitalOcean account |
| A domain pointing to a private address made the server scan its own network | Private addresses are refused at the moment of connecting, also after a redirect |
| The score added up all hosts, so large companies always ended near 0 | Half the average, half the weakest host |
| Database errors were swallowed, and the scan reported success | The scan fails and says so |
| No limits | One scan at a time, 20 an hour per user |

## 2. Databases

[#87](https://github.com/Servx-lab/ServX/pull/87), [#88](https://github.com/Servx-lab/ServX/pull/88) · server `apps/api/src/domains/databases` · page `apps/web/src/features/databases` · [how it works](../features/databases.md)

| Before | Now |
|---|---|
| Firebase could not connect at all | Works |
| Only the first 50 rows and 200 Redis keys, in no fixed order | Pages, sorting, filtering, search, row counts, column types |
| A slow view hung for its full run time. A view that calls a writing function changed the user's data | One read-only transaction, 15 seconds per query |
| One table without access rights made the whole connection fail | That table says so, the others open |
| A wrong password was reported as an incident of the ServX server | A clear sentence for the user |
| A saved address could point into ServX's own network | Public addresses only, checked when the connection is made |
| AWS RDS opened PostgreSQL only | Also MySQL, MariaDB and Aurora |
| Oracle was never tried on a real server | Tried, and dates, long texts and searches corrected |

Works with PostgreSQL, MySQL, MariaDB, MongoDB, Redis, Oracle, Supabase, Firebase, and with AWS RDS and Aurora for the first three SQL databases and Oracle. Any number of connections side by side.

## 3. Hosting & Servers

[#89](https://github.com/Servx-lab/ServX/pull/89) · server `apps/api/src/domains/hosting` · [how it works](../features/hosting.md)

| Before | Now |
|---|---|
| Only the first page of every list: 20 of 25 services, 3 of 133 projects | All pages, all teams, all accounts |
| A service was "active" although its deployment had failed | One set of states for all five providers |
| Vercel variables were shown encrypted, links were broken | Readable, and correct |
| A second account of the same provider could not be saved | Any number, each with a name |
| Every check reported the same failure again | One incident and one message per failure |
| AWS and Coolify were offered but always refused | Removed |

Providers: Render, Vercel, Railway, DigitalOcean, Fly.io. Each is one file behind the same interface.

## 4. GitHub

[#90](https://github.com/Servx-lab/ServX/pull/90) · server `apps/api/src/domains/github` · [how it works](../features/github.md)

| Before | Now |
|---|---|
| The connection died 8 hours after sign-in | Renewed before it ends, in one place (`token.ts`), once for all parallel requests |
| An old key kept in the browser could replace the current one | GitHub is asked whose key it is before it is stored |
| `POST /api/github/link` accepted any installation number and overwrote the real key | Removed |
| First 100 repositories, latest 30 commits | All repositories, all commits of 16 weeks |
| Pull requests were counted as issues | Counted apart |
| Teammates never saw shared repositories | They do, read-only |

**Confirmed on the live server on 25 December:** the connection was renewed by the server without anyone signing in.

## 5. A server that stays awake

[#91](https://github.com/Servx-lab/ServX/pull/91) · `supabase/migration-supabase-keep-api-awake.sql`

Render's free plan stops the API after 15 minutes without a visit. A job in the Supabase database requests it every 5 minutes. Auto-Medic depends on this: a server that sleeps watches nothing.

One service awake all month uses up to 744 of the 750 free hours. A second free service on the same account would stop both.

## 6. Global Operations

[#92](https://github.com/Servx-lab/ServX/pull/92) · server `apps/api/src/domains/operations`, `apps/api/src/domains/repositories` · [how it works](../features/global-operations.md)

| Before | Now |
|---|---|
| A database error answered every app with "maintenance off" | The last known answer, or an error. Never "off" by accident |
| The PIN was only in the developer's own `.env`, so the live site never heard the switch | The page lists the sites that listen, and warns when only a local copy does |
| The set-up tool kept an old PIN and still reported success | It checks the PIN, the app and the address |
| The right to flip a switch had no effect for teammates | It works, and the page shows who switched last |
| Backups always failed without storage at AWS | Offered as a download for 15 minutes |
| An unused address could stop a Render service | Removed |

## 7. Auto-Medic

[#93](https://github.com/Servx-lab/ServX/pull/93), [#94](https://github.com/Servx-lab/ServX/pull/94) · server `apps/api/src/domains/automedic` · page `apps/web/src/pages/AutoMedic.tsx`, `apps/web/src/features/automedic` · [how it works](../features/auto-medic-monitoring.md)

### The way of a failure

```text
GitHub, every 30 s ─────────┐
GitHub reports by itself ───┤
Hosting account, every 60 s ┼─► recordRuns ─► one row in "incidents" ─► message to the owner
Vercel or Render reports ───┤        │
Page "Hosting & Servers" ───┘        ▼
                               investigate
                                     │  1. read the log, only of the step that failed
                                     │  2. rules: cause, file, line, advice
                                     │  3. commit, and who changed the file last
                                     │  4. hide secrets
                                     ▼
                               the same row, with the answer
                                     │
              a later run works, or the branch is deleted
                                     ▼
                                  RESOLVED
```

### Files

| File | Job |
|---|---|
| `watcher.ts` | Starts with the server and runs the rounds, never two at once. Does not need Redis |
| `githubWatch.ts` | One round for one GitHub user: repositories with a push in the last 14 days (15 at most), their deployments and runs. Closes incidents of deleted branches |
| `hostingWatch.ts` | The same for hosting accounts. Accounts that report by themselves are read every 5 minutes only |
| `githubApp.ts` | Reads at every start what the app on GitHub may do, and asks GitHub to report to this server |
| `incidents.ts` | The only place that writes incidents: stores, tells, closes, starts the investigation |
| `githubLog.ts` | Gets the log of the failed job and cuts out the failed step |
| `diagnose.js` | The rules. No dependencies. **The same file is in all three repositories** |
| `redact.js` | Hides secrets. Also in Automedic-Pipeline |
| `investigate.ts` | Puts log, rules and commit together and stores the answer |
| `controller.ts`, `router.ts` | The addresses for the page |

### Addresses

All need a signed-in user and answer with that user's own data only.

| Address | Does |
|---|---|
| `GET /api/automedic/incidents` | The last 50 failures |
| `PATCH /api/automedic/incidents/:id` | Close or open one by hand |
| `POST /api/automedic/incidents/:id/read` | Read the log again |
| `GET /api/automedic/status` | What is watched, and which permissions are missing |
| `POST /api/automedic/check` | Check now |
| `POST /api/webhooks/github` | For GitHub only. Its signature is checked |

### What is stored

Table `incidents`, rows with `method = 'DEPLOY'`. The id is `DEP-<account>-<run>`, so the same failure can never be stored twice.

| Column | Holds |
|---|---|
| `error_message`, `diagnosis` | the cause, in one sentence |
| `suggested_fix` | what to do |
| `error_stack` | the lines of the log around it |
| `severity` | `critical` for the live version, `medium` for previews and branches |
| `status` | `ACTIVE` or `RESOLVED` |
| `metadata.repo`, `branch`, `sha`, `url` | where it happened |
| `metadata.group` | what a later run must belong to, to end it |
| `metadata.diagnosis` | kind, file, line, step, link to the line, time it took |
| `metadata.commit`, `suspect` | the commit that failed, and the last one that changed the broken file |
| `metadata.fixed` | when, how and by which commit it ended |

### What the rules know

| Area | Causes |
|---|---|
| Machine | out of memory, disk full |
| Packages | lockfile does not match, unknown package or version, two packages that do not fit together, broken `package.json`, missing script |
| Code | type errors, missing files, packages and exports, syntax errors, lint errors, compile errors of Go, C, Java, Kotlin and Swift |
| Tests | Jest, Vitest, Playwright, Mocha, Cypress, Node's own runner, pytest |
| Start | missing environment variable, port in use, no open port, broken JSON, crash with its place |
| Network and rights | another server cannot be reached, no permission |

**Adding a rule:** put the log of a real failure into `apps/api/__tests__/failures`, add the right answer to `automedic-diagnose.test.ts`, then add the rule to `diagnose.js` where it belongs in the order. Copy `diagnose.js` to the other two repositories.

### Errors of the ServX server itself

`autoMedicMiddleware.js` still catches errors of the API. What changed: the visitor gets the answer first and the error is looked into afterwards; the address is stored without what follows the `?`, because that can hold a session key; rules answer when the AI cannot; and a fallback sentence is no longer stored as if it were a diagnosis.

### On the page

The list of failures, the panels of the design with real content, and what is watched. When a permission is missing at GitHub, the page names it. A message appears on every page of the console when something fails.

## 8. Automedic-Pipeline, the separate service

[Automedic-Pipeline#4](https://github.com/Servx-lab/Automedic-Pipeline/pull/4) · [technical design](../architecture/microservices/auto-medic-service.md)

| Before | Now |
|---|---|
| A few patterns took the first line that looked like an error | The same rules as ServX |
| Logs were stored and sent on as they came, with any password in them | Secrets hidden first |
| Incidents never ended | End when a later deployment works. A preview does not end a failure of the live site |
| Overwrote what ServX had found out | Leaves it alone |
| Exposure-Analysis got no commit | Gets the commit that failed |
| `render.yaml` lacked `ENCRYPTION_KEY` and `SERVICE_AUTH_TOKEN`, so nothing could work after a deployment | Listed |
| Internal error messages went to the browser | They go to the log |

Causes are sorted in two tiers. **T1**: a setting or a package fixes it. **T2**: someone must look at the code, so it goes to Exposure-Analysis.

## 9. Exposure-Analysis, the separate service

Private repository, pull request 4 · [technical design](../architecture/microservices/exposure-service.md)

It reads the **code** of a repository. The checks of domains, ports and DNS are in ServX, not there.

| Before | Now |
|---|---|
| Read the newest code, where the broken line may have moved | Reads the code of the commit that failed |
| Read 60 files by a guess of their importance, so the broken one was often missing | Reads the files named in the log first |
| With several files called `index.ts`, blamed the first | Blames none unless one fits best |
| Read only the first 2,000 lines of a log | Reads the last ones: the error is at the end |
| Reported made-up addresses in tests as critical leaks | Leaves out values that open nothing |
| Looked at the first match of a line only | Looks at all of them |
| Did not know today's key formats of OpenAI, Anthropic and Supabase | Knows them |
| `render.yaml` lacked `ENCRYPTION_KEY` | Listed |

### Running both on your own machine

Both need the settings in their `.env.example`. `ENCRYPTION_KEY` must be the same as in the ServX API, and `SERVICE_AUTH_TOKEN` the same in all three.

```bash
npm ci && npm test
```

```bash
npm start
```

### Moving to separate servers later

1. Create both services from their `render.yaml`, on a plan that does not sleep.
2. Fill in the settings. `EXPOSURE_SERVICE_URL` in Automedic-Pipeline is the address of Exposure-Analysis, `MAIN_API_URL` in Exposure-Analysis the one of the ServX API.
3. Nothing has to be switched off in ServX: both write the same rows, and neither overwrites the other's answer.

## 10. Checks on every pull request

`.github/workflows/ci.yml` runs types, web tests, API tests, lint and the build, side by side, in about 80 seconds. The two separate repositories run their tests the same way.

There were none before. They are also what Auto-Medic watches in this repository.
