# Packages

Says for each watched repository which of its packages have a known hole, how serious it is, whether the package runs in the product or only while developing, and which version closes it. A new serious one goes to the channels under Settings → Alerts.

Page: **Packages** in the menu, under Security.

## What leaves ServX

**Nothing, until the user adds a repository.** Then the names and versions of its packages go to [OSV](https://osv.dev), Google's open database of known holes. This also holds for a private repository, and the page says so before the user adds one. Not sent: code, the name of the repository, who asks.

## Which files are read

ServX reads the lock files on the default branch through the user's GitHub connection. A lock file names the exact versions that get installed.

| Language | Files | Knows what is only for development | Knows what brings a package along |
|---|---|---|---|
| JavaScript | `package-lock.json`, `npm-shrinkwrap.json`, `yarn.lock` (1 and later), `pnpm-lock.yaml` (5 to 9), `bun.lock` | yes | yes (not for npm 6) |
| Python | `uv.lock` | yes | yes |
| | `poetry.lock`, `pdm.lock`, `pylock.toml`, `Pipfile.lock` | yes | no |
| | `requirements*.txt` | by its name: dev, test, lint, docs | no |
| Go | `go.mod` | no | says what is used directly |
| Rust | `Cargo.lock` | no | yes |
| Ruby | `Gemfile.lock`, `gems.locked` | no | yes |
| PHP | `composer.lock` | yes | no |
| Java, Kotlin | `gradle.lockfile` | yes | no |
| .NET | `packages.lock.json` | no | says what is used directly |
| Dart | `pubspec.lock` | what is used directly | says what is used directly |
| Elixir | `mix.lock` | no | no |

- Where a file does not tell, a package counts as part of the product: better one too many than one too few.
- Lock files inside `node_modules`, `vendor`, `third_party`, `fixtures` and `testdata` belong to somebody else or to a test, and are left out.
- Packages from a folder, a Git address or the repository itself have no published version and are left out.
- `yarn.lock` does not say what is for development, so the `package.json` files beside and below it are read too.
- At most 30 lock files of 15 MB each. What is not read is named on the page.

## What the page says

- **One line for each package**, the most serious first, with all its known holes below. Several databases describe the same hole; ServX counts it once.
- **The version that closes them**: the first one from the installed version on without any known hole. ServX asks OSV about that version too, as a newer version can have holes of its own. If nobody closed some of them yet, the page says how many stay open.
- **You use it yourself**, or **comes with** another package. In the second case raising that other package is often the way.
- **Only used in development** and **Hidden** are closed until opened. Hiding one hole does not hide the next one in the same package.
- **Malware** is not a mistake in a package: the package itself is an attack.

How serious a hole is comes from the report, as GitHub's reviewers rated it. Without a rating it is worked out from the CVSS 3 numbers in the report. Without those it says "not rated".

## When

| | |
|---|---|
| After adding a repository | at once, a few seconds |
| Every day | with everything OSV learned since |
| After a push | noticed within about 30 seconds. If no lock file changed, nothing is read or asked |
| "Check now" | reads and asks everything again |
| OSV or GitHub does not answer | what was found stays, the page says why, and it is tried again after 15 minutes. After an hour if the access is missing |

## What is told

| Told | Not told, only on the page |
|---|---|
| a critical or high hole in the product | medium, low and not rated ones |
| one that became critical or high later | holes in what is only used for development |
| malware, anywhere | what the first check finds: the user is on the page then. Malware is told even so |
| that the reported holes are closed | what the user hides |

Everything one check finds in one repository is one message. It names up to three packages with the version that closes them.

## How it works

`apps/api/src/domains/packages`

| File | Does |
|---|---|
| `lockfiles.ts` | reads the 16 kinds of files, and follows who brings a package along |
| `repository.ts` | finds the files at GitHub, and tells whether they changed |
| `osv.ts` | asks OSV, puts reports about the same hole together, finds the version to go to |
| `versions.ts` | compares versions the way each language does |
| `findings.ts` | decides what is new, what was known and what is worth a message |
| `watch.ts` | the round every 15 seconds: takes what is due, two repositories at a time |
| `events.ts` | gives a check the form alerts know |
| `service.ts`, `router.ts` | the [API](../api/domain-packages.md) for the page |

**Two servers** never check the same repository: `claim_package_watches` hands every due row to one of them. If that one stops in between, the row is due again after ten minutes.

**One check is stored whole or not at all.** `save_package_check` writes nothing when the user removed the repository or asked for a new check in between.

**A file that cannot be read closes nothing.** Its findings stay until it can be read again.

**Reports are read once.** OSV says when a report changed; until then ServX uses the one it has in memory.

## Safety

- Every repository and finding belongs to one user id and goes with the account. The tables are closed to the browser.
- A repository is read with the GitHub access of the user who added it, never with that of someone else. A repository shared by a teammate cannot be added.
- Names of packages do not go into the log of the server.
- At most 30 repositories per user.

## Known limits

- **A known hole is not always a danger.** ServX does not look at whether the product uses the part of the package that has it.
- **Without a lock file** the versions are not known. The page says so. Lines without an exact version in `requirements.txt` are counted and named.
- **Maven's `pom.xml`** is not read: its versions depend on other files on the internet. Nor are the binary `bun.lockb`, Swift, C and C++.
- **Only the default branch** is read.
- **More than about 100,000 files**: GitHub cuts the list. The page says that lock files can be missing.
- **ServX does not change anything.** A pull request that raises the version is an idea for later.

## Learned from

| Tool | What ServX does the same way |
|---|---|
| [OSV-Scanner](https://github.com/google/osv-scanner) | the files it reads, the database, one entry for reports about the same hole |
| [Dependabot](https://docs.github.com/en/code-security/concepts/supply-chain-security/dependabot-auto-triage-rules) | holes in development packages stay quiet, and are told when the package moves into the product |

## Tested

| Test | Result |
|---|---|
| 12 real projects with old packages, made with npm (6 and 11), Yarn (1 and 4), pnpm, Bun, uv, Poetry, Go, Cargo, Composer and Bundler, compared with OSV-Scanner | the same packages with holes and the same number of holes, up to 124 in a project. One difference on purpose: the news that a Rust package is no longer looked after is not shown as a hole |
| Every suggested version, asked about again | none has a known hole, except where nobody closed it yet, and there the page says so |
| 670 packages | read, asked and stored in about 4 seconds |
| First check | nothing told; malware told |
| A new serious hole the next day | told once, with the version that closes it; the day after not again |
| A push that removes the package; the package comes back | "closed" is told; told again |
| A push that leaves the lock file alone | noticed after 17 seconds, no file read, OSV not asked |
| OSV down; GitHub down; GitHub refuses; a broken lock file | said on the page, no finding lost |
| Three servers at once; removed during a check; a late answer | no repository twice, nothing left behind, nothing overwritten |
| Another user reads, checks, hides or removes | nothing shown, 404 |
| Page: add, search, hide and show, check, remove, link from an alert | works; dark, light, tablet and phone |
| Readers, versions, scores, messages | `apps/api/__tests__/packages.test.ts`, `apps/web/src/features/packages/groups.test.ts` |

GitHub was a copy with the same answers in these tests; OSV was the real one. The readers for pdm, Pipenv, Gradle, .NET, Dart and Elixir were tested with small samples and not with a file from a real project.
