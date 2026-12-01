# Layout and Images

Source: `layout.ts` and `images.ts` in `apps/web/src/features/landing-intro/`.

---

## 1. Units and blocks

The mosaic is a grid of small **units**. Each image covers a rectangular **block** of
units. Blocks tile the grid exactly: no gaps, no overlaps. White lines (`GAP = 2px`) are
drawn between all units, including units inside one image.

`layoutFor(width, height)` picks **portrait** when `width < height × 0.85`, otherwise
**landscape**.

### 1.1 Landscape: 12 × 8 units, 15 blocks

Blocks are written `(col, row) cols×rows`.

| Rows | Blocks |
|---|---|
| Top | (0,0) 2×2 · (2,0) 4×2 · (6,0) 2×2 · (8,0) 2×2 · (10,0) 2×2 |
| Middle | (0,2) 2×4 · (2,2) 3×3 · (5,2) 2×3 · (7,2) 3×3 · (10,2) 2×3 |
| Bottom | (2,5) 4×3 · (6,5) 2×3 · (8,5) 2×3 · (10,5) 2×3 · (0,6) 2×2 |

- Zoom: **1.55**
- Units fully visible after zoom: columns 3–8, rows 2–5 (6 × 4 = 24)

### 1.2 Portrait: 6 × 12 units, 10 blocks

(0,0) 2×2 · (2,0) 4×2 · (0,2) 3×3 · (3,2) 3×3 · (0,5) 2×3 · (2,5) 4×2 ·
(2,7) 2×3 · (4,7) 2×3 · (0,8) 2×4 · (2,10) 4×2

- Zoom: **1.4**
- Units fully visible after zoom: columns 1–4, rows 2–9 (4 × 8 = 32)

> `visible` must list only units that remain completely on screen at the layout's zoom.
> Recalculate it whenever you change `zoom`, `cols` or `rows`:
> the visible span is `size / zoom`, centred.

---

## 2. Placing the logo, letters and icons

`placeUnits(layout, featureCount, random)`:

1. The **logo** takes the top-left visible unit.
2. The **letters** take five different columns (landscape) or rows (portrait), skipping
   the first so they never collide with the logo. The columns are sorted, so the word
   reads `S E R V X` in order; the other coordinate is random.
3. Each of the nine **features** gets its own random unit from what remains. Only four
   are face up at a time.

A new arrangement is made on every visit. Resizing keeps it, unless the window switches
between landscape and portrait.

(`Placement.free` lists the leftover units. Nothing reads it at present.)

---

## 3. Choosing images

`assignShots(layout, screenAspect, random)` gives each block one image, never repeating.

- Blocks choose from largest to smallest.
- Each candidate gets a cost; the lowest wins:

```
cost = |ln(imageAspect / blockAspect)|        shape mismatch (less cropping is better)
     + 0.18 × images already used from the same section   variety
     + random(0 … 0.25)                        change between visits
```

`blockAspect` accounts for units not being exactly square on every screen. If the window
reports no size yet, a 1.6 screen shape is assumed.

---

## 4. Image library

All files are in `apps/web/public/mosaic/`. `aspect` in `images.ts` must equal the file's
width divided by its height.

| Name | Aspect | Opens section | Shows |
|---|---|---|---|
| `auto-medic` | 0.50 | automedic | 3D healing node |
| `medic-logs` | 1.00 | automedic | Log stream and AI diagnostics |
| `medic-fix` | 1.00 | automedic | Context and resolution |
| `databases` | 0.85 | database | Connection form, connected |
| `db-connections` | 0.83 | database | Active connections |
| `db-explorer` | 0.83 | database | Data explorer |
| `dashboard` | 1.00 | hosting | Dark settings screen with API key window |
| `hosting` | 0.67 | hosting | 3D hosting model |
| `render-dashboard` | 1.40 | hosting | Connected Render dashboard |
| `global-ops` | 1.33 | globalops | Live audit log during lockdown |
| `ops-lockdown` | 1.00 | globalops | DEFCON 1 controls |
| `vscode` | 1.23 | vscode | Code editor |
| `vscode-terminal` | 2.00 | vscode | File tree and terminal |
| `kill-switch` | 0.67 | vscode | Repository control panel |
| `github` | 0.67 | github | 3D bulb |
| `github-analytics` | 1.54 | github | Analytics dashboard |
| `github-access` | 1.54 | github | Access control drawer |
| `github-authorize` | 1.54 | github | Authorisation dialog |
| `attack-paths` | 1.47 | attackpath | Scan progress |
| `attack-queue` | 1.47 | attackpath | Queue a scan |
| `exposure` | 0.67 | attackpath | 3D cube |
| `headline` | 1.00 | top of page | "Your Infrastructure, Mastered" |
| `connect` | 1.00 | top of page | Step 1 card |
| `defend` | 1.00 | top of page | Radar card |
| `auto-heal` | 1.00 | top of page | Pull request card |
| `access` | 2.00 | top of page | Contributor access control |
| `deploy` | 2.00 | top of page | Deployment log |

