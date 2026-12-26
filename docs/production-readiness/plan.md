# Plan

How the work is organised, which decisions were made and why, and what comes next.

## Contents

1. [Goal and rules](#goal-and-rules)
2. [The steps for each feature](#the-steps-for-each-feature)
3. [When a feature counts as done](#when-a-feature-counts-as-done)
4. [Order](#order)
5. [Plan for Auto-Medic](#plan-for-auto-medic)
6. [Plan for the two separate services](#plan-for-the-two-separate-services)
7. [Plan for the test with a deliberate bug](#plan-for-the-test-with-a-deliberate-bug)
8. [What only the owner can do](#what-only-the-owner-can-do)
9. [What comes next](#what-comes-next)

## Goal and rules

Every feature that exists works for real, before any new one is built.

| Rule | In practice |
|---|---|
| One feature at a time | The next starts when the current one is live |
| No direct commits to `main` | Every change is a pull request, in all three repositories. It is merged when its checks pass |
| Research first | Open-source projects that do the same are read before the code is changed |
| The design stays | Same layout and colours. No new 3D. Visible changes are small and shown as a picture |
| Nothing pretends | No sample data as if it were real. "Not checked" is never shown as "all good" |
| Free by default | Nothing may need a paid service to work. Paid parts are extras that say what they add |
| Secrets stay secret | Never in logs, answers, documents or commits |

## The steps for each feature

1. **Read** every file of the feature: page, server, database.
2. **Research** projects that do the same. → [research.md](./research.md)
3. **Compare** and list what is missing, wrong or dangerous.
4. **Try it for real**, against real servers or exact copies of their answers, to find what reading does not show.
5. **Change** it, with tests for what was wrong.
6. **Look** at the page in a browser: dark, light, phone.
7. **Pull request**, checks, merge.
8. **Confirm** on the live server, by its logs and its database.

## When a feature counts as done

- [x] It does what the page says, with real data
- [x] It says clearly when something is missing, refused or down
- [x] One user can never see the data of another
- [x] It survives a restart, a slow provider and a missing database
- [x] Tests cover every fault that was found
- [x] Types, lint, tests and build pass
- [x] It was seen working on the live server
- [x] What could **not** be tested is written down

## Order

| | Feature | Why here |
|---|---|---|
| 1 | Exposure Analysis | Showed results of checks that never ran |
| 2 | Databases | Touches the users' own data, so the most to lose |
| 3 | Hosting & Servers | Auto-Medic builds on it |
| 4 | GitHub | Global Operations and Auto-Medic build on it |
| 5 | Keep the server awake | Watching only works on a server that runs |
| 6 | Global Operations | |
| 7 | Auto-Medic, and both separate services | Needs 3, 4 and 5 |
| 8 | Attack Paths, Administration, Emails, sign-in and settings | One at a time |

## Plan for Auto-Medic

### What it must do

1. **Notice** a failure without anyone looking at a page.
2. **Explain** it: what broke, in which file and line, in which commit, by whom.
3. **Tell** the user, once.
4. **End** when it is fixed, by itself.
5. **Say** what it watches and what it is not allowed to see.

### Targets

| | Target | Measured |
|---|---|---|
| From the failure to the incident, without help from GitHub | 30 seconds at most, plus the time of one round | 4, 9 and 10 seconds ([report](./test-report.md#the-deliberate-bug)) |
| From the incident to the cause | under 5 seconds | 3 seconds |
| Cost of one failure | nothing | rules only |
| Wrong causes in the collection of logs | none | 0 of 41 |

### Decisions

**Where does it run? Inside the ServX API.**

| Option | For | Against |
|---|---|---|
| A. The separate Automedic-Pipeline service | Its own machine | Needs a second server that never sleeps, so a paid plan. Reads only Vercel and Render |
| **B. Inside the ServX API (chosen)** | Already awake, already has the accounts and the GitHub connection, costs nothing | Shares the machine with the API |

The separate service was still repaired and tested, so the owner can move to option A later. Both write the same rows, so changing over loses nothing.

**How does it notice? It asks, and it listens.** GitHub is asked every 30 seconds and hosting accounts every minute. Where a provider can report by itself, that comes on top, and only makes it look sooner. Reports alone are not enough: one that gets lost is lost for ever.

**How does it explain? With rules, not with AI.** See [research](./research.md#what-was-learned). The rules live in one file without dependencies, so all three repositories use the same one.

**How does it know that something is fixed?** Runs belong to a group: the same workflow or service, on the same branch. A later run of the group that works ends the incident. A failure on a branch is not ended by a success on `main`.

**What is stored?** One row per failure in the existing table `incidents`, with the details as JSON. No change of the database was needed. Of each log only the lines around the error are kept, with secrets hidden.

### Risks, and the answer to each

| Risk | Answer |
|---|---|
| GitHub's hourly limit | Unchanged answers are free (`ETag`). At the limit, that user is paused for 5 minutes and the page says so |
| The first check finds dozens of old failures | They are listed, but are no news: only failures of the last 24 hours are announced |
| The same failure from GitHub, the hosting account and a webhook | Same id, one incident. The version with a log wins |
| The log comes later than the failure | It is read again in the next round, three times at most |
| Secrets in logs | Hidden before storing: key formats of more than a dozen providers, passwords in addresses, `NAME=value` of secret names |
| The database is away | The round fails, the next one catches up |
| The server restarts | It asks for the last 30 runs and 20 deployments of each repository again |

## Plan for the two separate services

Goal: each works alone, together, and next to the ServX API, although neither is deployed at the moment.

**Automedic-Pipeline**

- [x] Use the shared rules instead of its own few patterns
- [x] Hide secrets before storing or sending a log
- [x] End incidents when a later deployment works
- [x] Write rows in the shape the Auto-Medic page reads, and never overwrite a cause ServX found
- [x] Send the failing commit along to Exposure-Analysis
- [x] Add the two settings that `render.yaml` lacked
- [x] Tests of the whole round, run on every pull request

**Exposure-Analysis**

- [x] Read the code of the commit that failed, not the newest
- [x] Read the files named in the log first
- [x] Blame no file when several fit
- [x] Stop reporting secrets that open nothing
- [x] Add the setting that `render.yaml` lacked
- [x] Tests, run on every pull request

**Together**

- [x] Run both, with a real log and the real code of a repository, and follow one failure from start to end

## Plan for the test with a deliberate bug

1. On a branch that is never merged, add a file nobody uses, with a wrong type in it.
2. Open a pull request whose title says that it is a test.
3. The check "Types" fails at GitHub. Note the time.
4. **Expected:** an incident with the right cause, file, line and commit, without anyone opening a page.
5. Correct the type and push. **Expected:** the incident ends by itself.
6. Repeat with a failing test, because test logs are the hardest to read.
7. Close the pull request.

The result is in the [test report](./test-report.md#the-deliberate-bug).

## What only the owner can do

None of this blocks what is live. Each makes something better.

| Step | Where | What it gives |
|---|---|---|
| Switch on the webhook of the GitHub App and select the events "Workflow run" and "Deployment status" | GitHub → Settings → Developer settings → GitHub Apps → ServX-LAB | Failures within about a second instead of half a minute. ServX sets the address and the secret by itself at its next start, once the webhook is on |
| Connect Vercel and Render | ServX → Hosting & Servers | Build logs of deployments. GitHub only knows that they failed |
| Choose a home for the two separate services | A paid plan at Render, or another host | They can run. On the free plan they would stop the main server |
| Add credit to the OpenAI account | OpenAI | An AI explanation of errors in the ServX server itself. Rules do it until then |

### Settings of the webhook

| Field | Value |
|---|---|
| Active | on |
| Webhook URL | the address of the ServX API, followed by `/api/webhooks/github` |
| Secret | leave empty: ServX sets it at its next start |
| Subscribe to events | Workflow run, Deployment status |

## What comes next

One at a time, with the same steps:

1. **Attack Paths**
2. **Administration and team access**
3. **Emails**
4. **Sign-in, profile and settings**

New features have a plan of their own: [roadmap.md](../roadmap.md). The owner picks which one starts, and when.
