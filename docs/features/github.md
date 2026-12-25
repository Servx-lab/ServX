# GitHub

Shows the repositories of the connected GitHub account: figures, commit activity of the last 16 weeks, latest commits, contributors, languages, deployments and who has access. It only reads; access is changed on GitHub.

## Connection

Sign-in goes through Supabase with a **GitHub App** (client id `Iv…`). That decides how it behaves:

- Access tokens end after 8 hours and refresh tokens after 6 months. A refresh token works once.
- The scopes requested at sign-in have no effect. Private repositories are visible only where the app is installed, and with the permissions the app has. The page links to GitHub to choose them.

`apps/api/src/domains/github/token.ts` is the only place that reads or writes `github_vault`:

- `withGithub(uid, read)` runs a read with a working token and once more with a new one if GitHub answers 401. Use it for anything that talks to GitHub for a user.
- `getGithubToken(uid)` refreshes a token that ends within 5 minutes or whose end is unknown. Parallel requests share one refresh. When the refresh fails but the token may still work, the token is used.
- `saveGithubToken` asks GitHub whose token the browser handed over before storing it. The session keeps the token of the sign-in for up to an hour, so it can be from Google, already replaced, or disconnected.
- `removeGithubToken` deletes the row and ends the token at GitHub.

Refreshing needs `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` of the same app that Supabase uses. The log line `Refresh refused ... incorrect_client_credentials` means they differ: connections then end after 8 hours.

## Reading

- Lists are read page by page, up to 1,000 rows. The page says so when commits are left out.
- GitHub counts pull requests as issues, so the page subtracts them and shows both.
- A part GitHub keeps back (for example, the app lacks the permission) is listed in `refused` with the reason. The rest still shows.
- What GitHub refuses or fails to do becomes a sentence for the user (`toGithubError`), never an incident on the ServX server. `GITHUB_NOT_CONNECTED` (401) is the code that makes the page offer "Connect GitHub".

## Teams

A teammate sees the repositories the owner shares (`canAccessGithub` and `granularAllow.repoKeys`), read with the owner's connection and marked "shared with you". The list of people with access stays with the owner. `GET /api/github/repos` includes shared repositories only with `?shared=1`: other pages act on repositories and need the user's own.

## Linking an account with another email address

`linkGitHub` links the GitHub account to the signed-in user. Supabase allows that only with "Allow manual linking" switched on (Authentication settings). Without it the page falls back to a normal GitHub sign-in, which opens a separate ServX account when the email addresses differ.
