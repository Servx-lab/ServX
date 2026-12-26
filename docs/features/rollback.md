# Rollback

Puts an earlier version of a site or service online again, with one button. ServX never does this by itself.

## Where the button is

| Page | When |
|---|---|
| **Hosting & Servers** | on every service of Vercel, Render, Railway and DigitalOcean apps |
| **Auto-Medic Pipeline** | on a failed production deployment that is still open. If the failed one never went online, the window says so: visitors still see the good version |
| **Uptime** | on an outage that goes on, when a deployment went live on that address in the day before |

The window lists up to ten versions that worked, with time and commit. The last one before the version online now is already chosen; the same commit deployed twice is skipped. It says what will happen, and nothing changes before the second click. After that it shows how it goes until the version is online or has failed. The window can be closed meanwhile: a message says how it ended while the page is open.

A failure ends as "An earlier version was put online again.", also in the [alerts](./alerts.md).

## What each provider does

| | How | How far back | What comes back with it | The next push |
|---|---|---|---|---|
| Vercel | the address points to the old deployment, within seconds | free plan: the version right before; paid: any that was in production | the variables it was built with | **stays offline** until a newer version is put online. The same button does that |
| Render | starts the finished build again, one or two minutes | 5 builds on the free plan, 15 and 30 on paid ones; free web services 7 days | its variables, until the next normal deployment | replaces it. If automatic deployments are switched off, the window says so |
| Railway | starts the image again | as long as the plan keeps images | its variables | replaces it |
| DigitalOcean apps | deploys the version again | the latest 10 that worked | the settings of the app, with variables and sizes | replaces it. ServX asks DigitalOcean not to hold the app on the old version |
| Fly.io, droplets | not possible | | | Fly.io has no such call; a droplet is a whole server without versions |

A version the provider would refuse cannot be chosen, and the reason stands beside it. Render does not tell this beforehand, so there its answer is shown after the click.

## Known limits

- **The database is not changed.** If a later version changed its tables, the earlier version may not fit them any more.
- **The cause is still in the code.** Repair it before the next deployment.
- Only the owner of a hosting account can roll back. Teammates see the services and no button.
- The key needs the right to change: a DigitalOcean key with read access only can list versions but not start one.

## How it works

`apps/api/src/domains/hosting`

| File | Does |
|---|---|
| `rollback.ts` | whose account it is, which versions there are, one rollback at a time per service, a line in the live feed |
| `providers/*.ts`, part `rollback` | `versions`, `start` and `progress` in the words of each provider |

- The list is read again at the click, so nothing is started from an old page.
- `start` answers with a reference, and the page asks with it every 3 seconds. Nothing is stored at ServX: a page that is reloaded shows the state of the provider.
- Vercel is asked which deployment answers at the production address. The project itself still names the latest build after a rollback.
- Railway answers only "yes". ServX follows the first deployment that is newer than the last one before.

API: [domain-hosting.md](../api/domain-hosting.md). Page: `RollbackDialog.tsx`, `versions.ts`.

## Learned from

[Vercel](https://vercel.com/docs/instant-rollback) · [Render](https://render.com/docs/rollbacks), [its API](https://api-docs.render.com/reference/rollback-deploy) · [Railway](https://docs.railway.com/guides/deployment-actions) · [DigitalOcean](https://docs.digitalocean.com/products/app-platform/how-to/manage-deployments/)

## Tested

With stand-ins for the four companies that answer by their published specifications and change their versions as time passes. Railway's queries are checked against its published schema. Reading was also done at the real Vercel and Render. **No version of a real site was changed.**

| Test | Result |
|---|---|
| Back, and forward again, at all four | the chosen version is online; Vercel's hold is said and ends |
| A version that does not start | failed, with the reason; the one before stays online |
| Two clicks at the same moment | one rollback |
| The version online now, an unknown one, one the plan excludes | refused with the reason, nothing sent |
| Another user, signed out, a wrong account | 404 or 401, no provider is asked |
| Hosting, failure and outage pages: choose, close meanwhile, fail, choose another | works; dark, light and phone |
| The failure after a rollback | ends as "An earlier version was put online again." |
| Rules | `apps/api/__tests__/rollback.test.ts`, `apps/web/src/features/hosting/versions.test.ts` |
