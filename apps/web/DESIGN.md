---
name: ServX
description: One console for a production stack, drawn as an engineering drawing set.
colors:
  ink: "hsl(214 70% 15%)"
  drafting-film: "hsl(214 33% 96%)"
  sheet-white: "hsl(216 45% 99%)"
  film-tint: "hsl(214 30% 91%)"
  film-hover: "hsl(214 34% 90%)"
  graphite: "hsl(214 26% 36%)"
  hairline: "hsl(214 26% 81%)"
  field-rule: "hsl(214 24% 74%)"
  line-strong: "hsl(214 24% 58%)"
  redline: "hsl(4 70% 42%)"
  hold: "hsl(36 96% 28%)"
  hold-mark: "hsl(36 96% 36%)"
  approved: "hsl(152 66% 26%)"
  note: "hsl(221 68% 45%)"
  highlighter: "hsl(52 96% 52%)"
  index-rail: "hsl(0 0% 0%)"
  night-ground: "hsl(220 4% 17%)"
  night-sheet: "hsl(220 4% 21%)"
  night-ink: "hsl(210 20% 96%)"
  night-graphite: "hsl(215 8% 78%)"
  night-hairline: "hsl(220 4% 35%)"
  night-redline: "hsl(5 94% 76%)"
  night-hold: "hsl(39 88% 60%)"
  night-approved: "hsl(151 50% 57%)"
  night-note: "hsl(214 96% 75%)"
  cyanotype-ground: "hsl(213 72% 25%)"
  cyanotype-sheet: "hsl(213 66% 29%)"
  cyanotype-linework: "hsl(210 70% 97%)"
  cyanotype-graphite: "hsl(211 55% 84%)"
  cyanotype-rule: "hsl(212 52% 46%)"
  cyanotype-redline: "hsl(5 100% 78%)"
typography:
  display:
    fontFamily: "\"Archivo Variable\", Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(2.5rem, 5.6vw, 5.75rem)"
    fontWeight: 900
    lineHeight: 0.92
    letterSpacing: "-0.025em"
    fontVariation: "\"wdth\" 116"
  headline:
    fontFamily: "\"Archivo Variable\", Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(2rem, 4.2vw, 3.5rem)"
    fontWeight: 800
    lineHeight: 0.98
    letterSpacing: "-0.02em"
    fontVariation: "\"wdth\" 118"
  title:
    fontFamily: "\"Archivo Variable\", Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "26px"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-0.02em"
    fontVariation: "\"wdth\" 108"
  title-panel:
    fontFamily: "\"Archivo Variable\", Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.01em"
  body:
    fontFamily: "\"Archivo Variable\", Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.43
    fontFeature: "\"ss01\", \"cv11\""
  body-lead:
    fontFamily: "\"Archivo Variable\", Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.625
  label:
    fontFamily: "\"Martian Mono Variable\", ui-monospace, SFMono-Regular, Menlo, monospace"
    fontSize: "11px"
    fontWeight: 500
    lineHeight: 1.45
    letterSpacing: "0.08em"
    fontVariation: "\"wdth\" 87.5"
  tag:
    fontFamily: "\"Martian Mono Variable\", ui-monospace, SFMono-Regular, Menlo, monospace"
    fontSize: "10.5px"
    fontWeight: 500
    lineHeight: 1.52
    letterSpacing: "0.06em"
    fontVariation: "\"wdth\" 87.5"
  data:
    fontFamily: "\"Martian Mono Variable\", ui-monospace, SFMono-Regular, Menlo, monospace"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.5
rounded:
  sm: "2px"
  md: "2px"
  lg: "4px"
  callout: "9999px"
