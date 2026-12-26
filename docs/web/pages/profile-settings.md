# Profile settings

**Route:** `/settings`  
**File:** `apps/web/src/pages/ProfileSettings.tsx`

`?tab=profile`, `integrations`, `alerts` or `security` opens a tab.

| Tab | What it does | API |
|---|---|---|
| Profile Details | name, headline, bio, location, links, picture | Supabase `auth.updateUser`; the picture through the API |
| | email change | Supabase `auth.updateUser({ email })`, which sends its own confirmation links |
| Integrations | adds and deletes the user's own provider keys. Accounts a team owner shares are not listed | `GET /api/connections`, `POST` and `DELETE /api/connections/hosting/:provider` |
| Alerts | connects Slack, Discord, Telegram or an own address, and chooses what is told there | [domain-alerts.md](../../api/domain-alerts.md) |
| Security & Devices | lists and removes devices, approves new ones, chooses the main one. Says so when approval is paused | [domain-devices.md](../../api/domain-devices.md) |

See also [api/domain-profile.md](../../api/domain-profile.md).
