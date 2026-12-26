# Domain: Packages

**Route:** `/api/packages` · **Location:** `apps/api/src/domains/packages/` · **How it works:** [packages.md](../features/packages.md)

Every route needs a signed-in user and touches only that user's repositories. One of someone else answers 404.

| Method | Path | Body | Answer |
|---|---|---|---|
| `GET` | `/` | | `{ watches, limit }`: the repositories with everything that is open |
| `POST` | `/` | `repo` ("owner/name") | `{ watch }`. The first check starts at once. Needs the GitHub connection |
| `POST` | `/:id/check` | | `{ ok: true }`. Reads and asks everything again |
| `DELETE` | `/:id` | | `{ ok: true }`, with what was found |
| `PATCH` | `/findings/:id` | `hidden` (yes or no) | `{ ok: true }` |

A watch: `id`, `repo`, `private`, `checking`, `checkedAt`, `files` (`path`, `packages`, `unpinned`, `problem`), `error`, `findings`.

A finding: `id`, `ecosystem`, `package`, `report` (its id at osv.dev), `cve`, `summary`, `severity` (`critical`, `high`, `medium`, `low`, `unknown`), `malware`, `dev`, `installed` (`version`, `file`, `dev`, `direct`, `via`, `upgrade`, `left`), `foundAt`, `hidden`.
