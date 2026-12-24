# Design system: ServX

The console and the landing page are one product and look like it: pure white or pure black, neutral greys, one accent. The information comes first. Design, motion and 3D models stay out of its way.

The tokens are in `src/index.css`, the landing page's in `src/features/auth/landing/landing.css`, and Tailwind maps them in `tailwind.config.ts`. This file explains how to use them.

## Colour

| Token | Light | Dark | Use |
|---|---|---|---|
| `--background` | `#fff` | `#000` | The page. Never tinted |
| `--card`, `--popover` | white | 4%, 8% grey | Panels, menus, dialogs |
| `--foreground` | 4% grey | 96% grey | Text, main buttons |
| `--muted-foreground` | 36% grey | 66% grey | Second-level text, at least 4.5:1 |
| `--border`, `--line-strong` | 90%, 76% grey | 16%, 30% grey | Frames, table heads |
| `--input` | 57% grey | 42% grey | Edges of fields |
| `--brand`, `--ring` | deep teal | bright teal | What is active or focused |
| `--redline` | red | light red | Act now, failed, critical, high |
| `--hold` | amber | light amber | Pending, running, medium |
| `--approved` | green | light green | Healthy, connected, resolved |
| `--note` | blue | light blue | Information, low |

- **Greys have no hue.** A blue-grey page is what used to make the console look brighter than the landing page.
- **Teal marks the active thing only.** It is not a decoration, a link colour or a chart colour.
- **Red, amber, green and blue mean status.** Always pair them with a word.
- **The sidebar is black in both themes**, as is the bar on phones. `data-sheet="night"` puts the dark tokens on any element.
- Take colours from the tokens. Providers' own marks are the exception.

## Landing page

- A light section is `#fff` and a dark one is `#000`, edge to edge.
- Light and shadow stay under and around the model. No model may tint the whole page. The lockdown alarm glows behind its demo only.
- A model never takes more room than the words or the demo beside it. Sizes are in `SCENES` in `stage/engine.ts`.

## Type

Archivo Variable for words, set wide and heavy for titles. Martian Mono for ids, tags and figures. Page titles are 22px on phones and 28px above. Body text is 14px, and a paragraph stops at 70 characters.

## Layout

A 240px sidebar from `md` up, a 48px bar with a drawer below it. `PageLayout` gives every page a title strip closed by one hairline, and a body that owns its scroll. Order the body by what the reader must act on: the dashboard opens with what needs attention.

## Shape and depth

`--radius` is 8px. Panels, dialogs and buttons follow it. Sign-in forms and the landing page are rounder. Surfaces are flat with a 1px border. Only dialogs, menus and toasts cast a shadow.

Dashed frames mean empty or not checked yet. The 45-degree hatch tells chart series apart and marks work in progress. It is never decoration.

## Motion and models

- Page content fades in within 220 ms. Nobody waits for an animation to read.
- A page's title comes from its own direction, and its model has its own arrival. Both are listed in `components/layout/pageScenes.ts` and `components/PageModel.tsx`.
- One model per page, 88px, beside the title. It arrives, slows down and stops drawing after about five seconds. Pointing at it wakes it.
- No models on phones, on pages of forms and lists, or without WebGL 2.
- With reduced motion, models stand still and nothing moves.

## Components

- `Panel` for a titled region, `Status` with `toneFor()` for any state word.
- `EmptySheet` wherever data is missing. Say what will appear there and offer the next step. Never show a made-up number: an unknown figure is "–".
- `Figure` for numbers, which settle into place.
- Name things plainly: "Open findings", not "Findings schedule".

## Component sources

The app runs React 18, Tailwind 3 and shadcn/ui on Radix, with framer-motion and recharts. Library code is copied into `src/components/vendor/<library>/`, not installed: `motion/react` imports become `framer-motion` (the same API), React 19 APIs are replaced, and colours come from our own tokens (Arc UI's names are mapped to them as `--arc-*` in `src/index.css`). Each copied file names its source in its first line, and `apps/web/THIRD_PARTY_NOTICES.md` carries the MIT notices. Checked 2026-12-18:

| Source | Decision |
|---|---|
| Transitions.dev | Used. Menu dropdown timings on every Radix menu, popover and select: 250 ms open, 150 ms close, scale 0.97 in and 0.99 out, `cubic-bezier(0.22, 1, 0.36, 1)`, origin at the trigger. Toast open and close: rise 16 px with a 2 px blur and 0.97 scale, 350 ms in and 250 ms out (`animate-toast-in`, `animate-toast-out`). |
| Arc UI (MIT) | Used. Activity heatmap for GitHub commit activity; copy button for every copy action (env vars, CLI lines, key names, findings, reports); hold to confirm for Disconnect and Reset Connection, replacing browser `confirm()` dialogs. Its command palette is the model for the ⌘K menu. Corners follow `--radius`. |
| Fluid Functionalism (MIT) | Used. Its fluid hover: one fill glides between sidebar rows instead of each row lighting on its own. |
| EvilCharts (MIT) | Used. Its Recharts tooltip, rebuilt without its chart-config context: label, series rows with a hatched square or line, mono values, and the empty box that keeps the tooltip gliding from its last point. On every Recharts chart. Its chart components themselves need React 19. |
| beUI (MIT) | Used. Its status icon on the Attack Paths scan badge: the arc spins while the scan runs, then closes into a check or a cross. |
| Bencho (MIT) | Used. Its free "Context meter" block, bar style: the hosting health overview is one stacked bar of hatched parts instead of a donut. Point at a part or focus its tag and the rest fall back while the figure rolls from the total to that count. Its uptime bars would suit the hosting page, but they are a paid Pro block. |
| BoardUI (MIT) | Used. Its Social Button, cut to GitHub and Google in the outlined style: the providers' real marks (CC0, from SVG Logos) replace a line-icon octocat, with GitHub's mark painted in the current ink so it holds on every sheet. Its other free components are built on React Aria and Tailwind 4. |
| Devsloka UI (MIT) | Used. Its `use-online-status` hook drives the console's offline strip, so panels holding old data do not look current. Its components need React 19 and Tailwind 4. |
| ReUI (MIT) | Used. Its Scrollspy drives the landing's floating dock, wide screens only: it marks the section being read and moves focus to the section a link scrolls to. Its other components are built on Base UI, and the ones that would fit (stepper, timeline) would replace working UI. |
| Kobra | Not used. The free components are for personal use only, which a product cannot ship. |
| Koala UI | Not used. Paid, and built for AI chat products; ServX has no chat surface. |
| Liquid Glass UI | Not used. MIT, but it needs React 19 and Tailwind 4, its docs ask that the glass engine never be ported or simplified, and WebGL glass contradicts the flat surfaces of this system. |
| gluestack | Not used. React Native and Expo screens; this is a web app. |
| HorizonX, Velox Themes | Not used. Paid or copy-limited libraries of generic marketing sections. |
| Componova | Not used. No licence is stated, so its snippets cannot be shipped; every piece it offers already exists as a component here. |
