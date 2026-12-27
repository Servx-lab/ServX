# New features: research and plan

What ServX could do next, why, how it would work with what exists, and in which order. Written on 26 December 2026, after every existing feature was tested. A feature starts when the owner picks it. Built so far: [alerts](./features/alerts.md), [uptime](./features/uptime.md), [rollback](./features/rollback.md), [package watch](./features/packages.md), [scheduled backups](./features/backups.md), [database check-up](./features/database-checkup.md).

## Contents

1. [Where ServX stands](#where-servx-stands)
2. [How the ideas were chosen](#how-the-ideas-were-chosen)
3. [Overview](#overview)
4. [Step 1: know at once](#step-1-know-at-once)
5. [Step 2: stay safe](#step-2-stay-safe)
6. [Step 3: work together](#step-3-work-together)
7. [Step 4: repair and ask](#step-4-repair-and-ask)
8. [Looked at and left out](#looked-at-and-left-out)
9. [What every feature needs](#what-every-feature-needs)
10. [What only the owner can give](#what-only-the-owner-can-give)
11. [Sources](#sources)

## Where ServX stands

ServX connects a user's code, servers and databases in one place. It notices a failed deployment within seconds and explains it. Three gaps stand out:

| Gap | What it means for the user |
|---|---|
| **ServX does not reach out** (closed by alerts) | A failure is found at 3 in the morning, and seen when somebody opens the page |
| **ServX watches deployments, not the running app** | A site that deployed well and went down an hour later is not noticed |
| **ServX finds, but rarely acts** | The cause is on the screen. Going back to the last good version was done at Vercel or Render until [rollback](./features/rollback.md) |

## How the ideas were chosen

An idea is on the list when it passes all five:

1. It solves something a small team has every week.
2. It uses what ServX already has: the connected accounts, the watcher, the incidents. Something that could stand alone is better served by a tool of its own.
3. It works on the free server, without a paid service.
4. It can be tested for real.
5. Its data can belong to exactly one user. → [Whose data is whose](./concepts/data-ownership.md)

Size: **S** is one pull request, **M** two or three, **L** more, with a new part of the server.

## Overview

| | Feature | In one sentence | Builds on | Size | Costs |
|---|---|---|---|---|---|
| 1 | [Alerts](#1-alerts) (**built**) | A message in Slack, Discord or Telegram when something breaks, and when it works again | Auto-Medic | S | free |
| 2 | [Uptime and certificates](#2-uptime-and-certificates) (**built**) | Is the site up, how fast, and when does its certificate end | watcher, Exposure Analysis | M | free |
| 3 | [Rollback](#3-rollback) (**built**) | Back to the last good version with one button | Hosting, Auto-Medic | S | free |
| 4 | [Package watch](#4-package-watch) (**built**) | Tells when a package you use has a known hole, and which version closes it | GitHub | M | free |
| 5 | [Scheduled backups](#5-scheduled-backups) (**built**) | A backup every night in your own storage, with proof that it can be put back | Databases, backups | M | your storage |
| 6 | [Database check-up](#6-database-check-up) (**built**) | Slow queries, missing indexes, tables open to the world | Databases | M | free |
| 7 | [Settings compare](#7-settings-compare) (**built**) | Which setting is missing in production | Hosting | S | free |
| 8 | [Own teams](#8-own-teams) | Every user has a team of their own | Administration | L | free |
| 9 | [Activity log and account control](#9-activity-log-and-account-control) | Who did what and when; take your data along or delete it | all | M | free |
| 10 | [Public status page](#10-public-status-page) | A page your customers can look at | 2 | S | free |
| 11 | [Delivery figures](#11-delivery-figures) | How often you deliver, how often it breaks, how fast it is repaired | GitHub, Auto-Medic | S | free |
| 12 | [Repairs as a pull request](#12-repairs-as-a-pull-request) | Auto-Medic proposes the fix, you decide | Auto-Medic | L | AI credits for the hard cases |
| 13 | [Ask ServX from your editor](#13-ask-servx-from-your-editor) | "What broke last night?" in the assistant you already use | all | M | free |

**Recommended first: alerts.** It is small, it closes the largest gap, and 2, 4, 5 and 6 need it to tell anyone what they found.

## Step 1: know at once

### 1. Alerts

**Built.** How it works now: [alerts.md](./features/alerts.md). Below is the plan as it was.

**Today.** A new incident shows in ServX while a page is open. Nothing leaves ServX.

**What the user gets.** In Settings: add a channel (Slack, Discord, Telegram, or any address of their own), a test button, and what to be told about. A message says what broke, the cause, the file and line, who changed it, and links to the incident. A second one says that it works again, and after how long.

**How.**

| Part | Plan |
|---|---|
| Trigger | `recordRuns` in Auto-Medic already knows what is new and what is fixed, and says each once |
| Table | `alert_channels`: `user_id`, kind, encrypted address, what to send, last result |
| Sending | One small function per kind. Slack and Discord take a plain web request; Telegram takes a bot key and a chat |
| Not too many | One message per incident. Several failures within a minute become one message. On "too many requests" wait as long as the answer says |
| Safety | Slack, Discord and Telegram addresses must be on their own domains; other addresses go through the check that already keeps Exposure Analysis out of private networks. An address counts as a secret: encrypted, never shown again in full |

**Done when.** A real failure arrives in a real channel within a minute, once; a wrong address is reported to the user; one user's failure never reaches another's channel.

**Learned from.** Coolify and Dokploy let the user choose per event and per channel. Telegram asks for at most one message a second per chat.

### 2. Uptime and certificates

**Built.** How it works now: [uptime.md](./features/uptime.md). Below is the plan as it was.

**What the user gets.** A list of their addresses, filled in from the hosting accounts and the domains in Exposure Analysis. For each: up or down, answer time of the last 24 hours, availability of 30 days, and the day the certificate ends. Down means an incident and an alert, with the last deployment beside it: "down since 14:02, two minutes after this commit".

**How.**

| Part | Plan |
|---|---|
| Checking | The existing watcher gets a third round, every minute. An address counts as down after two failures in a row, so a hiccup wakes nobody |
| Table | `monitors` and `monitor_hours`: one row per hour with the number of checks, failures and the middle and slowest answer. 24 rows a day instead of 1,440 |
| Certificate | Read during the same connection. Warnings 14, 7 and 1 day before the end |
| Limits | 20 addresses per user to begin with; private addresses are refused |

**Known limit.** ServX checks from one place. When ServX itself has no network, everything would look down, so it first asks two well-known addresses.

**Learned from.** Uptime Kuma (simple, everything on one page), Gatus (conditions beyond "answers": status, text, time).

### 3. Rollback

**Built.** How it works now: [rollback.md](./features/rollback.md). It lives beside each service in Hosting instead of among the tasks of Global Operations, and only the owner of the account can use it. Below is the plan as it was.

**What the user gets.** On a failed or bad deployment: "Back to the version of yesterday 16:10", with its commit. A question first, then the result as it happens. The same button on an incident.

**How.** Vercel and Render both offer it in their interface. ServX has the keys. It becomes a task of Global Operations, so that the check of what will happen, the rights of teammates and the log are already there.

**Known limits, said on the page.** Render keeps only some older versions, depending on the plan, and its automatic deployments stay on, so the next push replaces the version again. A rollback does not undo a change of the database.

**Not planned:** rolling back by itself. A wrong guess would take a working version away.

## Step 2: stay safe

### 4. Package watch

**Built.** How it works now: [packages.md](./features/packages.md). Below is the plan as it was.

**What the user gets.** Per repository: packages with a known hole, how serious, whether they run in the product or only in development, and the version that closes it. A new one is an incident and an alert.

**How.** Read the lock file through the GitHub connection, ask OSV (Google's open database of known holes), once a day and after a push that changes the lock file.

**Tried.** All 1,295 packages of ServX itself were checked in under 2 seconds with two requests and no key.

**Data.** Package names and versions of a private repository go to OSV. The page says so, and it is off until the user switches it on.

**Later.** A pull request that raises the version, when the tests of the repository pass.

### 5. Scheduled backups

**Built.** How it works now: [backups.md](./features/backups.md). Below is the plan as it was.

**Today.** Backups are made by hand and downloaded.

**What the user gets.** Every night or every week, into their own storage (Amazon S3, Cloudflare R2, Backblaze), with the number to keep. An alert when one fails.

**What others leave to the user.** Putting it back. The guides of Dokploy describe testing a restore as handwork. ServX would test it: check the file, count the tables and rows inside, compare with the database. A backup that was never tested is shown as "not tested".

**Known limit.** The free server has little memory and disk. The dump has to flow straight into the storage without being kept, and has a largest size, which is measured before it is promised.

### 6. Database check-up

**Built.** How it works now: [database-checkup.md](./features/database-checkup.md). Below is the plan as it was.

**What the user gets.** A button on a database: the slowest queries, indexes nobody uses, foreign keys without an index, tables that grow without being cleaned, and for Supabase tables open to the browser without protection. For each: why it matters and the SQL to change it. ServX does not run that SQL.

**How.** Read-only questions with the connection that exists. PostgreSQL first, as Supabase, Neon and Render use it; then MySQL and MongoDB. The questions of Supabase's Splinter are open (PostgreSQL licence) and can be used with credit.

### 7. Settings compare

**Built.** How it works now: [settings-compare.md](./features/settings-compare.md). Below is the plan as it was.

**What the user gets.** The names of the environment variables of two places side by side: production and preview, or Vercel and Render. What is missing on one side stands out. Auto-Medic uses it too: "`STRIPE_KEY` is set in preview, but not in production".

**How.** ServX reads the names already. Values are compared on the server, and the page learns only "same", "different" or "missing". No value is stored.

**Learned from.** Doppler added such a view in July 2026.

## Step 3: work together

### 8. Own teams

**Today.** One installation of ServX has one team, and its owners are set by the operator. Someone who signs up can use ServX alone, but cannot invite a colleague.

**What the user gets.** A team of their own from the first day. Invite by email, choose the role, leave, hand over. A switch at the top for people in several teams.

**How.**

| Part | Plan |
|---|---|
| Tables | `teams`, `team_members` (role), `team_invitations` (one use, 7 days) |
| Ownership | Everything stays with the user who added it. Sharing goes to a team, not to single people as now |
| Moving | The present team becomes the first row. The shared rights move from MongoDB and `team_access_control`, which ends the double storage |
| Running ServX | Operator and team owner become two things. DEFCON and the circuit breakers belong to the operator |

**Why it is large.** Every place that asks "may this user see it" changes. It is done in one step, with the test of two strangers repeated for two teams. It must come before ServX is offered to many customers or sold.

### 9. Activity log and account control

Fills the page "Governance Center", which says "coming soon" today.

**What the user gets.**
- Who did what and when: connected, removed, shared, switched maintenance, backed up, rolled back. Filter, and export as CSV.
- **Download my data** and **Delete my account**. European law (GDPR, articles 17 and 20) gives users both rights, and a deleted account must be gone from every store.

**How.** The events exist already as a live stream that no page shows and nobody stores. They get a table with `user_id`. Deleting removes the account in Supabase, which clears its tables; the MongoDB collections, the memory and the webhooks at the providers are cleared by the same step.

### 10. Public status page

**What the user gets.** `servx.vercel.app/status/their-name`: what is up, the last 90 days, and what is being worked on. Only what they choose. Follow by RSS.

**How.** Reads 2. Written once a minute and answered from memory, as the address of the maintenance switch is, so that many visitors cost nothing. It never shows an internal address, an error text or a repository.

### 11. Delivery figures

**What the user gets.** Four numbers per repository, known as the DORA figures: how often it is delivered, how long from commit to live, how many deliveries fail, how long a repair takes. With the last 12 weeks.

**How.** Everything needed is in the deployments and incidents ServX reads today. The usual open-source tool, Apache DevLake, needs its own servers and Grafana, and takes its incidents from an issue tracker such as Jira; ServX already has the incidents.

## Step 4: repair and ask

### 12. Repairs as a pull request

**What the user gets.** "Propose a fix" on an incident. ServX opens a pull request with the change, the reason, and the log line it answers. The user's own tests run on it. **ServX never merges.**

**How, in two parts.**
1. *By rule, without AI:* cases with exactly one right answer. A package that is imported but not listed; a lock file that does not fit; a wrong upper or lower case in a file name.
2. *With AI:* the rest, using the file, the commit and the log that Auto-Medic already collects. Keys are removed from the log before it leaves the server, as today.

**Needs.** Right to write on the GitHub App (Contents and Pull requests), which every user has to accept again. AI credits for the second part.

**Learned from.** HolmesGPT, an open project of the CNCF, investigates incidents and opens pull requests with proposals. What makes it useful is the same thing Auto-Medic has: the evidence around the failure.

### 13. Ask ServX from your editor

**What the user gets.** Claude, Cursor and other assistants can ask ServX: what failed, why, is the site up, which packages are at risk. Sentry and Coolify are reached this way already, through the open standard MCP.

**How.** One address, a personal key per user with an end date, stored as a hash. Reading only at first. Every answer passes the same ownership checks as the pages.

## Looked at and left out

| Idea | Why not now |
|---|---|
| Cost overview of all providers | Vercel gives figures only for paid teams, for Railway only a command-line tool was found, and for Render nothing. It would show one provider of three |
| Error tracking inside the user's app, as Sentry does | Takes in data all day, which a free server cannot. GlitchTip and Bugsink do it well; showing their errors in ServX would be the better way |
| Search for passwords and keys in code | The owner decided against findings from code. TruffleHog and Gitleaks would be the tools to look at if that changes |
| Phone calls and duty rosters | Need a paid telephone service. Alerts come first |
| Rollback or repair without asking | A wrong guess does more harm than the failure |
| Scenario Designer (page "coming soon") | Nobody could say what it answers. Two better ways to the same end: rollback, and a tested backup |

## What every feature needs

The rules of the [current work](./production-readiness/plan.md#the-steps-for-each-feature) stay:

- [ ] Tables with a required `user_id`, foreign key, delete with the account, closed to the browser
- [ ] The test with two strangers and a teammate, repeated for the new routes
- [ ] The design as it is, no new 3D
- [ ] Works without a paid service, and says what is missing
- [ ] Tested against the real provider or an exact copy of its answers
- [ ] What could not be tested is written down
- [ ] Document, pull request, checks, live

## What only the owner can give

| For | Needed |
|---|---|
| 1 | A Slack or Discord channel, or a Telegram bot, for the last test |
| 3, 7 | A Vercel or Render account connected in ServX |
| 5 | A storage bucket with a key that may only write there |
| 8 | A decision: may anyone create a team, or by invitation only? |
| 9 | A decision: how long is the log kept? Proposal: 90 days |
| 12 | Write rights for the GitHub App; AI credits for the second part |

A free server is enough for 1 to 11. When many users add addresses to check, the checks need a server of their own.

## Sources

Read on 26 December 2026. Read as search summaries, not tried out. Several comparisons are written by companies that sell a competing product, so each point is checked again at the project itself before its feature is built.

| Topic | Source |
|---|---|
| Uptime | [Self-hosted options compared](https://dev.to/devhelm/best-open-source-monitoring-tools-in-2026-7-self-hosted-options-compared-4l8h), [Uptime Kuma alternatives](https://betterstack.com/community/comparisons/uptime-kuma-alternative/), [monitors and status pages](https://www.productcompass.pm/p/open-source-uptime-monitoring) |
| Alerts | [Coolify: events](https://coolify.io/docs/core/notifications/events), [Dokploy: channels](https://www.mintlify.com/Dokploy/dokploy/configuration/notifications), [Telegram: limits](https://core.telegram.org/bots/faq), [Slack: limits](https://docs.slack.dev/apis/web-api/rate-limits) |
| Rollback | [Vercel](https://vercel.com/docs/instant-rollback), [Render](https://render.com/docs/rollbacks) |
| Packages | [OSV: many packages at once](https://google.github.io/osv.dev/post-v1-querybatch), [OSV-Scanner](https://github.com/google/osv-scanner), [guided repair](https://google.github.io/osv-scanner/experimental/guided-remediation) |
| Backups | [Coolify](https://coolify.io/docs/databases/backups), [Dokploy](https://www.mintlify.com/Dokploy/dokploy/databases/backups) |
| Databases | [Splinter](https://github.com/supabase/splinter), [Supabase advisors](https://supabase.com/blog/security-performance-advisor) |
| Settings | [Doppler: compare](https://www.doppler.com/blog/compare-secrets-across-environments), [Vercel: environments](https://vercel.com/docs/environment-variables/manage-across-environments) |
| Teams | [Tenant isolation in PostgreSQL](https://docs.aws.amazon.com/prescriptive-guidance/latest/saas-multitenant-managed-postgresql/rls.html), [a fault it did not catch](https://www.indiehackers.com/post/postgres-row-level-security-for-a-multi-tenant-saas-what-i-set-up-and-the-bug-that-slipped-past-it-anyway-be5ce43b78) |
| Deleting an account | [What erasure requires](https://dev.to/custodiaadmin/gdpr-right-to-erasure-what-the-right-to-be-forgotten-actually-requires-493n), [GDPR for software companies](https://drata.com/learn/gdpr/for-saas-compliance) |
| Delivery figures | [Apache DevLake: DORA](https://devlake.apache.org/docs/DORA) |
| Repairs | [HolmesGPT](https://github.com/HolmesGPT/holmesgpt), [CNCF on HolmesGPT](https://www.cncf.io/blog/2026/01/07/holmesgpt-agentic-troubleshooting-built-for-the-cloud-native-era/) |
| Assistants | [Sentry MCP](https://docs.sentry.io/product/sentry-mcp), [Coolify MCP](https://raw.githubusercontent.com/stumason/coolify-mcp/HEAD/README.md) |
| Costs | [Vercel: charges](https://vercel.com/docs/rest-api/billing/list-focus-billing-charges), [Railway: usage](https://docs.railway.com/cli/usage) |
| Errors, keys in code | [GlitchTip and Bugsink](https://betterstack.com/community/comparisons/glitchtip-vs-bugsink/), [three scanners tested](https://www.deployhq.com/blog/gitleaks-vs-trufflehog) |