spacing:
  grid-fine: "24px"
  grid-major: "120px"
  panel: "16px"
  card: "20px"
  page-x-mobile: "20px"
  page-x: "32px"
  section-y-mobile: "80px"
  section-y: "112px"
  double-rule-gap: "4px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.drafting-film}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "40px"
    typography: "{typography.body}"
  button-outline:
    backgroundColor: "{colors.sheet-white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "40px"
  button-outline-hover:
    backgroundColor: "{colors.film-hover}"
  button-secondary:
    backgroundColor: "{colors.film-tint}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    height: "40px"
  button-destructive:
    backgroundColor: "{colors.redline}"
    textColor: "{colors.sheet-white}"
    rounded: "{rounded.md}"
    height: "40px"
  status-redline:
    textColor: "{colors.redline}"
    typography: "{typography.tag}"
    rounded: "{rounded.sm}"
    padding: "2px 6px"
  status-hold:
    textColor: "{colors.hold}"
    typography: "{typography.tag}"
    rounded: "{rounded.sm}"
    padding: "2px 6px"
  status-approved:
    textColor: "{colors.approved}"
    typography: "{typography.tag}"
    rounded: "{rounded.sm}"
    padding: "2px 6px"
  status-note:
    textColor: "{colors.note}"
    typography: "{typography.tag}"
    rounded: "{rounded.sm}"
    padding: "2px 6px"
  input:
    backgroundColor: "{colors.sheet-white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
    height: "40px"
  panel:
    backgroundColor: "{colors.sheet-white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "{spacing.panel}"
  nav-item:
    textColor: "{colors.graphite}"
    rounded: "{rounded.sm}"
    padding: "0 10px"
    height: "36px"
  nav-item-active:
    backgroundColor: "{colors.sheet-white}"
    textColor: "{colors.ink}"
  table-header:
    textColor: "{colors.graphite}"
    typography: "{typography.tag}"
    height: "40px"
    padding: "0 12px"
---

# Design System: ServX

## Overview

**Creative North Star: "The Engineering Drawing Set"**

ServX draws a production stack the way an engineer draws a plant: every system on one sheet, ruled, numbered and marked up. The console and the landing page are sheets from the same set. Light mode is the **Whiteprint**: cool drafting film with blue-black ink. Dark mode is the **Blueprint**, a night cyanotype with white linework. The landing page also uses a saturated **cyanotype sheet** (`data-sheet="blue"`) that alternates with whiteprint sections. The theme switch is labelled "Light" and "Dark". It does not change the world.

Density is that of a working drawing: hairline frames, tight 2px corners, mono caps keys and tabular figures. Depth comes from line weight, double rules, hatching and dashes, not from floating cards. Colour does no decorating. It is markup: redline for act or at risk, amber for hold, green for approved, blue for note. Ink weight marks the selected item and the focused control. The landing page is persuasive. The console works in the same world with the theatre removed.

The world refuses the category default: no near-black page, no neon gradient glow, no glass, no floating dashboard screenshot.

**The landing page is the exception.** Since 2026-12-23 it has its own world: night and day grounds, floating console showcases and 3D models that fail and repair themselves. Its colours live in `src/features/auth/landing/landing.css`, and its parts are described in `docs/web/auth/landing.md`. Where this document describes landing sheets, the hero title block or the sheet index, it describes the earlier version. The console and the auth screens still follow this document.

**Key Characteristics:**
- Three sheets share one token set: whiteprint (`:root`, `[data-sheet="white"]`), night slate, a neutral grey (`.dark`) and cyanotype (`[data-sheet="blue"]`, landing only).
- Status tones are the only chromatic colour; ink is the only emphasis colour.
- Archivo Variable is set across its width axis: expanded black for headlines, condensed mono caps for keys.
- Drawn-not-decorated furniture: drafting grid, double sheet rules, title blocks, circled callouts, 45-degree hatch and revision clouds.
- Solid lines mean live or checked. Dashed lines mean not drawn yet: unchecked, empty or de-energised.
- Each surface gets one orchestrated motion, and reduced motion is always respected.

## Colors

The palette is one blue-black ink on cool film, plus four markup tones that carry status and nothing else.

### Primary
- **Drafting Ink** (`ink`): Text, primary buttons, checked switches and checkboxes, the active-tab rule, the focus ring and live schematic lines. In the night slate and cyanotype sheets, the same role inverts to near-white linework (`night-ink`, `cyanotype-linework`), and primary buttons become white with dark-blue text.

### Secondary (markup tones)
- **Redline** (`redline`): Act now, at risk, failed, critical/high, open switch, destructive. It also colours the text caret in inputs and revision clouds around risk.
- **Hold Amber** (`hold`): Pending, running, medium, degraded or partial states.
- **Approved Green** (`approved`): Healthy, connected, live, passed or resolved states.
- **Note Blue** (`note`): Info and new items. It is a margin note, never a brand accent.
- **Highlighter** (`highlighter`): Text selection only, at 55% alpha.

