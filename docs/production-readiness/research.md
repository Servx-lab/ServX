# Research

For each feature: which open-source projects do the same, how they work, what ServX did at the time, and what was taken over or left out.

Sources were read in December 2026. Where only a summary of a project was available, and not its code or manual, the text says "described as".

## Contents

1. [Auto-Medic: finding failures and their cause](#1-auto-medic-finding-failures-and-their-cause)
2. [GitHub: what it allows, and what a check costs](#2-github-what-it-allows-and-what-a-check-costs)
3. [Exposure Analysis](#3-exposure-analysis)
4. [Finding secrets in code](#4-finding-secrets-in-code)
5. [Databases](#5-databases)
6. [Hosting & Servers](#6-hosting--servers)
7. [GitHub page](#7-github-page)
8. [Keeping the server awake](#8-keeping-the-server-awake)
9. [Global Operations](#9-global-operations)

---

## 1. Auto-Medic: finding failures and their cause

### The question

A deployment or a pipeline fails. How do good tools notice it, find the cause, and name who can fix it? And does that need a paid AI?

### Projects

| Project | What it is | What it does well | Fits ServX? |
|---|---|---|---|
| [HolmesGPT](https://raw.githubusercontent.com/robusta-dev/holmesgpt/master/README.md) (Apache 2.0, [described by the CNCF](https://www.cncf.io/blog/2026/01/07/holmesgpt-agentic-troubleshooting-built-for-the-cloud-native-era/)) | An AI agent that investigates production incidents | Collects logs, metrics and runbooks by itself, then explains the root cause | The order of work, yes. It needs a paid language model for every incident |
| Sentry Seer | AI investigation inside Sentry. Not open source | Reads the code next to the error | Idea only |
| [Sentry suspect commits](https://docs.sentry.io/product/issues/suspect-commits/) | Names the most recent commit that touched the code in the stack trace, with its author and pull request | Turns "it broke" into "ask this person" | Yes, taken over |
| [Keep](https://github.com/keephq/keep) | Alert management | Removes duplicates, groups alerts that belong together, adds context | Yes: one failure is one incident, whoever reports it |
| [CIAUTOPSY](https://github.com/shashidhar-02/CIAUTOPSY) | Diagnoses failed pipelines with rules, on your own machine | Looks for the **first real error** instead of reading the end of the log. Same answer every time | Yes, the core idea |
| [CIFirstAid](https://github.com/zuhairhalawa/CIFirstAid) | Rules for failed pipelines | **Specific signatures outrank wrapper errors**: "package X is missing" beats "exit code 1" | Yes, the core idea |
| [ci-failure-analyzer](https://github.com/jassiyadav/ci-failure-analyzer) | AI analysis of pipeline logs | **Hides secrets before the log goes anywhere** | Yes, taken over |
| [misfire-ci](https://github.com/ericmhayes/misfire-ci) | "Know why the build misfired", advice only | Gives advice and changes nothing | Yes: Auto-Medic explains, it does not change code |

### What ServX did before

- It read hosting accounts every 5 minutes, and only when Redis was reachable at start.
- GitHub was not read at all. A failed pipeline, or a deployment of an account that was not connected, was never seen.
- Every error went to a paid AI. The account has no credit, so the answer was always the same fallback sentence, and that sentence was stored as if it were the diagnosis.
- The page was hidden until Vercel or Render was connected.
- An incident stayed open for ever, also after the next deployment worked.

### What was learned

1. **Rules come first, AI is an extra.** Build logs are written by a small number of programs (npm, TypeScript, Vite, Next.js, ESLint, Jest, Vitest, Playwright, Mocha, Node, Python, Go, Docker). Their messages are stable. A rule reads them in milliseconds, costs nothing, and cannot invent a cause.
2. **The order of the rules matters more than their number.** A log of a failed run holds many lines that look like errors. The most telling rule must win over the first match.
3. **Test runners need their own treatment.** Code under test prints errors on purpose. When a test fails, only the report of the runner counts. Leaving this out gave a wrong cause on the live server for a real Playwright run; see the [test report](./test-report.md#the-first-real-failure).
4. **A place in the code is worth more than a long explanation.** File, line, commit and author are what a developer opens first.
5. **An incident must end by itself.** Nobody closes incidents by hand for long. A later run that works, or a deleted branch, ends it.

### What was left out, and why

| Left out | Reason |
|---|---|
| Fixing the code automatically | Needs the right to write to the user's repositories. Nobody asked for that, and a wrong fix is worse than none |
| Metrics and traces (Prometheus, OpenTelemetry) | ServX has no agent on the user's servers |
| An AI for unknown logs | The last lines of the log are shown instead. Can be added when the OpenAI account has credit |

## 2. GitHub: what it allows, and what a check costs

### How soon can a failure be known?

| Way | Delay | Needs |
|---|---|---|
| Asking every 5 minutes | up to 5 minutes | nothing |
| Asking every 30 seconds | up to 30 seconds | few enough requests for the hourly limit |
| GitHub reports by itself ([webhooks of the app](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/using-webhooks-with-github-apps)) | about a second | the webhook switched on in the app's settings, and two events selected |

ServX does the second and is ready for the third.

### Asking often without hitting the limit

A user token has 5,000 requests an hour. Fifteen repositories, asked for deployments and runs every 30 seconds, would be 3,600 an hour, before any detail is read.

GitHub's own [advice](https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api) solves it: send the `ETag` of the last answer back as `If-None-Match`. If nothing changed, GitHub answers 304 and **does not count the request**. Only repositories where something happened cost anything.

### Permissions

A GitHub App has no rights of its own. Each part needs one ([table](https://docs.github.com/en/rest/authentication/permissions-required-for-github-apps)):

| Permission, read only | Used for |
|---|---|
| Metadata | list the repositories |
| Contents | find the file and the commit behind a failure |
| Actions | see failed pipelines and read their logs. [Logs](https://docs.github.com/en/rest/actions/workflow-jobs) come by a link that ends after one minute |
| Deployments | see failed deployments |
| Pull requests | name the branch of a failed preview |
| Checks | read notes on lines of code when a log is kept back |

Events for reports at once: `workflow_run` and `deployment_status`.

The address and the secret of the webhook can be set [by the app itself](https://docs.github.com/en/rest/apps/webhooks). Whether the webhook is switched on, and which events it sends, only its owner can set on GitHub's pages.

### Two facts that shaped the code

- Vercel writes its own deployment id (`dpl_…`) into the status it leaves at GitHub. So the same failure, seen at GitHub and at Vercel, can be recognised as one.
- GitHub keeps the logs of deployments made by other companies out: they stay at Vercel or Render. For those, the hosting account must be connected in ServX.

## 3. Exposure Analysis

### Projects

| Project | What it does | Taken over |
|---|---|---|
| [subfinder, dnsx, httpx, naabu](https://docs.projectdiscovery.io/opensource/) (ProjectDiscovery) | A chain: find names, resolve them, ask the web server, look for open ports. Drops names of domains that answer for everything | The chain, and the check for catch-all domains |
| [MDN HTTP Observatory](https://developer.mozilla.org/en-US/observatory/docs/tests_and_scoring) | Judges security headers, cookies, redirects, CORS | The judgement: not whether a header exists, but whether it protects |
| [checkdmarc](https://pypi.org/project/checkdmarc/4.5.1) | Reads SPF, DMARC and DNSSEC and says what is wrong | The rules |
| [can-i-take-over-xyz](https://github.com/EdOverflow/can-i-take-over-xyz) | A list of services whose abandoned names a stranger can claim | The fingerprints. [OWASP](https://owasp.org/www-project-web-security-testing-guide/latest/4-Web_Application_Security_Testing/02-Configuration_and_Deployment_Management_Testing/10-Test_for_Subdomain_Takeover) describes the test |
| [Shodan InternetDB](https://blog.shodan.io/introducing-the-internetdb-api/) | Open ports of any address, free, without a key | **Nothing: it may not be used to build commercial products** |

### What ServX did before

It tried 15 fixed names, asked only whether five headers exist, and showed "DNS" and "Cloud storage" as checked although nothing was.

### What was learned

- Certificate logs are the best free source of names: every certificate is published there.
- A scanner that connects to an address a stranger chose is itself a target. A domain can point to `127.0.0.1` or to a cloud's metadata address. Every connection must be checked at the moment it is made, not before.
- "Not checked" and "nothing found" are different answers. Showing the first as the second is the worst fault a scanner can have.

## 4. Finding secrets in code

For the separate Exposure-Analysis service, which reads the code of a repository.

| Project | Idea | Taken over |
|---|---|---|
| gitleaks | One pattern per provider, plus a list of things to ignore | Both |
| GitHub secret scanning | Owners publish the format of their keys, so a match is almost certain | The formats |
| [DefectDojo](https://defectdojo.com/integrations/semgrep) | A finding has a fingerprint, so it stays the same finding when lines move | One row per finding and repository |

**Learned by running it on ServX's own code:** many findings were made-up addresses in tests. A scanner that cries wolf is switched off, so values that open nothing are now left out: examples, addresses of the own machine, common passwords, keys that are public by design. A key in a provider's own format is still reported everywhere, also in tests.

## 5. Databases

| Project | Compared for | Result |
|---|---|---|
| [DbGate](https://github.com/dbgate/dbgate) | tables, sorting, filtering, many kinds of database | ServX had none of the three; now has all |
| [pgweb](https://github.com/sosedoff/pgweb) | a small browser for PostgreSQL | same scope for reading |
| [CloudBeaver](https://dbeaver.com/docs/cloudbeaver/SSH-Configuration/) | read-only connections, access through SSH | read-only is the rule in ServX. SSH tunnels are not built |
| Metabase | how a hosted service protects its own network from the addresses its users enter | its [public weakness of this kind](https://www.sentinelone.com/vulnerability-database/cve-2026-22805/) confirmed that the check is needed |
| [PostgREST](https://docs.postgrest.org/en/v12/references/api/openapi.html) | how Supabase lists tables | [Supabase closes this list](https://supabase.com/changelog/42949-breaking-change-removing-access-to-openapi-spec-via-the-anon-key) for the public key, so ServX asks for the secret key |

**Learned:** reading is not harmless. A view can call a function that writes. So everything runs in one read-only transaction, with a time limit.

## 6. Hosting & Servers

| Project | Compared for |
|---|---|
| [Coolify and Dokploy](https://coolify.io/compare/coolify-vs-dokploy) | what a page of services shows: state, deployments, build log, variables |
| [DeployBar](https://www.producthunt.com/products/deploybar/reviews) | one view over Vercel, Railway, Render, Fly.io and others |
| [Pulsos](https://docs.rs/crate/pulsos-cli/0.1.0/source/README.md) | the same in a terminal, with GitHub Actions |

**Learned:** the state of the last deployment belongs next to the state of the service. ServX showed "active" for a service whose deployment had failed. And a list must be read to its end: ServX read only the first page.

## 7. GitHub page

| Source | Compared for |
|---|---|
| [Gitdeck](https://github.com/debba/gitdeck) | repositories, issues, pull requests and pipelines of several accounts |
| [gh-dashboard](https://github.com/9opsec/gh-dashboard) | the same, with sign-in by device |
| [GitHub: installations](https://docs.github.com/en/rest/apps/installations) | which repositories an app may see |

**Learned:** the sign-in of a GitHub App ends after 8 hours, and its renewal key works once and ends after 6 months. ServX never renewed it, so every connection died the same day. Two requests that renew at the same time destroy the connection, so renewal must happen in one place.

## 8. Keeping the server awake

- [Render's free plan](https://render.com/docs/free) stops a web service after 15 minutes without a visit. The next visitor waits about a minute.
- It gives 750 hours a month to all free services together. One service awake all month uses up to 744. **A second free service on the same account would stop both.** This is why the two separate services are not deployed there.
- [Supabase Cron](https://supabase.com/docs/guides/cron/quickstart) can request an address on a schedule, inside the database that ServX has anyway.

## 9. Global Operations

### The maintenance switch

| Project | How it stays right when something is down |
|---|---|
| [Flagsmith](https://docs.flagsmith.com/best-practices/defensive-coding) | default values in the app, for when nothing answers |
| [LaunchDarkly](https://launchdarkly.com/docs/guides/sdk/resilience) | the last known values are kept in the browser |
| [Unleash](https://docs.getunleash.io/concepts/insights) | shows which apps asked for a switch, and when |

**Learned:** the dangerous fault is not "the switch is late". It is "an outage switches it". ServX answered "maintenance off" when its database was away, so a short outage reopened apps that were closed on purpose.

### Backups

[Databasus](https://github.com/databasus/databasus) (Apache 2.0) uses the database's own tools (`pg_dump`, `mysqldump`, `mongodump`) and stores the file wherever the user wants. ServX does the same. Databasement was looked at for the same purpose.
