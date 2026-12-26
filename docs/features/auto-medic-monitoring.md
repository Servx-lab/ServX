# Auto-Medic

Notices every failed deployment and pipeline, says what broke, where and in which commit, and ends the incident when it is fixed. Nobody has to open a page. It explains; it does not change code. From a failed deployment the owner can go [back to an earlier version](./rollback.md).

Research, plan and tests: [production-readiness](../production-readiness/README.md).

## What it watches

| Source | How often | Log |
|---|---|---|
| GitHub Actions of the connected GitHub account | every 30 seconds | yes |
| Deployments that others report at GitHub (Vercel, Netlify, …) | every 30 seconds | only when that hosting account is connected too |
| Connected Render, Vercel, Railway, DigitalOcean and Fly.io accounts | every minute, or every 5 minutes when the provider reports by itself | yes, except Fly.io |

At GitHub: the 15 repositories with the latest pushes, not older than 14 days. Runs that GitHub's own bots start are left out.

**Reports at once.** If the webhook of the ServX app on GitHub is switched on, with the events "Workflow run" and "Deployment status", GitHub reports a failure within about a second. The server sets the address and the secret of the webhook at every start. Without it, the round every 30 seconds finds the same.

## How it finds the cause

With rules (`diagnose.js`), not with AI: at once, free, and never invented.

1. Only the log of the step that failed is read, and of a long log the end.
2. If a test runner reports a failed test, that report counts and nothing else: code under test prints errors on purpose.
3. Otherwise all rules are tried, from the most telling ("package X is missing") to the vaguest ("exit code 1").
4. The file in the log is looked up in the repository. If several files fit, none is blamed.
5. The commit is read. If it did not touch the broken file, the last commit that did is shown as well.

If no rule fits, the page says so and shows the last lines of the log.

A log can arrive later than the failure: it is read up to three times.

## Telling the user

A short message on every open page of ServX, and in the channels the user connected: [alerts.md](./alerts.md).

## When an incident ends

- A later run of the same workflow or service, on the same branch, works.
- Its branch is deleted.
- The user closes it. It can be opened again.

## Rules the code keeps

- One failure is one incident, whoever reports it. The id is made from the account and the run.
- The owner is told once, and only about failures of the last 24 hours. The first check of an account finds older ones too; they are listed quietly.
- Failures that were fixed before anyone saw them are read later, one per round, so the history is complete.
- 30 incidents are kept for GitHub and 7 for each hosting account.
- Secrets are hidden (`redact.js`) before anything is stored.
- At GitHub's hourly limit, the user is paused for 5 minutes and the page says so. Answers that did not change do not count against the limit.

## Permissions of the app on GitHub

Read only: Metadata, Contents, Actions, Deployments, Pull requests, Checks. The page and the server's log at start name the ones that are missing:

```text
[Auto-Medic] GitHub app "ServX-LAB": missing permissions: none; missing events: workflow_run, deployment_status; instant reports: off (…)
```

`GitHub answered 404` in that line means that the webhook of the app is switched off.

## Adding a rule

1. Save the log of a real failure as `apps/api/__tests__/failures/<name>.txt`. (A folder named `logs` would be ignored by git.)
2. Add the right answer to `apps/api/__tests__/automedic-diagnose.test.ts` and see it fail.
3. Add the rule to `apps/api/src/domains/automedic/diagnose.js`, where it belongs in the order.
4. Copy the file to `src/services/diagnose.js` in Automedic-Pipeline and Exposure-Analysis.
