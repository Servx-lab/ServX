# Domain: Alerts

**Route:** `/api/alerts` · **Location:** `apps/api/src/domains/alerts/` · **How it works:** [alerts.md](../features/alerts.md)

Every route needs a signed-in user and touches only that user's channels. A channel of someone else answers 404.

| Method | Path | Body | Answer |
|---|---|---|---|
| `GET` | `/` | | `{ channels }` |
| `POST` | `/` | `kind` (`slack`, `discord`, `telegram`, `webhook`), `url` or for Telegram `token` and optionally `chat`; optional `name`, `tellFixed`, `tellPreviews` | `{ channel }`, after a first message arrived there |
| `PATCH` | `/:id` | any of `name`, `enabled`, `tellFixed`, `tellPreviews` | `{ channel }` |
| `POST` | `/:id/test` | | `{ channel }`, or 422 with the reason |
| `DELETE` | `/:id` | | `{ ok: true }` |

A channel: `id`, `kind`, `name`, `hint`, `tellFixed`, `tellPreviews`, `enabled`, `error`, `lastSentAt`. The address is never sent back.

Up to 10 channels per user. The same address can be connected once.
