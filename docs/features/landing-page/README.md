# Landing Page: Scroll Intro

The public home page (`/`) opens with a scroll-driven intro and then continues into the
original landing page. This folder documents the intro.

| Document | Covers |
|---|---|
| This file | Overview, architecture, file map, running it, current status |
| [animation.md](./animation.md) | Scroll timeline, canvas renderer, flips, the opening box, interactions |
| [layout-and-images.md](./layout-and-images.md) | Grids, block shapes, unit placement, the image library and how to recapture it |
| [maintenance.md](./maintenance.md) | Tuning, testing, troubleshooting, known limitations, rollback |

The original page sections are documented in
[landing-page-showcases](../landing-page-showcases/).

---

## 1. What a visitor sees

1. **Opening.** A white screen. Thin guide lines draw in and a heavy black **ServX**
   appears letter by letter, followed by the line *"We're making servers work."*
2. **Break-up.** On scroll, the letters come apart one at a time, starting with **S**.
   Each is sliced by thin white lines, then its squares lift off.
3. **Flight.** Squares fly to places on a grid, grow, and turn into pieces of preview
   images taken from the product's own landing page sections.
4. **Mosaic.** The images fill the screen as rectangles of different sizes, divided into
   small units by white lines. Images are in full colour.
5. **Zoom.** The mosaic scales up until the units are large.
6. **Flips.** Single units turn over in random order to show the round ServX logo, the
   letters **S E R V X**, and four feature icons. The icons then take turns, so all nine
   features appear over time.
7. **Opening box.** Only the Auto-Medic box flips while growing to fill the screen.
8. **Original page.** The existing landing page rises over it, so scrolling never stops.

Scrolling back up replays the sequence in reverse.

The sequence is modelled on the structure of the opening at `brand.helloasso.com`
(wordmark, pixel break-up, image mosaic, zoom, single-box flips). All code, icons and
images here are ServX's own; no assets from that site are used.

---

## 2. Architecture

```
App.tsx  ──  route "/"
   └── LandingPage                 page shell: intro + original page + transitions
        ├── Sign in button         shown only during the intro
        ├── LandingIntro           chooses animated or reduced-motion version
        │     ├── AnimatedIntro
        │     │     ├── <canvas>   break-up, flight, mosaic, zoom  (mosaic.ts)
        │     │     ├── FlipUnit…  logo, letter and icon cards      (Tiles.tsx)
        │     │     └── OpeningBox the single box that grows
        │     └── StaticIntro      3×3 grid for reduced motion
        ├── Landing                original page, unchanged
        └── jump overlay           grows the clicked box, then jumps to a section
```

Two rendering layers are used on purpose:

- **Canvas** draws everything that has hundreds of moving pieces (squares and image
  slices). Each frame is a pure function of three numbers (`reveal`, `sweep`, `zoom`),
  which is why reverse scrolling works with no extra state.
- **DOM** draws the few things that need 3D flips, focus, hover and clicks.

No new dependencies were added. The intro uses React, `framer-motion`, `lucide-react`,
`react-router-dom` and Tailwind, all already in the project.

---

## 3. File map

### Source: `apps/web/src/features/landing-intro/`

| File | Responsibility |
|---|---|
| `LandingPage.tsx` | Page shell. Renders the intro then `Landing`, the Sign in button, and the click transition; jumps to sections. |
| `LandingIntro.tsx` | Scroll timeline, image loading, flip scheduling, pointer handling, opening box, reduced-motion grid. |
| `mosaic.ts` | Canvas renderer: wordmark measurement, letter slicing, flights, image slices, zoom. |
| `layout.ts` | Landscape and portrait grids; random placement of logo, letters and icons. |
| `images.ts` | The image library and the rule that picks one image per block. |
| `Tiles.tsx` | `FlipUnit`, `FeatureCard`, `LetterCard`, `LogoCard`, and the selection types. |
| `features.ts` | The nine features: title, icon, target section. |
| `FeatureIcons.tsx` | Nine hand-drawn 48×48 SVG icons that inherit `currentColor`. |
| `landing.css` | Hides the original page's floating menu while the intro is on screen. |

### Assets

| Path | Content |
|---|---|
| `apps/web/public/mosaic/*.jpg` | 27 preview captures (about 1 MB in total) |
| `apps/web/public/Servx.webp` | Round logo shown on the logo unit (already in the repo) |

### Changes to existing files

Only `apps/web/src/App.tsx`: the `/` route now renders `LandingPage` instead of
`Landing`. `apps/web/src/features/auth/Landing.tsx` and every showcase component are
unchanged.

---

## 4. The nine features

| Feature | Icon | Opens section |
|---|---|---|
| Auto-Medic (the opening box) | heart with pulse | `showcase-automedic` |
| Databases | database cylinder | `showcase-database` |
| Hosting Bridge | cloud with nodes | `showcase-hosting` |
| Global Ops | globe | `showcase-globalops` |
| VS Code Sync | code brackets | `showcase-vscode` |
| GitHub Analytics | branch with bars | `showcase-github` |
| Attack Paths | shield with path | `showcase-attackpath` |
| Exposure | radar | `showcase-attackpath` (no section of its own) |
| Kill Switch | padlock | `showcase-vscode` (no section of its own) |

---

## 5. Running it

From the repository root:

```bash
npm run dev:web      # http://localhost:5173/
```

The intro needs no backend. The browser console shows refused connections when the API
on port 5000 is not running; the intro is unaffected.

`@servx/react` must be built once before the web app will compile on a fresh clone:

```bash
npm run build --workspace @servx/react
```

See [maintenance.md](./maintenance.md#install-problem-in-appsworker) before running
`npm install`.

---

## 6. Status

| Item | State |
|---|---|
| Landscape layout | Checked in a browser at 800×500 |
| Portrait (phone) layout | Checked at 375×812, before the switch to full colour |
| Large desktop (1280px and wider) | Not checked with the final version |
| Reduced-motion grid | Not checked in a browser |
| Safari, Firefox, real touch devices | Not checked |
| Frame-rate and load performance | Not measured |
