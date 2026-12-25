# Test report

What was tested, how, and with which result. And what nobody has tested yet.

## Contents

1. [The deliberate bug](#the-deliberate-bug)
2. [The first real failure](#the-first-real-failure)
3. [Auto-Medic: other checks](#auto-medic-other-checks)
4. [Permissions at GitHub](#permissions-at-github)
5. [The two separate services](#the-two-separate-services)
6. [Features finished before](#features-finished-before)
7. [Not tested](#not-tested)

---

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
