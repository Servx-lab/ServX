# Alerts

Tells the user in Slack, Discord, Telegram or at an address of their own that a deployment or pipeline failed, an [address is down](./uptime.md), a [package has a new serious hole](./packages.md) or a [backup failed](./backups.md), with the cause, and when it is in order again. No page has to be open.

Set up under Settings → Alerts. The failures come from [Auto-Medic](./auto-medic-monitoring.md).

## What is told

| | |
|---|---|
| **A failure** | what failed, the cause, file and line, commit and author, branch, a link to the incident |
| **An address is down** | why, and the commit that went live before. Also: its certificate ends soon |
| **A package has a new serious hole** | which package of which repository, what is wrong, and the version that closes it. One message per check |
| **A backup failed or is not right** | which database, and why. A planned one only after the third try |
| **It works again** | for how long it was broken, and the commit that fixed it, or that an earlier version was put online again. Can be switched off per channel |
| **Previews and other branches** | only when switched on for the channel |

**What is not told**

- Failures from before the channel was connected or switched on, and failures older than 24 hours.
- A failure that was fixed before it could be told.
- The same commit failing again while it is still broken, by hand or on a schedule. The next commit that fails is told.
- That an incident was closed by the user, or because its branch was deleted.

## When

- As soon as the cause is known, usually within a second or two of Auto-Medic noticing. Without a cause after 30 seconds, it is told without one.
- What happens within a minute after a message is collected into the next one. So a channel gets at most one message about failures and one about fixes per minute, however much breaks.
- One message names up to five failures, and says how many more there are.

## How it works

`apps/api/src/domains/alerts`

| File | Does |
|---|---|
| `plan.ts` | decides what a channel has to be told now, from what is stored |
| `deliver.ts` | takes the messages, sends them, notes the result |
| `message.ts` | the text, in the form of each service |
| `channels.ts` | checks what the user enters, and talks to the services |
| `service.ts`, `router.ts` | the [API](../api/domain-alerts.md) for the page |

`alertUser()` runs when a cause is found and when an incident ends. `alertEveryone()` runs every 15 seconds for everything else.

**Nothing is lost.** What to tell is worked out from the stored incidents and not from events. A restart, a deployment or a lost connection only delays it.

**Nothing is told twice.** Before sending, a server writes a row to `alert_messages`. Its key is the channel and the run, so of two servers only one gets it. If a server stops in the second between sending and noting it, the message is sent once more after a minute: rather twice than never.

**A deployment that GitHub and the hosting account both report** is one run, so it is told once.

**Links** lead to the first public address in `FRONTEND_URL`. Local addresses in that list are only for CORS.

## When a message does not arrive

| Answer | What happens |
|---|---|
| No answer, or a fault of the service | tried again after 1, 5, 15 and 60 minutes, then given up. The page shows why |
| "Too many requests" | waits as long as the service asks |
| The address or bot is gone (401, 403, 404, 410) | the channel is switched off, and the page says what to do. For an own address only 410 counts |
| The message is refused (400) | given up, and shown on the page |

Switching a channel on again starts afresh: what happened meanwhile is not told afterwards.

## Safety

- The address of a channel lets anyone write there. It is stored encrypted, and the page only gets its last four characters (own address: its host).
- Slack, Discord and Telegram addresses must belong to those services. An own address must be `https`, on the public internet (checked when the connection is made), with a valid certificate. Redirects are not followed.
- A commit message cannot call everyone in a channel, or add links: every text is escaped for each service.
- Keys in logs are hidden before an incident is stored, so they cannot reach a message.
- Every channel and message belongs to one user id, and goes with the account.

## An own address

ServX sends JSON by `POST`. `text` is the message as a person reads it, which Mattermost shows as it is.

```json
{
  "event": "failed",
  "title": "shop › Tests failed",
  "text": "🔴 shop › Tests failed\n…",
  "url": "https://servx.vercel.app/auto-medic?deploymentId=…",
  "sentAt": "2026-12-26T14:33:27.141Z",
  "incidents": [
    {
      "id": "DEP-…",
      "name": "shop › Tests",
      "source": "GitHub",
      "branch": "main",
      "cause": "Package \"left-pad\" is missing.",
      "place": { "text": "src/cart.ts:4", "url": "https://github.com/…" },
      "commit": { "sha": "…", "message": "…", "author": "…", "url": "…" },
      "failedAt": "2026-12-26T14:33:27.016Z",
      "url": "https://servx.vercel.app/auto-medic?deploymentId=…"
    }
  ],
  "more": 0
}
```

`event` is `failed`, `fixed` (with `brokenFor` and `fixedAt` instead of the cause) or `test`. Messages are not signed; put a secret of your own into the address to recognise ServX.

## Tested

| Test | Result |
|---|---|
| A failed run in the full local copy, four channels connected in the browser | in all four 0.1 seconds after the report of GitHub |
| Nothing is repeated in the following rounds; the fix is told | one message, 71 seconds after the first (collected for a minute) |
| Slack down during three failures, the server killed, Slack back | one message with all three after the restart |
| Two servers at the same time, six checks at once | one message |
| Address deleted at Slack | channel switched off, reason on the page |
| Another user reads, changes, tests or deletes the channel | 404 each time, nothing sent |
| Account deleted | its channels are gone |
| Rules, texts, limits, refused addresses | `apps/api/__tests__/alerts.test.ts`, 41 tests |

Slack, Discord and Telegram were stand-ins on the test machine that answer as their documents describe. **The real services have not received a message yet**: that needs a real channel.
