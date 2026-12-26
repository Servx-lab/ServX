# Uptime

Says for each address of the user whether it is up, how fast it answers and when its certificate ends. An outage goes to the channels under Settings → Alerts, with the deployment that went live before it.

Page: **Uptime** in the menu. Addresses from the connected hosting accounts and from Exposure Analysis are offered there, and any other public address can be typed in.

## What counts as working

ServX asks for the page the way a visitor would and follows up to 5 redirects.

| Counts as down | |
|---|---|
| No answer | the name is not found, no connection, or nothing within 10 seconds |
| A wrong status | anything but 200 to 399, or but the status the user expects |
| A missing text | when the user named a text that has to be on the page |
| A bad certificate | ended, not valid yet, for another name, or signed by nobody browsers trust |

A certificate with a missing link in its chain counts as working: most browsers find the link themselves.

## When

| | |
|---|---|
| A check | about once a minute |
| Something new | looked at again 20 to 30 seconds later. Two checks in a row decide, for "down" and for "up again" |
| So an outage is told | within two minutes, usually after one |
| Start of an outage | the first check that failed |
| Certificate | a warning 14, 7 and 1 days before the end. One made for a few days only is warned about in its last third |

**When ServX itself is offline**, nothing is counted. If a connection fails, it first asks two well-known addresses. If neither answers, the checks of that round are thrown away.

**When ServX was not running**, there are no checks for that time. The page shows a gap and not an outage.

## The numbers

- Checks are added up per hour, not stored one by one: 24 rows a day for each address.
- The percentage is the share of checks that worked in 30 days, rounded down. One failure is never shown as 100%.
- The answer time is until the answer begins, with redirects, from where the ServX server stands.
- Days begin at midnight UTC.
- Hours are kept for 31 days, ended outages for 90.

## How it works

`apps/api/src/domains/uptime`

| File | Does |
|---|---|
| `check.ts` | looks at one address and says in plain words what is wrong |
| `judge.ts` | decides what one check means, given what was known before |
| `watch.ts` | the round every 10 seconds: takes what is due, checks 25 at a time, stores, tells |
| `events.ts` | gives outages the form alerts know, so [alerts](./alerts.md) sends them like any failure |
| `service.ts`, `router.ts` | the [API](../api/domain-uptime.md) for the page |

**Two servers** never check the same address: `claim_monitors` hands every due row to one of them. If that one stops in between, the row is due again after two minutes.

**One check is stored whole or not at all.** `save_monitor_check` writes the state, the hour and the outage together. It writes nothing when the user paused, changed or removed the address during the check.

**The deployment before an outage** is the last one that went live on the same address in the 24 hours before.

## Safety

- Only addresses on the public internet. That is checked when the connection is made, also after each redirect, so a name cannot lead into ServX's own network.
- Addresses with a name and password in them are refused. An address is stored as it is: do not put a key into it.
- At most 20 addresses per user.
- Every address, hour and outage belongs to one user id and goes with the account.

## Known limits

- **One place.** ServX looks from where its server stands. A site that is only unreachable from elsewhere looks fine.
- **Sites that turn robots away** can answer 403 to ServX and 200 to people. The page says so. Expect status 403, or let `ServX-Uptime` through.
- **ServX on a free server** can fall asleep, and then nothing is checked. The keep-awake job in Supabase prevents that.

## Learned from

| Tool | What ServX does the same way |
|---|---|
| [Uptime Kuma](https://github.com/louislam/uptime-kuma) | a first failure is only "pending" and is looked at again sooner; one message per certificate step |
| [Gatus](https://github.com/TwiN/gatus) | a check every 60 seconds, 10 seconds to answer, conditions beyond "it answers", several checks in a row before a change, and no checking while the checker itself is offline |

## Tested

| Test | Result |
|---|---|
| 16 sites with different faults: errors, slow, no name, endless redirects, bad certificates, redirect into a private network | each one recognised and named |
| One lost answer | nobody is told |
| An outage | noticed at the first check, sure 30 seconds later, told once in each channel with the commit that went live before |
| It is back | told once, with how long it was down |
| ServX offline | nothing counted |
| Paused during a check; paused while down | the check is dropped; the outage ends as "stopped", without "up again" |
| Four servers at once, 40 addresses | no address twice |
| Another user reads, changes or removes an address | nothing shown, 404 |
| Private and local addresses in 11 spellings | refused |
| Page: add, change, pause, remove, one-click suggestion, link from an alert | works; dark, light and phone |
| Rules, texts, addresses | `apps/api/__tests__/uptime.test.ts`, `apps/web/src/features/uptime/history.test.ts` |