Each tone has a night value (`night-redline`, `night-hold`, `night-approved`, `night-note`) and a cyanotype value. Light tones are deep and dark tones are pastel, so each keeps contrast on its own ground.

### Neutral
- **Drafting Film** (`drafting-film`): The page ground and the whiteprint sheet.
- **Sheet White** (`sheet-white`): Panels, cards, inputs, popovers and the active nav item.
- **Film Tint** (`film-tint`) / **Film Hover** (`film-hover`): Secondary fills, code blocks and hover wash.
- **Graphite** (`graphite`): Muted text, labels and inactive nav.
- **Hairline** (`hairline`): The default 1px border on every frame.
- **Field Rule** (`field-rule`): Input borders.
- **Line Strong** (`line-strong`): Heavy rules (table head, page-title rule, outline buttons), empty-state dashes, scrollbars and de-energised schematic lines.
- **Index Rail** (`index-rail`): The sidebar ground, black in both themes.
- **Night Ground / Night Sheet / Night Hairline**: The dark-mode versions of film, sheet and hairline: neutral grey, not blue.
- **Cyanotype Ground / Sheet / Rule**: The landing cyanotype versions.

The drafting grid uses ink at 5.5% (fine) and 9% (major) alpha in whiteprint. In blue sheets it uses near-white at 7% and 13%.

### Named Rules
**The Markup Rule.** Chromatic colour means status, except for the landing page's cyan (`primary`), which marks the main action and the current page. Redline, hold, approved and note appear only when they mean something about the data. Pair a tone with a word or a square mark; never use colour alone. Chart series follow the same four tones plus line-strong, never a rainbow. Amber comes in two strengths: `hold` for words, which need 4.5:1, and the brighter `hold-mark` for bars, squares and tints, which need 3:1, so marks stay amber rather than brown. A count that mixes severities (open findings over time) is drawn in ink: redline means critical.

**The Strongest Ink Rule.** Mark selection and focus with full ink weight, not a hue. Examples: the active nav item (sheet-white fill, strong border, square ink mark), the active tab (2px ink underline), checked controls (solid ink) and the 2px ink focus outline.

**The Redline Reserve Rule.** Use redline for one meaning only: something to act on or at risk. Never use it as a brand accent, a link colour or decoration.

## Typography

**Display Font:** Archivo Variable (with Archivo, ui-sans-serif, system-ui)
**Body Font:** Archivo Variable
**Label/Mono Font:** Martian Mono Variable (with ui-monospace, SFMono-Regular, Menlo)

**Character:** Archivo is pushed wide and black for headlines (`wdth` 108-122%), like lettering on a drawing title. Martian Mono, condensed to 87.5%, does the work of keys, tags, ids and numbers. Body text runs with stylistic sets `ss01` and `cv11`.

### Hierarchy
- **Display** (900, clamp 2.5-5.75rem, 0.92, wdth 116): The landing hero headline only. It fills its half of the sheet. The closing banner uses the same role at wdth 122.
- **Headline** (800, clamp 2-3.5rem, 0.98, wdth 118, balanced wrap): Landing section heads.
- **Title** (700, 22px mobile / 26px desktop, 1.1, wdth 108): Console page titles and auth sheet titles.
- **Title Panel** (600, 15px, tight): Panel, empty-state and card headers. Card titles use 16px.
- **Body** (400, 14px): Console text. Use the landing lead (17-18px, relaxed) at a 60-62ch measure. Page subtitles stop at 70ch.
- **Label** (Martian Mono 500, 11px, 0.08em, uppercase, wdth 87.5): Title-block keys, figure captions, nav group labels, key/value keys and "Example" markers.
- **Tag** (Martian Mono 500, 10.5px, 0.06em, uppercase, wdth 87.5): Status tags, badges and table header cells.
- **Data** (Martian Mono, 12px): Ids, emails, file paths, provider lists and code. Figures always use tabular numerals.

### Named Rules
**The Two Widths Rule.** Words that persuade or name a sheet are set wide Archivo. Words that key, tag or count are set condensed mono caps. Never set a heading in mono or a key in wide sans.

