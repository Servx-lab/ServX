# Landing page performance

Measured on 23 December 2026 with a production build. "KB" is 1,000 bytes for downloads. Gzip uses level 9, so a real server's numbers will differ slightly.

> **Most important gap:** there was no graphics card in the test environment. Frame rate and smoothness are **not** measured. Everything below is about size, requests and build time.

## 3D: before and now

| | Showcase page (until 18 December) | Now |
|---|---:|---:|
| 3D code, gzipped | 581 KB Spline runtime, plus 171 KB three.js, plus Fiber and drei | **12.6 KB** |
| Scene files | 499 KB cube, 511 KB bulb, 26 KB puzzle cube | None |
| Lighting image | HDR file from another server | None |
| Canvases | One per model | 1 |
| Requests to other servers for 3D | Yes | None |

Figures for the old page are the sizes of the packages and files it used, not a recording of the old page loading.

## Compared with the drawing-set page

That version had no 3D and no demos, so the new page is heavier. The increase is small because demos load separately.

| Gzipped | Drawing set (`main`, `cfbf980`) | Now | Change |
|---|---:|---:|---:|
| Main script | 276.6 KB | 292.3 KB | +15.7 KB |
| Styles | 18.2 KB | 23.3 KB | +5.1 KB |

The main script also contains React, routing, Supabase and other code shared with the console.

### After the second round

Three more models, two sections, one demo and the entrances:

| Part, gzipped | First version | Now |
|---|---:|---:|
| 3D code | 12.6 KB | 15.8 KB |
| Main script | 292.3 KB | 298.7 KB |
| Styles | 23.3 KB | 23.7 KB |
| Deployment demo, loaded when near | | 1.9 KB |

### After the opening

The opening and the shuffled sides took the main script from 299.3 KB to 304.3 KB and the styles from 23.7 KB to 24.0 KB. Nothing extra is downloaded.

## Loaded only when needed

| Demo | Script, gzipped |
|---|---:|
| GitHub | 11.7 KB, plus about 100 KB of chart code |
| Hosting | 7.0 KB |
| VS Code | 6.8 KB |
| Databases | 4.8 KB |
| Global Ops | 3.6 KB |
| Attack Paths | 3.0 KB |
| Auto-Medic | 2.8 KB |

A demo's script is requested when its frame comes within 900 px of the window. In the browser test the page made 10 requests at first on a desktop window and 36 after scrolling to the end, **none to another host**.

## Models

Built on the visitor's device the first time they are needed, one per frame. Total: 75,068 triangles. Build times ranged from 3 to 65 ms each in Node.js on the development container. The table is in [3d-models.md](./3d-models.md).

A model that takes 65 ms here could take several times longer on a cheap phone and cause a short pause while scrolling. Building ahead reduces the chance of seeing it. If it shows up in practice, move `buildModel()` to a Web Worker; it does not use the page, so it can be moved as it is.

## What keeps it light

1. No 3D library, model files or images
2. One canvas, with only visible models drawn, at most three draw calls each
3. Movement of pieces calculated in the shader, not in JavaScript
4. Resolution capped, and lowered when frames are slow
5. Demos loaded late and paused when off screen
6. Nothing drawn in a background tab, or when a reduced-motion page is idle

## Checking on a real device

1. Open the page in Chrome, then DevTools → **Performance** → record while scrolling from top to bottom.
2. Look at the hero, the shattering cube and the vault. Frames should stay under 16.7 ms at 60 Hz.
3. Repeat with **CPU: 4× slowdown**.
4. Test one ordinary Android phone and one iPhone. Watch for warmth and battery use, which desktop tools do not show.
5. Run Lighthouse for loading. Its score does not judge how smooth the 3D is.

If it is slow, try these in order:

| Change | Where | Effect |
|---|---|---|
| Lower the resolution cap from 1.75 | `draw()` in `engine.ts` | Largest gain on high-density screens |
| Use a 512 px shadow map everywhere | `attach()` | Less work per model |
| Fewer segments in discs and branches | `models.ts` | Fewer triangles, quicker builds |
| Fewer floor shadow samples | `FLOOR_FS` in `shaders.ts` | Less work per pixel |
