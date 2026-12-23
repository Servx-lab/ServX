# What changed on the landing page

**Date:** 23 December 2026

## Before

Three versions matter.

| Version | Period | What it was |
|---|---|---|
| Showcase page | June – 18 December 2026 | White page, seven animated console demos, 3D in Spline and three.js |
| Engineering drawing set | From 18 December 2026 (`2bcf71a`) | Blueprint theme with an interactive schematic. Demos and 3D removed. |
| This version | 23 December 2026 | Demos restored, new 3D engine and models, new page around them |

Commit `2bcf71a` removed from the landing page:

- all seven demos and their 3D scenes
- three Spline files and one `.glb` model from `public/3D-model`
- the packages `three`, `@react-three/fiber`, `@react-three/drei`, `@splinetool/react-spline` and `@splinetool/runtime`

## Problems this version set out to fix

| Problem | Cause | Now |
|---|---|---|
| The demos were missing | Deleted in `2bcf71a` | Restored from Git |
| 3D appeared late | Spline runtime and scene files had to download first | Models are built from 12.6 KB of code |
| 3D could fail completely | HDR image, decoder and runtime parts came from other servers | No request leaves the site for 3D |
| Models and demos got out of step | Simulated key presses | Both read the same state |
| Several canvases at once | One per model | One canvas |
| Demos cramped on phones | Layouts reflowed | Fixed drawing size, view follows the cursor |
| Movement could not be stopped | No control | Pause on every demo |

## Files

### Added

| File | Purpose |
|---|---|
| `stage/models.ts`, `shaders.ts`, `engine.ts`, `Stage.tsx` | 3D engine and models |
| `showcases/*.tsx`, `showcases/demo.ts` | The seven demos and their helpers |
| `DemoFrame.tsx` | Frame around every demo |
| `Hero.tsx`, `Scenes.tsx`, `Access.tsx`, `Closing.tsx` | Page sections |
| `Dock.tsx`, `parts.tsx`, `landing.css` | Navigation, shared parts, colours |

### Replaced

`Landing.tsx` now only puts the parts together.

### Removed

| File | Why |
|---|---|
| `landing/Schematic.tsx` | The hero drawing of the blueprint version. The rack takes over its switch. |
| `landing/Drawings.tsx` | Its section drawings. The demos show the real screens. |
| `landing/RevisionCloud.tsx` | Decoration used only by those drawings |

They remain in Git history: `git show cfbf980:apps/web/src/features/auth/landing/Schematic.tsx`.

### Not touched

- Every console page, `DashboardLayout` and the shared components
- `/auth` and `SignUpBlock.tsx`
- `package.json`: nothing was added or removed
- The API, worker, SDK and CLI

## Kept from each earlier version

| From the showcase page | From the drawing set |
|---|---|
| All seven demos | Archivo and Martian Mono |
| Auto-Medic's failing and healing solid | The switch that visibly cuts a system off |
| Shattering cube, puzzle cube | The source and licence section |
| Floating rail of sections | The shared sign-up form |
| Red lockdown | Accurate, checked product claims |

## Changes to the demos' content

- A real name and email address in the mock Render profile were replaced with invented ones.
- Two sample keys that looked real were replaced with plainly fake ones.
- Avatars from an external service became initials.
- Section headings moved from inside the demos to the page.

The full list is in [console-demos.md](./console-demos.md).

> The two sample keys have been in this public repository since July 2026. If either was ever a working key, replacing it here is not enough: revoke it with its provider.

## Going back

The page is self-contained. To return to the drawing-set version, revert the pull request that added it. No data, settings or packages depend on it.

## Still open

- Measure the frame rate on real computers and phones.
- Decide what to do about DEFCON levels in the Global Ops demo, which the console does not have.
- Add a page control that also stops the models' idle movement. See [accessibility-and-testing.md](./accessibility-and-testing.md).
