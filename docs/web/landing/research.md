# Research log

This is the record of what was looked up for the landing page redesign, what came back and what was done with it. It separates three things that are easy to mix up: **sources read directly**, **sources known only through a search summary**, and **ideas that came from neither**.

**Date of all research:** 23 December 2026

## The question

> Make the landing page appealing, cinematic and three-dimensional, keep the hand-made console demos, make the 3D light enough to appear without delay, and give other sections models as good as Auto-Medic's, in different shapes.

It breaks down into:

1. What went wrong with the current and earlier pages?
2. How do strong sites combine 3D with a scrolling page?
3. What do successful pages for developer tools have in common?
4. Which technique is light enough?
5. Which accessibility rules apply to this much movement?

## How far the sources can be trusted

The work was done in a cloud environment that only allows a list of hosts. These sites could **not** be opened:

`awwwards.com` · `tympanus.net` (Codrops) · `evilmartians.com` · `fooqux.com`

For them, only search engine summaries were available. **No Awwwards site was seen, and no screenshot was studied.** Statements about them below are second-hand and marked that way.

| Mark | Meaning |
|---|---|
| **Read** | The material itself was read |
| **Summary** | Only a search summary was seen |

## Part 1: this repository (**Read**)

The most useful research was in the project's own history.

| Finding | Where |
|---|---|
| All seven demos and the 3D were deleted on 18 December | `git show --stat 2bcf71a` |
| The demos were still complete one commit earlier | `2bcf71a^` |
| Auto-Medic's effect: icosahedron, distortion, shaking, a colour wipe from bottom to top, particles into the core | `AutoMedicShowcaseScene.tsx` |
| Hosting's model was triggered by a fake key press on the first `canvas` in the page | `HostingIntegrationShowcase.tsx` |
| The GitHub demo waited for `isSplineReady` | `GitHubAnalyticsShowcase.tsx` |
| Avatars came from `api.dicebear.com` | GitHub and Global Ops demos |
| Rules on claims, licence wording and accessibility | `apps/web/PRODUCT.md` |

**What it changed:** the job became restoring and rebuilding, not inventing a new page. Auto-Medic's behaviour became the specification for every model.

## Part 2: the old 3D packages (**Read**)

The published packages were downloaded from npm at the versions the old page used, then measured and searched.

| Package | Version | File | Minified | Gzipped |
|---|---|---|---:|---:|
| `@splinetool/runtime` | 1.12.98 | `runtime.js` | 2,049 KB | 581 KB |
| `@splinetool/runtime` | 1.12.98 | `physics.js`, when a scene needs it | 1,989 KB | 726 KB |
| `three` | 0.160.0 | whole module, minified here | not recorded | 171 KB |

Scene files that were in `public/3D-model`:

| File | Size |
|---|---:|
| `bulb.splinecode` | 511 KB |
| `shattered-cube.splinecode` | 499 KB |
| `fractured-cube.glb` | 371 KB |
| `rubix-cube.splinecode` | 26 KB |

Hosts found in the package source that a page may contact at run time:

| Host | Used by | For |
|---|---|---|
| `raw.githack.com` | drei `useEnvironment` | HDR images. The old page used `preset="city"`, the file `potsdamer_platz_1k.hdr`. |
| `www.gstatic.com` | drei, Spline | Draco decoder |
| `unpkg.com` | Spline | WebAssembly parts |

These are addresses in the code. Which of them were really called depends on the scene.

**What it changed:** the decision to use no 3D library and no external file.

## Part 3: searches

### Round one, before building

**1. "Awwwards site of the day WebGL scroll storytelling instanced cubes morphing 3D product landing page 2026"** (**Summary**)

Returned listing pages with names and dates, without descriptions of the designs. Names that came up: The Watch (60fps), Lacoste Ace Breaker, Fauna Robotics, Lidar Drone Scanning (Riotters), The Power of Storytelling (Noomo Agency) and Gucci: Mystery Unfolds (MONOGRID).

*Used for:* very little. It showed that product sites with real-time 3D are being awarded. It gave no detail to learn from.

**2. "single fixed WebGL canvas scroll-driven 3D object travels between sections DOM synced landing page case study Codrops performance instancing"** (**Summary**)

