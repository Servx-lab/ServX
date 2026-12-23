# Technology behind the landing page

Versions are those in `package-lock.json` on 23 December 2026. **The redesign added no package.** Everything below was already in the repository or is built into browsers.

## Libraries

| Library | Version | Licence | Source | Used for |
|---|---|---|---|---|
| React, React DOM | 18.3.1 | MIT | Meta | Components |
| TypeScript | 5.8.3 | Apache-2.0 | Microsoft | Types |
| Vite | 6.4.3 | MIT | Vite team | Development server and build |
| `@vitejs/plugin-react-swc` | 4.3.0 | MIT | Vite team | Compiling React |
| Tailwind CSS | 3.4.17 | MIT | Tailwind Labs | Layout and styling |
| Framer Motion | 12.35.2 | MIT | Motion | Scroll-linked movement, entrances, demo cursors |
| Lucide React | 0.462.0 | ISC | Lucide | Icons |
| Recharts | 2.15.4 | MIT | Recharts | Charts in the GitHub demo |
| React Router | 6.30.4 | MIT | Remix | Links and the signed-in redirect |
| Supabase JS | 2.103.3 | MIT | Supabase | Sign-up form (unchanged) |
| clsx, tailwind-merge | 2.1.1, 2.6.0 | MIT | Their authors | Combining class names |
| Archivo Variable | 5.3.1 | OFL-1.1 | Fontsource | Headlines and text |
| Martian Mono Variable | 5.3.1 | OFL-1.1 | Fontsource | Code in the demos |
| Scrollspy | Adapted copy | MIT | ReUI, Keenthemes | Current section in the dock |

## Browser features

Support is from MDN's compatibility data, package `@mdn/browser-compat-data` 8.1.14.

| Feature | Chrome | Firefox | Safari | Used for | Without it |
|---|---:|---:|---:|---|---|
| WebGL2 | 56 | 51 | 15 | Models | Page without models |
| `@property` | 85 | 128 | 16.4 | Fading colours | Colours change at once |
| `inert` | 102 | 112 | 15.5 | Keeps drawn controls out of the tab order | Drawn buttons could take focus |
| `text-wrap: balance` | 114 | 121 | 17.5 | Even headline lines | Normal line breaks |
| `lvh` units | 108 | 101 | 15.4 | Canvas height on phones | Canvas may have no set height |
| `overflow: clip` | 90 | 81 | 16 | Cutting off tilted panels | Possible sideways scrolling |
| `IntersectionObserver` | 51 | 55 | 12.1 | Tones, playing, lazy loading | Required |
| `ResizeObserver` | 64 | 69 | 13.1 | Fitting demos | Required |
| `prefers-reduced-motion` | 74 | 63 | 10.1 | Still version | Full motion |

The complete experience needs roughly Chrome 114, Firefox 128 or Safari 17.5. Older browsers were not tested.

## Written for this page

| Part | Technique |
|---|---|
| Renderer | WebGL2 without a library: vertex arrays, uniforms, a depth-texture shadow map |
| Shaders | GLSL ES 3.00 |
| Models | Boxes with rounded edges, turned solids, tubes, a divided icosahedron, plane cutting |
| Lighting | Generated studio, Fresnel clear coat, ACES tone curve |
| Placement | HTML slots measured every frame |
| Demo playback | `AbortController` and one shared running state |

## Considered and not used

| Technology | Why not |
|---|---|
| Spline | 581 KB gzipped runtime before any scene; loads parts from other hosts |
| three.js, React Three Fiber, drei | At least 171 KB gzipped for one material and one light |
| GSAP, ScrollTrigger | Framer Motion was already here and covers it |
| Lenis or other smooth scrolling | Native scrolling is kept on purpose |
| Lottie, video | Cannot react to the demos or the visitor |
| WebGPU | WebGL2 does everything needed and reaches more devices |

The reasoning is in [design-decisions.md](./design-decisions.md).

## Tools used while building

| Tool | Version | For |
|---|---|---|
| Playwright | 1.58.2 | Screenshots and interaction checks |
| Vitest | 3.2.6 | Existing unit tests |
| ESLint | 9.32.0 | Code checks |
| axe-core | 4.14.1 | Accessibility audit. Run from outside the repository, not installed. |
| esbuild | 0.25.12 | Measuring the engine by itself |
| Claude Code | | Research, implementation and documentation, directed by the project owner |
