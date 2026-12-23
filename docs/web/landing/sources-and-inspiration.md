# Sources and inspiration

Everything that influenced the landing page, what was taken from it and how closely it was seen. The searches behind this list are in [research.md](./research.md).

**No code, model, image or text was copied from any site below.** The engine, shaders and models were written for this page.

## What inspired what

| Part of the page | Came from | What was taken |
|---|---|---|
| Models that break and heal | The original Auto-Medic section in this repository | The whole idea: failure and repair you can see |
| Console demos | The seven original demos in this repository | Used directly |
| Shattered cube, puzzle cube | The original Hosting and Attack Paths sections | The shape, rebuilt |
| Floating rail | The original `FloatingNav` | The idea, rebuilt |
| Switching off a system in the hero | The drawing-set version's schematic | The idea, with a different object |
| One canvas for the page | INK Games, Codrops tutorials, r3f-scroll-rig | The architecture |
| Empty elements that place the 3D | r3f-scroll-rig | The technique |
| One scroll position for page and 3D | HAOQI.DESIGN | The warning about falling a frame behind |
| Showing the product working | Evervault, Pixelcut, Evil Martians' study | The principle |
| Studio lighting on dark metal | Product photography in general | Softboxes, rim light, floor shadow. No specific source. |
| Page turning red in a lockdown | The original Global Ops demo, whose section turned light red | Extended to the page and its lighting |

## Sites and articles

**None of these pages could be opened during the work.** They were known through search summaries only.

### Scroll and 3D

| Source | Relevance |
|---|---|
| [One Canvas to Rule Them All: INK Games](https://tympanus.net/codrops/2025/11/21/one-canvas-to-rule-them-all-how-ink-games-new-site-handles-complex-3d/), Codrops, by ToyFight, 21 Nov 2025 | One shared canvas, scenes tied to page regions |
| [Inside HAOQI.DESIGN](https://tympanus.net/codrops/2026/08/15/inside-haoqi-design-letting-dom-and-webgl-share-a-retro-futurist-stage/), Codrops, by Haoqi Wen, 15 Aug 2026 | Keeping page and 3D in step |
| [Crafting Scroll Based Animations in Three.js](https://tympanus.net/codrops/2022/01/05/crafting-scroll-based-animations-in-three-js/), Codrops, 5 Jan 2022 | Fixed canvas behind content |
| [WebGL Scroll Sync](https://github.com/lusionltd/WebGL-Scroll-Sync), Lusion | Another way to avoid lag |

### Awards and collections

| Source | Relevance |
|---|---|
| [Awwwards: product winners](https://www.awwwards.com/inspiration_search/winner_category_product/) | Names only |
| [We studied 100 dev tool landing pages](https://evilmartians.com/chronicles/we-studied-100-devtool-landing-pages-here-is-what-actually-works-in-2025), Evil Martians, 2025 | Common structure of developer tool pages |
| [Best DevTool Website Design Examples](https://www.vezadigital.com/post/best-devtool-website-design-examples), Veza Digital | Description of Evervault |

## Technical references

| Source | Seen | Used for |
|---|---|---|
| [r3f-scroll-rig](https://www.npmjs.com/package/@14islands/r3f-scroll-rig), 14islands | README read from npm | Comparing the slot technique |
| [MDN browser compatibility data](https://www.npmjs.com/package/@mdn/browser-compat-data) | Data read from npm | Browser support |
| [Understanding 2.2.2 Pause, Stop, Hide](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide), W3C | Summary | Pause buttons |
| [Using the CSS properties and values API](https://developer.mozilla.org/en-US/docs/Web/API/CSS_Properties_and_Values_API/guide), MDN | Summary | Fading colours |
| [@property: universal browser support](https://web.dev/blog/at-property-baseline), web.dev | Summary | The same |
| [WebGL best practices](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices), MDN | Summary | Background |
| [glsl-tone-map](https://dmnsgn.github.io/glsl-tone-map) | Summary | Origin of the tone curve |
| [three.js forum: depth textures and sampler2DShadow](https://discourse.threejs.org/t/depthtexture-is-not-binding-to-sampler2dshadow/40810) | Summary | Shadow set-up |
| [WebKit bug 232071](https://bugs.webkit.org/show_bug.cgi?id=232071) | Summary | Shadow quality on iOS 15 |
| [three.js forum: merging or instancing](https://discourse.threejs.org/t/merging-or-instancing-geometries/28713) | Summary | Draw calls |
| [three-pinata](https://www.npmjs.com/package/@dgreenheck/three-pinata) | Summary | Fracture methods |

## Material that ships with the page

| Item | Origin | Licence |
|---|---|---|
| 3D engine, shaders, models | Written for this page | The repository's |
| Seven demos | Written for this project, June – July 2026 | The repository's |
| Archivo and Martian Mono | Fontsource packages, already installed | OFL-1.1 |
| Icons | Lucide, already installed | ISC |
| Scrollspy | ReUI, already in the repository | MIT; see `THIRD_PARTY_NOTICES.md` |
| Names and logos of Render, GitHub, VS Code and others inside the demos | Their owners | Shown to describe integrations |

The icosahedron's corner coordinates, the smoothstep curve, the seeded random generator and the tone curve are standard, widely published formulas.
