# Test report

What was tested, how, and with which result. And what nobody has tested yet.

## Contents

1. [The whole product at once](#the-whole-product-at-once)
2. [The deliberate bug](#the-deliberate-bug)
3. [The first real failure](#the-first-real-failure)
4. [Auto-Medic: other checks](#auto-medic-other-checks)
5. [Permissions at GitHub](#permissions-at-github)
6. [The two separate services](#the-two-separate-services)
7. [Features finished before](#features-finished-before)
8. [Not tested](#not-tested)

---

## The whole product at once

26 December 2026. Until then each feature was tested by itself. This time all ran together: the real API and the production build of the website, with a database of the same layout as the live one, real PostgreSQL, MariaDB, MongoDB and Redis servers as customers' databases, and stand-ins for the companies outside (GitHub, the hosting providers, the sign-in service). A browser did every step as a person would.

| Feature | What was done | Result |
|---|---|---|
| Sign-in | short password, wrong password, address already taken, signing out in one of two tabs | right message each time; both tabs leave; nothing of the account stays in the browser |
| Databases | four kinds connected, five wrong entries, paging, sorting, filters, a view that would write, a dead server, deleting | right |
| Hosting & Servers | five providers, wrong key, same key twice, build logs, logs, environment variables, a key that dies, disconnecting | right |
| GitHub | 252 repositories, fast switching, empty repository, request limit, ended connection, disconnecting, connecting again | right |
| Exposure Analysis | wrong entry, a scan followed in a second tab, findings, removing a domain | right, one label corrected (below) |
| Global Operations | the set-up tool and the published package in a customer's website, switch on and off, sharing with a teammate | the website closes and opens within seconds |
| Backups and tasks | PostgreSQL, MariaDB and MongoDB downloaded, Redis cleared, GitHub refreshed | right |
| Auto-Medic | signed and forged reports, failure, cause, fix | cause shown on an open page after 0.3 seconds; closed 0.3 seconds after the fix; forged report refused |
| Administration | search, invite, rights | the teammate sees what was shared and nothing else. Every attempt at the rest failed: reading, changing, deleting, backing up |
| Settings | profile, provider keys, devices | three faults corrected (below) |
| The database goes away | nine pages opened meanwhile | each one says so after at most 29 seconds, and works again by itself afterwards |
| Screens | 14 pages, dark and light, phone, tablet and desktop | nothing cut off |

### Faults found and corrected

| Where | Fault | Now |
|---|---|---|
| Settings, devices | Every device was "Waiting for approval" although approval is paused and all of them get in | The page says that approval is paused |
| Settings, provider keys | A teammate saw a shared account as their own, with a button to delete its key. The button deleted nothing, but reported success | Only own accounts are listed, and the server says when there is nothing to delete |
| Messages at the bottom right | Two message systems drew over each other, so "Saved" could hide behind a report from Auto-Medic | One system; messages stack |
| Exposure Analysis, list of findings | Findings of severity "High" were marked "Critical", while the total above said "0 Critical" | The list, its filters and the total use the same five levels |
| Exposure Analysis, chart | Several scans within a minute repeated the same time along the axis | The time is shown once |
| Setting up a new database | The columns Auto-Medic needs were added to the live database but not to the files in this repository, so a new installation could not store failures | `supabase/migration-supabase-incident-details.sql` |

## The deliberate bug

25 December 2026, on the live server. [Pull request 95](https://github.com/Servx-lab/ServX/pull/95), closed and never merged. Nobody opened a page or pressed a button: the server found everything by itself. Times are from GitHub and from the database, in UTC.

### Bug 1: a wrong type

A file that nothing uses, with `export const retries: number = 'three';`.

| Moment | Time | After the failure |
|---|---|---|
| The checks fail at GitHub | 16:39:01 | |
| Auto-Medic has the incident | 16:39:10.8 | 10 seconds |
| The cause is stored | 16:39:13.7 | 13 seconds |

| | Answer of Auto-Medic | Right? |
|---|---|---|
| Cause | TypeScript: Type 'string' is not assignable to type 'number'. | yes |
| Place | `apps/web/src/lib/pipelineTest.ts`, line 2, with a link to the line | yes |
| Step | Types | yes |
| Commit | `ddb9c16`, "touched the broken file" | yes |
| Severity | medium: a branch, not the live version | yes |

Then the type was corrected. The checks passed at 16:46:08, and the incident was closed at 16:46:10, with the commit that fixed it.

### Bug 2: a failing test with a misleading line

The test expects 5 where the code says 3. While it runs it prints `Error: connect ECONNREFUSED 127.0.0.1:5432`, which looks like a database that is away.

| Moment | Time | After the failure |
|---|---|---|
| The checks fail at GitHub | 16:48:06 | |
| Auto-Medic has the incident | 16:48:10.0 | 4 seconds |
| The cause is stored | 16:48:13.1 | 7 seconds |

| | Answer of Auto-Medic | Right? |
|---|---|---|
| Cause | The test "gives up after five tries" fails: expected 3 to be 5. | yes, not fooled |
| Place | `apps/web/src/lib/pipelineTest.test.ts`, line 7 | yes |

### Why not zero seconds?

Two parts of the wait are not Auto-Medic's:

- GitHub needs about a minute to run the checks. A failure exists only when they end.
- GitHub does not report by itself yet, because the webhook of the app is switched off. So the server asks every 30 seconds: on average a failure waits 15 seconds, at worst about 30. With the webhook on it is about one ([how](./plan.md#what-only-the-owner-can-do)).

## The first real failure

Fourteen minutes after the first version went live, a pipeline of another connected repository failed for real.

- **Noticed after 9 seconds.** Good.
- **The cause was wrong.** It named "It could not reach another server". That was a warning of the web server that Playwright had started, printed long before the report of the test that really failed.

A test runner's own report must win over everything else in the log. This was true for Jest and Vitest, but Playwright, Mocha, Cypress and Node's own runner were not known. All were tried with a test that prints a misleading error, all four were wrong, and all are right now ([#94](https://github.com/Servx-lab/ServX/pull/94)).

Reading the older failures of connected repositories showed two more weak spots, also corrected:

- Failures in Jest were named without their reason.
- When no rule fits, the last lines of the log are shown. On Windows machines these were GitHub's own clean-up lines, which say nothing.

## Auto-Medic: other checks

| Check | Result |
|---|---|
| 41 logs with a known answer | 41 right |
| Of these, a log in which nothing failed | no cause invented |
| A log of 200,000 lines | under 5 seconds, together with a second one of very long lines |
| Passwords and keys in a log | not stored |
| The same failure from GitHub and from the hosting account | one incident, the one with the log |
| Fixed before anyone saw it | stored as fixed, no message, cause read later |
| Old failures at the first check | listed, no message |
| The branch is deleted | the incident ends |
| A log that comes late | read again, three times at most |
| The database is away during a round | the next round catches up |
| GitHub answers that nothing changed | nothing more is asked |
| A user without the right key for a report from GitHub | refused: signature checked |
| The page in a browser: dark, light, phone | right, nothing cut off |

All of this runs in `apps/api/__tests__/automedic.test.ts` and `automedic-diagnose.test.ts` on every pull request, except the last line, which was looked at by hand.

## One user cannot reach another user's data

The whole product ran on one machine with four accounts: an owner with data of every kind, a teammate with a few things shared, and two strangers.

| Test | Result |
|---|---|
| 72 requests by each stranger, with the real ids of the owner's databases, accounts, incidents, switches, groups, devices, domains and scans: read, change, delete, back up | none of the owner's data in any answer; none of the owner's rows changed |
| Live streams of a stranger while the owner works | nothing of the owner |
| Eight pages open as the owner, then another user signs in from a second tab | everything of the owner is gone within half a second |
| Another user signs in on the same browser | nothing of the owner on screen or stored |
| Sign-out while answers are still on their way | they are not stored |
| An owner leaves the team | what they had shared is closed at once |
| Rows in the live database without an owner, or under the wrong one | none |

What this test changed: the search over all accounts is for team owners only; a removed owner's sharing ends with them; what the browser keeps now carries the user's id; the database itself refuses a row without a user. [Whose data is whose](../concepts/data-ownership.md) lists every place.

## Permissions at GitHub

Read by the live server from GitHub itself, at its start:

| | Result |
|---|---|
| Permissions (Metadata, Contents, Actions, Deployments, Pull requests, Checks) | **all granted** |
| Events "Workflow run" and "Deployment status" | not selected |
| Webhook of the app | switched off |
| Renewal of the user's connection after 8 hours | **works**: renewed by the server on 25 December at 16:08 |

The app reads everything it needs. The two missing events only make it faster.

## The two separate services

Run together on one machine, with a stand-in for the database and for Render, the log of a real failed run, and the real code of this repository from GitHub:

1. Automedic-Pipeline found the failed deployment and named the cause: a package that is not installed, `apps/web/src/pages/SdkTest.tsx`, line 2.
2. Exposure-Analysis got the failing commit, read the code of that version, and answered with the line `import { ServXProvider } from '@servx/react';` and the commit that wrote it.
3. It asked the ServX API for the user's GitHub key, with the shared password of the services.

| | Tests |
|---|---|
| Automedic-Pipeline | 24, all pass |
| Exposure-Analysis | 14, all pass |

## Features finished before

| Feature | Tested against | Result |
|---|---|---|
| Exposure Analysis | the MDN scanner on 8 public websites; badssl.com; a local server with a false certificate | same results |
| Databases | real PostgreSQL 16, MariaDB 10.11, MongoDB 8, Redis 7, Oracle Database Free, PostgREST, Google's Firestore emulator. 30 connections at once. 300,000 rows | all opened, read and deleted |
| Hosting & Servers | copies of the five providers' answers; Railway and Fly.io questions checked against their published schemas; all five real providers with a wrong key | right message each time |
| GitHub | the real GitHub for this repository; a copy with 252 repositories, limits and ended keys | all shown |
| Global Operations | the real set-up tool and the real package in a browser; database slow, away, and ServX away | nobody's state changed |
| Backups | PostgreSQL and MariaDB put back into empty databases and compared | the same |
| The status address of the maintenance switch | 100 connections at once for 12 seconds | about 4,500 answers a second, no error, 6 reads of the database |

## Not tested

Written down so that nobody takes them for granted.

| What | Why |
|---|---|
| Reports from GitHub within a second, on the live server | The webhook of the app is off. The receiving side is tested, with real signatures |
| Failures of Vercel, Render and others, with their logs, on the live server | No hosting account is connected in ServX |
| The two separate services on a server of their own | They need a plan that does not sleep |
| The hosting page with a real key of a provider | None was available |
| Hosted Supabase, Firebase and AWS accounts in Databases | None was available. Their engines were tested |
| Port check at DigitalOcean, and Shodan | No account |
| Putting back a MongoDB backup | Its content was checked, but not restored |