**The Honest Figure Rule.** Numbers settle into place with a damped spring (stiffness 90, damping 16, mass 0.8) and render as tabular numerals. Show a missing value as "–", never as a placeholder number.

## Layout

The console is a drawing index and a working sheet. The index is a 240px sidebar rail at `md` and up. Below `md`, it becomes a 48px top bar with a 280px left drawer. Each console page is one sheet: a title strip closed by a double rule (a line-strong border, a 4px gap and a hairline), above a body that owns its scroll, with no visible scroll bar. Body padding is 20px on mobile and 32px from `md`, with content capped at `max-w-6xl` unless full width is needed.

The drafting grid uses 24px fine squares with a major line every 120px (5 squares). It sits behind page-title strips, auth screens and landing sections, never behind panel content. Panels pad 16px; cards and landing articles pad 20px. Landing sections use `max-w-7xl` with 20/40px gutters and 80px/112px vertical rhythm. Two-column landing sections split about 0.9 : 1.1.

The landing hero sits inside a double sheet border with A-F / 1-4 grid-reference ticks at `md` and up. It splits into a drawing field and a 360px title-block column at `lg`. Every landing section ends with a title block (Title / Sheet S-0n) offset into the bottom-right corner.

Auth screens centre one framed sheet (1.5px ink border, max 420-512px) on the drafting grid.

## Elevation & Depth

The system is flat. Depth comes from line weight, not shadow. A frame is a 1px hairline; a sheet edge is a 1.5px ink border; a sheet title closes with a double rule; nested emphasis uses an inset hairline 4-5px inside a heavier frame. Hatching and dashes do the remaining depth work. Panels and cards carry no shadow.

### Shadow Vocabulary
- **Float** (`--shadow-float`, whiteprint: `0 12px 32px -16px hsl(214 70% 15% / 0.35), 0 2px 6px -2px hsl(214 70% 15% / 0.12)`; night: `0 16px 40px -18px hsl(0 0% 0% / 0.7), 0 2px 8px -2px hsl(0 0% 0% / 0.4)`): Use only for things that truly sit above the sheet: dialogs, toasts, popovers.
- **Scrim**: An ink overlay at 42% under dialogs and sheets (night: `hsl(0 0% 0% / 0.65)`).

### Named Rules
**The Line-Weight Rule.** Show importance with a heavier or doubled line, not a lift. If something seems to need a shadow and does not float over the page, it needs a stronger border.

**The Dashed-Means-Undrawn Rule.** Draw checked, live or chosen state solid. Dash what is empty, not yet checked or de-energised. This covers empty-state frames, unscanned exposure categories, dead schematic lines and alternatives.

## Shapes

The form language is square. `--radius` is 2px, so buttons, inputs, tags, panels and switches all read as drafted corners. The switch thumb is 1px. Only circled callout numbers, the logo mark and avatars are round. Callouts are 20-28px ink-ringed circles with a mono numeral, keyed to notes or steps. The 45-degree hatch (1px line every 7px, current colour) is the only fill texture. It appears as a triangular corner tag on empty states, a redline hatch over the maintenance state and hatched chart areas. A revision cloud (scalloped redline path, 9px arcs, 1.75px stroke) wraps an example finding at risk. Status marks are 6px solid squares, never dots.

## Components

### Buttons
Drafted, quiet and exact.
- **Shape:** Square corners (2px). Height is 40px by default, 32px small and 48px large. Labels use 500 weight at `wdth` 93.
- **Primary:** Ink fill with film text. Hover drops the fill to 85% opacity.
- **Outline:** Sheet-white fill with a line-strong border. Hover gives an ink border and an accent wash. Use it for secondary actions next to a primary.
- **Secondary:** Film-tint fill with a hairline border.
- **Ghost / Link:** Ghost washes on hover. Link is ink with a line-strong underline that turns ink on hover.
- **Destructive:** A redline fill, used only for irreversible actions such as Disconnect or Delete.
- **States:** Transitions run 150ms ease-out. Active presses down 1px. Focus shows a 2px ink ring at a 2px offset. Disabled drops to 45% opacity.

### Status tags (chips)
- **Style:** A square tag with a 6px square mark and an uppercase mono word. The border is the tone at 50%, the fill is the tone at 10% and the text is the tone. Use `Status` with `toneFor()` to map any API state word to a tone. `Badge` offers the same tone variants plus neutral `secondary` / `outline`, and ink `default` for roles such as OWNER.