| Source | What the summary said |
|---|---|
| Codrops, scroll-based animations in Three.js | A fixed canvas the size of the window behind the page |
| Codrops, INK Games | One canvas instead of many, for speed and to stay under browser limits; scenes drawn into page regions with scissoring |
| Codrops, HAOQI.DESIGN | The page and the 3D must share one scroll position |
| 14islands r3f-scroll-rig | Track HTML elements and place 3D objects over them |
| Lusion WebGL-Scroll-Sync | Move the canvas to match the scroll on each frame |

*Used for:* the central decision, one canvas with placeholders in the page.

**3. "best developer tools infrastructure SaaS landing page 3D animation awwwards interactive product demo hero examples"** (**Summary**)

Named Evervault (dark, 3D, interactive encryption demos), Pixelcut (live demo in the hero), Jasper, Figma, Segment, Calendly and Tennr.

*Used for:* confirming that showing the product working is a common and strong opening, which supported making the hero's rack usable.

### Page visits that failed

Four pages were requested after round one: the INK Games article, the HAOQI.DESIGN article, the Evil Martians study and the Awwwards product winners. All four failed because the hosts are not allowed. The design went ahead without them.

### Round two, while writing this documentation

These searches came **after** the page was built. They check and explain choices; they did not cause them.

**4. HAOQI.DESIGN** (**Summary**). The site first had the 3D one frame behind the page during fast scrolling, because the scroll library and the renderer worked separately. The fix was a single scroll source. *Compared with ours:* the slot is measured in the frame that is drawn and there is no scroll library, so there is no second source.

**5. INK Games** (**Summary**). Built by ToyFight with React Three Fiber, drei's `View` and Lenis; published 21 November 2025. No performance figures were in the summary.

**6. Evil Martians, 100 developer tool pages** (**Summary**).

| Reported finding | This page |
|---|---|
| Centred hero with a product visual | Product visual yes; the layout is split so the rack has room |
| A block of customer logos or numbers near the top | Left out: ServX has none to show, and the rules forbid inventing them |
| Sections about problems, not feature lists | Followed |
| Hand-picked testimonials | Left out for the same reason |
| A clear main action, with docs or GitHub second | Create free account; the source is linked lower down |
| Restraint in animation | Not followed. A cinematic page was the request. |

**7. Instancing or merged geometry** (**Summary**). Forum answers disagree on speed and agree that fewer draw calls matter most. *Compared with ours:* each model is one merged buffer and one call per pass.

**8. Pause, Stop, Hide** (**Summary** of W3C's guidance). Movement that starts by itself, lasts over five seconds and appears beside other content needs a way to pause, stop or hide it. A reduced-motion setting does not replace that control. *Compared with ours:* the demos comply. The models' idle turn does not yet have a control; this is listed as open work.

**9. ACES tone mapping** (**Summary**). Confirmed that the five constants in the shader are Krzysztof Narkowicz's fit from 2015.

**10. `@property`** (**Summary**). Registered properties can be animated; unregistered ones cannot. web.dev reported support in all modern browsers in July 2024.

**11. Shadow comparison in WebGL2** (**Summary**). Confirmed that `sampler2DShadow` needs `TEXTURE_COMPARE_MODE`. A WebKit report says the hardware did not smooth these lookups on iOS 15; the shader takes nine samples itself, so shadows there would be slightly harder but still soft.

**12. Mesh fracture** (**Summary**). Common methods are Voronoi cells, prepared patterns and plane cuts. *Compared with ours:* repeated plane cuts, the simplest of them, are enough for a cube.

**13. Spline and three.js sizes; adaptive resolution** (**Summary**). No reliable published size for Spline, which is why it was measured in part 2. No case study was found for adaptive resolution on a shared canvas.

### Packages read in round two (**Read**)

| Package | What was checked |
|---|---|
| `@mdn/browser-compat-data` 8.1.14 | Browser support in [tech-stack.md](./tech-stack.md) |
| `@14islands/r3f-scroll-rig` 8.15.0 README | It explains the limit on WebGL contexts and tracks "proxy" elements in the page, the same idea as our slots |
| `three` 0.160.0 tone mapping source | three.js uses a different ACES fit, with colour space conversion. Ours is the simpler curve. |

## Gaps

- No award-winning site was experienced first-hand. If someone has an hour, opening five of them and comparing pace, sound, transitions and restraint would be worth more than any summary here.
- No users were asked. Nothing here shows that the new page brings more sign-ups.
- No measurements on real graphics hardware.

Links are in [sources-and-inspiration.md](./sources-and-inspiration.md).
