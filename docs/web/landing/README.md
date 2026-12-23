# Landing page documentation

Everything about the public page at `/`: how it was researched, designed, built and tested. The redesign dates from 23 December 2026.

## Start here

| You want to… | Read |
|---|---|
| Get a two-minute overview | [../auth/landing.md](../auth/landing.md) |
| Know what changed and why | [changes.md](./changes.md) |
| Edit the page | [page.md](./page.md) |
| Edit a console demo | [console-demos.md](./console-demos.md) |
| Edit or add a 3D model | [3d-models.md](./3d-models.md), then [3d-engine.md](./3d-engine.md) |
| [opening.md](./opening.md) | The ServX name turning into the server rack |

## All documents

| Document | Contents |
|---|---|
| **Research** | |
| [research.md](./research.md) | Every search, what it returned, how reliable it is and what it changed |
| [sources-and-inspiration.md](./sources-and-inspiration.md) | Links, what each inspired, licences |
| [design-decisions.md](./design-decisions.md) | Eleven choices, their alternatives and costs |
| **Implementation** | |
| [page.md](./page.md) | Structure, tones, layout, motion |
| [console-demos.md](./console-demos.md) | The seven demos and what changed in each |
| [3d-engine.md](./3d-engine.md) | Rendering, shaders, API, fallbacks |
| [3d-models.md](./3d-models.md) | Twelve models with measurements |
| **Record** | |
| [changes.md](./changes.md) | Added, replaced, removed, kept |
| [tech-stack.md](./tech-stack.md) | Libraries, versions, licences, browser support |
| [performance.md](./performance.md) | Sizes before and after, how to measure |
| [accessibility-and-testing.md](./accessibility-and-testing.md) | What was tested, results, open problems |

Descriptions of what each demo shows are in [docs/features/landing-page-showcases](../../features/landing-page-showcases/).

## Still open

1. Measure smoothness on real computers and phones.
2. Add a "Pause motion" control for the models.
3. Test in Firefox and Safari, and with a screen reader.
4. Decide about DEFCON levels in the Global Ops demo, which the console does not have.