Section ids are prefixed `showcase-` in code (for example `showcase-hosting`).

The captures show the demo content built into the landing page. They contain no real
account data. Connection strings, keys, IP addresses and names visible in them are
placeholders from the demo components.

---

## 5. Adding or replacing an image

1. Save a JPEG in `apps/web/public/mosaic/`, ideally at least 600px on its shorter side,
   in one of the block shapes (1:2, 2:3, 1:1, 4:3, 2:1).
2. Add or update its line in `SHOTS` in `images.ts`:
   `shot('name', 'showcase-section' | null, width / height)`.
3. Keep at least as many images as the largest layout has blocks (15).

**Never publish captures of a signed-in account** without removing e-mail addresses,
repository names, hosts, keys and other private values. These files are public.

---

## 6. Recapturing from the previews

The images were captured with Playwright, driving an installed Microsoft Edge, from the
local dev server.

- Viewport `1440 × 1200`, `deviceScaleFactor: 1.5`, JPEG quality 80.
- The floating menu is hidden first: `.z-\[9999\] { display: none !important }`.
- Coordinates are CSS pixels relative to the section's top-left corner.
- The demos animate, so the wait after scrolling to a section decides the frame.

| Image | Section | x, y, width, height | Approx. wait |
|---|---|---|---|
| `auto-medic` | automedic | 101, 275, 248, 496 | 9 s |
| `medic-logs` | automedic | 466, 345, 420, 420 | 6 s |
| `medic-fix` | automedic | 884, 345, 420, 420 | 6 s |
| `databases` | database | 0, 252, 458, 540 | 13 s |
| `db-connections` | database | 447, 262, 434, 520 | 20 s |
| `db-explorer` | database | 881, 262, 434, 520 | 13 s |
| `dashboard` | hosting | 146, 273, 598, 598 | 9 s |
| `hosting` | hosting | 943, 335, 316, 474 | 9 s |
| `render-dashboard` | hosting | 25, 273, 841, 599 | 20 s |
| `global-ops` | globalops | 576, 97, 704, 528 | 13 s |
| `ops-lockdown` | globalops | 40, 232, 510, 510 | 13 s |
| `vscode` | vscode | 468, 274, 836, 680 | 9 s |
| `vscode-terminal` | vscode | 468, 534, 836, 418 | 20 s |
| `kill-switch` | vscode | 25, 274, 417, 626 | 9 s |
| `github` | github | 58, 386, 256, 384 | 9 s |
| `github-authorize` | github | 349, 282, 922, 599 | about 23 s |
| `github-analytics` | github | 349, 282, 922, 599 | about 32 s |
| `github-access` | github | 349, 282, 922, 599 | about 36 s |
| `attack-queue` | attackpath | 25, 273, 884, 600 | 6 s |
| `attack-paths` | attackpath | 25, 273, 884, 600 | 13 s |
| `exposure` | attackpath | 944, 303, 358, 537 | 9 s |

The page-top images (`headline`, `connect`, `defend`, `auto-heal`, `access`, `deploy`)
were taken by centring the matching element in a clip of the wanted shape.

Minimal capture script:

```js
import { chromium } from 'playwright';

const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: 1440, height: 1200 }, deviceScaleFactor: 1.5 });
await page.goto('http://localhost:5173/');
await page.waitForSelector('#showcase-hosting');
await page.addStyleTag({ content: '.z-\\[9999\\]{display:none!important}' });

await page.locator('#showcase-hosting').evaluate((el) => el.scrollIntoView({ behavior: 'instant' }));
await page.waitForTimeout(9000);
const at = await page.locator('#showcase-hosting').boundingBox();
await page.screenshot({
  path: 'apps/web/public/mosaic/dashboard.jpg',
  type: 'jpeg',
  quality: 80,
  clip: { x: at.x + 146, y: at.y + 273, width: 598, height: 598 },
});
await browser.close();
```

Check every capture by eye: timings vary between machines, and the intro above the
sections changes their position on the page but not their internal coordinates.
