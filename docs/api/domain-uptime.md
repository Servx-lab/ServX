# Domain: Uptime

**Route:** `/api/uptime` · **Location:** `apps/api/src/domains/uptime/` · **How it works:** [uptime.md](../features/uptime.md)

Every route needs a signed-in user and touches only that user's addresses. An address of someone else answers 404.

| Method | Path | Body | Answer |
|---|---|---|---|
| `GET` | `/` | | `{ monitors, events, limit }`: the addresses with 24 hours and 30 days, and the last 100 outages and warnings |
| `GET` | `/suggestions` | | `{ suggestions }`: addresses from hosting accounts and Exposure Analysis that are not watched |
| `POST` | `/` | `url`; optional `name`, `expectStatus` (200 to 599), `expectText` | `{ monitor }`. The first check starts at once |
| `PATCH` | `/:id` | any of `name`, `enabled`, `expectStatus`, `expectText` | `{ monitor }`. A new condition starts the checks afresh |
| `DELETE` | `/:id` | | `{ ok: true }`, with its history |

A monitor: `id`, `url`, `name`, `expectStatus`, `expectText`, `enabled`, `state` (`waiting`, `up`, `down`), `unsure`, `since`, `checkedAt`, `answerMs`, `status`, `reason`, `certExpires`, `hours`, `days`.

An event: `id`, `monitorId`, `name`, `kind` (`down`, `certificate`), `startedAt`, `endedAt`, `endedHow` (`fixed`, `stopped`), `reason`, `deployment`.
