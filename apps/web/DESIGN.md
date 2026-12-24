---
name: ServX
description: One console for a production stack, in the same night and day world as the landing page.
---

# Design system: ServX

The console, the sign-in screens and the landing page look like one product. Night is a pure black ground with raised near-black panels. Day is a cool grey-blue ground lit from one side, with pale panels. One accent, cyan, marks what is selected, switched on or linked. A dark dock on the left carries the navigation in both themes.

Exact values live in `src/index.css` as CSS variables and reach components through `tailwind.config.ts`. This file says what each is for; if the two disagree, the code is right. The landing page keeps its own matching variables in `src/features/auth/landing/landing.css`.

## Colour

| Token | Use |
|---|---|
| `background`, `card`, `popover` | Ground, panels, and things that float over the page |
| `secondary`, `muted`, `accent` | Quiet fills: icon tiles, inner boxes, hover and the current row |
| `foreground`, `muted-foreground` | Text and secondary text |
| `primary` | The main button: near-white on night, near-black on day |
| `brand` | The one accent: active tab, current page, checked switch, links, counts in charts |
| `border`, `input` | Panel edges; field and button edges (at least 3:1) |
| `redline` | Critical, failed, destructive |
| `high` | High severity, so it never reads as critical |
| `hold`, `hold-mark` | Pending, medium, partial. `hold` is for words, `hold-mark` for bars and dots |
| `approved` | Healthy, connected, live |
| `note` | Low severity and information |

Rules:

- State colours only ever carry a state, and always come with a word. Never colour alone.
- A chart that shows a plain count uses `brand`. A chart that splits by state uses the state colours, with labels.
- No raw Tailwind colours or hex values in components. Provider marks and the dock's fixed dark ground are the exceptions.

## Type

- **Archivo**, set wide and heavy, for page titles (`.display`) and large numbers (`.figure`).
- **Archivo** at normal width for everything else. Small labels use `.label`: 13px, sentence case.
- **Martian Mono** only for things a person copies or compares character by character: ids, addresses, file paths, code and logs.
- No all-caps labels. API words such as `CRITICAL` go through `sentence()`.

## Layout

- **Dock** (`components/Sidebar.tsx`): always dark, 64px wide with a 32px radius. It opens to 264px on hover or keyboard focus and can be pinned open. The current page is a cyan pill. There is no search bar in it; Ctrl/⌘ K still opens the jump-to menu.
- **Phone:** the dock becomes a bar at the bottom with four pages and a menu button.
- **Page** (`components/layout/PageLayout.tsx`): a large title, one line of description, actions on the right, then panels with a 20px gap.
- **Dashboard** (`pages/Index.tsx`): one sentence that says how things are, next to the landing page's 3D rack holding the user's own systems (`components/SystemRack.tsx`). A failing system comes first and is pulled out of the rack. The rack stands still, and screen readers get the same facts as text.

## Shape and depth

- Panels and dialogs have a 24px radius, inner boxes 16px, fields 12px. Buttons, tabs, tags and switches are pills.
- Panels have a 1px edge and no shadow. `shadow-float` is only for what floats: menus, dialogs, toasts and the dock.
- Inside panels, rows are split by a single line. Avoid boxes inside boxes.

## Shared parts

All in `src/components/kit.tsx`:

| Part | Use |
|---|---|
| `Panel` | Every block on a page. `flush` removes the padding for tables and lists |
| `Status` with `toneFor()` | Every state word |
| `EmptyState` | Whenever there is no data, with the next step as a button |
| `IconTile` | An icon that leads a panel or a row |
| `Figure` | A large number that settles into place |
| `FieldLabel`, `KeyRows` | Labels, and key and value lists |

`.row` in `index.css` is the one style for a list you pick from. `data-current="true"` marks the picked row.

## Honest data

Numbers come only from the user's own data. A missing value shows as "–", an area that was never scanned says "Not checked", and an empty page says what to do next. Example data appears only on the landing page, labelled as an example.

