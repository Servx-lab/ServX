# Settings compare

Shows which environment variables are missing or different between two places: production and preview of one project, or a service on Vercel and one on Render. ServX only reads. It never writes a variable.

## Where it is

**Hosting & Servers** → **Env** on a service → **Compare**. The first place is that service. The second is already chosen when it is easy to guess: preview for a Vercel project, the same service in another environment on Railway, or a service whose name starts alike (`shop` and `shop-staging`). Any other service of your own accounts can be chosen, also at another provider.

## What it says

| | Means |
|---|---|
| **Missing in …** | the name is set in only one of the two |
| **Different** | both have it, with another value. Often meant: production and preview should not share a database |
| **Not known** | both have it, and the provider never shows the value of at least one |
| **Same** | hidden until "Show all" |

Some differences are slips and not meant. A line under the name says so:

- the value is empty in one place
- the values differ only in a space, a line break, quotes, or a slash at the end
- the other place has the same value under another name
- the variable is set for one branch only, not for all previews
- the value leads to `localhost`, which on a server is the server itself. This is shown for equal values too, but not for the development environment of Vercel

**Copy names missing in …** copies lines such as `STRIPE_KEY=`, to paste into the provider's form and fill in.

## Auto-Medic uses it

When a deployment stops because a variable is not set, the advice now also says where it is set: "`STRIPE_KEY` is set for preview, but not for production." If it is set nowhere in that project, the most alike eight services of the same account are asked. If it is set in the failed place by now, the advice is to deploy again.

## Safety

- Values are read with the user's own key, compared in the memory of the server, and then forgotten. The answer holds names and words such as "different", never a value. Nothing is stored or written to a log.
- Only the owner of an account can compare. For accounts that a team owner shares, the answer is 404, on either side.
- For Auto-Medic only names are read where the provider allows it.

## What each provider tells

| | Read | Not read |
|---|---|---|
| Vercel | variables of the project, those the team shares, environments of your own | values marked as sensitive; the names are known |
| Render | variables of the service and of its linked groups. The service wins over a group, the newest group over older ones | secret files |
| Railway | variables of the service, with references filled in | values of sealed ones; the names are known. Variables that Railway sets itself are left out and counted |
| DigitalOcean, Fly.io | nothing: ServX does not read variables there | |

If a key may not read groups, shared or sealed variables, a yellow line says that some may be missing from the list.

The **Variables** tab got the same: it now lists variables of Render groups and of Vercel teams too, with where they come from.

## Learned from

[Doppler](https://docs.doppler.com/docs/comparing-secrets) rebuilt its comparison in 2026: two columns of values side by side did not work for more than a few places. ServX therefore shows one row per name with one word, starts with what differs, and leaves equal ones out.

## How it works

| File | Does |
|---|---|
| `apps/api/src/domains/hosting/settings.ts` | `listPlaces`, `comparePlaces`, `compareSettings` (no network, easy to test), `whereItIsSet` for Auto-Medic |
| `apps/api/src/domains/hosting/providers/` | `variables()` of each provider, in the order in which they win |
| `apps/api/src/domains/automedic/investigate.ts` | `adviceFor` |
| `apps/web/src/features/hosting/components/SettingsCompare.tsx` | the tab |
| `apps/web/src/features/hosting/compareWords.ts` | every sentence, and the guess of the second place |

## Tested

- `settings-compare.test.ts`, `automedic.test.ts`, `compareWords.test.ts`
- The whole app in a browser against copies of the provider APIs built after their published specifications, with 428 places to choose from: dark, light and phone
- The Railway queries against Railway's published schema

Not tested: real accounts at the three providers with groups, shared or sealed variables.