### Cards / Containers (Panel)
- **Corner Style:** 2px.
- **Background:** Sheet white on drafting film. On night, the sheet is one step lighter than the ground.
- **Shadow Strategy:** None (see Elevation).
- **Border:** 1px hairline. The header row is separated by a hairline and holds a 15px semibold title, a 13px muted description and right-aligned actions.
- **Internal Padding:** 16px, header 12px x 16px. `Card` pads 20px.

### Empty sheet
An honest "nothing here yet" state. It is a dashed line-strong frame on sheet white at 60% with a hatched triangular corner, a squared icon tile, a 15px title, muted guidance of at most 28rem and the next-step actions. Use it everywhere data is absent instead of placeholder numbers.

### Inputs / Fields
- **Style:** 40px high, sheet-white fill, a field-rule border at 2px radius, 12px horizontal padding, muted placeholder and a redline caret.
- **Focus:** The border turns ink, plus a 1px ink ring.
- **Disabled:** 50% opacity with a not-allowed cursor.
- **Checkbox:** 16px square with a line-strong border; checked state is a solid ink fill.
- **Switch:** A 44 x 24px rectangle; checked state is an ink fill with a film thumb.

### Tables
The header row uses tag-style mono caps in graphite and closes with a line-strong rule. Rows use hairlines, wash on hover and use 12px cell padding. Key/value lists (`KeyRows`) use a 104px mono caps key column and a mono value.

### Tabs
Underline tabs on a hairline baseline. The active tab gets a 2px ink rule and ink text; inactive tabs are graphite.

### Navigation
The sidebar is a drawing index. Group labels are 10px mono caps. Items are 36px rows with a 16px icon and 13.5px text. Inactive items are graphite with a sidebar-accent wash on hover. The sidebar is black in both themes (`[data-sheet="sidebar"]`). The active item gets a cyan fill, semibold near-black text and a 6px square mark at the right. Coming-soon items keep full-strength labels under their "Coming soon" heading; only their icons fade, to 60%. When the index is taller than the window it scrolls, and an 8px strip of hatch just outside the scroll box marks each end that has more, so it never crosses a row. The foot is a title block with the signed-in user, sign-out (hover redline) and the sheet toggle. On mobile, the same nav opens in a left drawer from a 48px top bar.

### Schematic and flow drawings (signature)
SVG one-line diagrams draw systems as framed boxes. Each box has a 1.25px ink frame, a 4px inset hairline, a mono caps title and a semibold sans name. Live lines are 2px ink with a slow dash animation; de-energised lines are dashed line-strong. Callouts are circled numerals. On the landing page, knife switch S1 is a real control: throwing it rotates the blade with a 420ms ease-out, turns the blade redline, dims the downstream nodes, hatches the maintenance state and writes a row in the revision table. The console's exposure flow uses the same grammar, with severity routes drawn in markup tones and unchecked categories dashed.

### Motion
- **Ease:** `cubic-bezier(0.16, 1, 0.3, 1)` for every entrance and state change.
- **Sheet-in:** A 500ms top-down clip reveal for auth sheets, new revision rows and the maintenance overlay.
- **Draw-line:** The loader is a 48px line that draws itself, with a mono caps label.
- **Figure:** A damped number spring.
- Use one orchestrated motion per surface. `prefers-reduced-motion` collapses all animation and transition to 0.01ms. `Figure` and `Schematic` check `useReducedMotion` and skip the motion.

## Do's and Don'ts

### Do:
- **Do** use `Status` / `toneFor()` for every state word, so the Markup Rule holds and colour always comes with a word or a mark.
- **Do** use `EmptySheet` whenever data is missing, and dash anything that has not been checked or drawn.
- **Do** close sheet title strips with the double rule (line-strong, 4px gap, hairline), as `PageLayout` and `AuthSheet` do.
- **Do** set page and section titles in wide Archivo (`wdth` 108-122) and keys in `label-caps`.
- **Do** keep corners at 2px and depth in line weight. Reserve `shadow-float` for dialogs, popovers and toasts.
- **Do** label landing demonstration data as an example in mono caps ("Example stack · not your data", "Example rows").
- **Do** pull every colour from the CSS custom properties, so whiteprint, night and cyanotype sheets all follow.