## Motion

Short and only for a change: 150ms for hover, 200 to 300ms for things that open, with `cubic-bezier(0.16, 1, 0.3, 1)`. `prefers-reduced-motion` turns it off.

## Access

WCAG 2.2 AA. Text is at least 4.5:1, marks and field edges at least 3:1. Everything works by keyboard with a visible focus ring, and touch targets are at least 24px, 40px where there is room.

## Component sources

The app runs React 18, Tailwind 3 and shadcn/ui on Radix, with framer-motion and recharts. Library code is copied into `src/components/vendor/<library>/`, not installed: `motion/react` imports become `framer-motion` (the same API), React 19 APIs are replaced, and colours come from the ServX tokens (Arc UI's names are mapped to them as `--arc-*` in `src/index.css`). Each copied file names its source in its first line, and `apps/web/THIRD_PARTY_NOTICES.md` carries the MIT notices. Checked 2026-12-18:

| Source | Decision |
|---|---|
| Transitions.dev | Used. Menu dropdown timings on every Radix menu, popover and select: 250 ms open, 150 ms close, scale 0.97 in and 0.99 out, `cubic-bezier(0.22, 1, 0.36, 1)`, origin at the trigger. Toast open and close: rise 16 px with a 2 px blur and 0.97 scale, 350 ms in and 250 ms out (`animate-toast-in`, `animate-toast-out`). |
| Arc UI (MIT) | Used. Activity heatmap for GitHub commit activity; copy button for every copy action (env vars, CLI lines, key names, findings, reports); hold to confirm for Disconnect and Reset Connection, replacing browser `confirm()` dialogs. Its command palette is the model for the ⌘K menu. |
| Fluid Functionalism (MIT) | Used. Its fluid hover: one fill glides between rows instead of each row lighting on its own. |
| EvilCharts (MIT) | Used. Its Recharts tooltip, rebuilt without its chart-config context: label, series rows with a dot or line, plain values, and the empty box that keeps the tooltip gliding from its last point. On every Recharts chart. Its chart components themselves need React 19. |
| beUI (MIT) | Used. Its status icon on the Attack Paths scan badge: the arc spins while the scan runs, then closes into a check or a cross. |
| Bencho (MIT) | Used. Its free "Context meter" block, bar style: the hosting health overview is one stacked bar of solid parts instead of a donut. Point at a part or focus its tag and the rest fall back while the figure rolls from the total to that count. Its uptime bars would suit the hosting page, but they are a paid Pro block. |
| BoardUI (MIT) | Used. Its Social Button, cut to GitHub and Google in the outlined style: the providers' real marks (CC0, from SVG Logos) replace a line-icon octocat, with GitHub's mark painted in the current ink so it holds on light and dark. Its other free components are built on React Aria and Tailwind 4. |
| Devsloka UI (MIT) | Used. Its `use-online-status` hook drives the console's offline strip, so panels holding old data do not look current. Its components need React 19 and Tailwind 4. |
| ReUI (MIT) | Used. Its Scrollspy drives the landing's floating dock, wide screens only: it marks the section being read and moves focus to the section a link scrolls to. Its other components are built on Base UI, and the ones that would fit (stepper, timeline) would replace working UI. |
| Kobra | Not used. The free components are for personal use only, which a product cannot ship. |
| Koala UI | Not used. Paid, and built for AI chat products; ServX has no chat surface. |
| Liquid Glass UI | Not used. MIT, but it needs React 19 and Tailwind 4, its docs ask that the glass engine never be ported or simplified, and WebGL glass goes against the plain, solid surfaces of this system. |
| gluestack | Not used. React Native and Expo screens; this is a web app. |
| HorizonX, Velox Themes | Not used. Paid or copy-limited libraries of generic marketing sections. |
| Componova | Not used. No licence is stated, so its snippets cannot be shipped; every piece it offers already exists as a component here. |