### Don't:
- **Don't** use near-black grounds, neon or gradient glow, glassmorphism or blurred backdrops.
- **Don't** use redline, hold, approved or note as decoration, brand accent or link colour.
- **Don't** round corners beyond 4px. Round only callout numerals, the logo mark and avatars.
- **Don't** add a fill texture other than the 45-degree hatch.
- **Don't** put drop shadows on panels, cards or nav to show emphasis; use a heavier or doubled line.
- **Don't** use raw Tailwind palette colours (`gray-*`, `red-*`, `white`) or hex in components. Provider brand marks are the only exception.
- **Don't** animate more than one orchestrated motion per surface, or animate without a reduced-motion path.

## Component sources

The app runs React 18, Tailwind 3 and shadcn/ui on Radix, with framer-motion and recharts. Library code is copied into `src/components/vendor/<library>/`, not installed: `motion/react` imports become `framer-motion` (the same API), React 19 APIs are replaced, and colours come from the drawing-set tokens (Arc UI's names are mapped to them as `--arc-*` in `src/index.css`). Each copied file names its source in its first line, and `apps/web/THIRD_PARTY_NOTICES.md` carries the MIT notices. Checked 2026-12-18:

| Source | Decision |
|---|---|
| Transitions.dev | Used. Menu dropdown timings on every Radix menu, popover and select: 250 ms open, 150 ms close, scale 0.97 in and 0.99 out, `cubic-bezier(0.22, 1, 0.36, 1)`, origin at the trigger. Toast open and close: rise 16 px with a 2 px blur and 0.97 scale, 350 ms in and 250 ms out (`animate-toast-in`, `animate-toast-out`). |
| Arc UI (MIT) | Used. Activity heatmap for GitHub commit activity; copy button for every copy action (env vars, CLI lines, key names, findings, reports); hold to confirm for Disconnect and Reset Connection, replacing browser `confirm()` dialogs. Its command palette is the model for the ⌘K menu. Corners cut to 2 px. |
| Fluid Functionalism (MIT) | Used. Its fluid hover: one fill glides between sidebar rows instead of each row lighting on its own. |
| EvilCharts (MIT) | Used. Its Recharts tooltip, rebuilt without its chart-config context: label, series rows with a hatched square or line, mono values, and the empty box that keeps the tooltip gliding from its last point. On every Recharts chart. Its chart components themselves need React 19. |
| beUI (MIT) | Used. Its status icon on the Attack Paths scan badge: the arc spins while the scan runs, then closes into a check or a cross. |
| Bencho (MIT) | Used. Its free "Context meter" block, bar style: the hosting health overview is one stacked bar of hatched parts instead of a donut. Point at a part or focus its tag and the rest fall back while the figure rolls from the total to that count. Its uptime bars would suit the hosting page, but they are a paid Pro block. |
| BoardUI (MIT) | Used. Its Social Button, cut to GitHub and Google in the outlined style: the providers' real marks (CC0, from SVG Logos) replace a line-icon octocat, with GitHub's mark painted in the current ink so it holds on every sheet. Its other free components are built on React Aria and Tailwind 4. |
| Devsloka UI (MIT) | Used. Its `use-online-status` hook drives the console's offline strip, so panels holding old data do not look current. Its components need React 19 and Tailwind 4. |
| ReUI (MIT) | Used. Its Scrollspy drives the landing's floating dock, wide screens only: it marks the section being read and moves focus to the section a link scrolls to. Its other components are built on Base UI, and the ones that would fit (stepper, timeline) would replace working UI. |
| Kobra | Not used. The free components are for personal use only, which a product cannot ship. |
| Koala UI | Not used. Paid, and built for AI chat products; ServX has no chat surface. |
| Liquid Glass UI | Not used. MIT, but it needs React 19 and Tailwind 4, its docs ask that the glass engine never be ported or simplified, and WebGL glass contradicts the flat, drawn surfaces of this system. |
| gluestack | Not used. React Native and Expo screens; this is a web app. |
| HorizonX, Velox Themes | Not used. Paid or copy-limited libraries of generic marketing sections. |
| Componova | Not used. No licence is stated, so its snippets cannot be shipped; every piece it offers already exists as a component here. |
