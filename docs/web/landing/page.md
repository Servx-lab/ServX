# The landing page: implementation

**Route:** `/` · **Entry:** `apps/web/src/features/auth/Landing.tsx` · **Parts:** `apps/web/src/features/auth/landing/`

For a short overview see [docs/web/auth/landing.md](../auth/landing.md). For what was added, removed and replaced see [changes.md](./changes.md).

## Structure

```text
Landing                     sends signed-in visitors to /dashboard
└─ Stage                    one 3D canvas for the page
   └─ Page                  tone, lockdown, header
      ├─ Dock               section rail, wide screens only
      ├─ Hero               headline, rack, switches
      ├─ AutoMedicScene ┐
      ├─ DatabaseScene  │
      ├─ HostingScene   │   words + model + console demo
      ├─ GlobalOpsScene │   (Scenes.tsx)
      ├─ KillSwitchScene│
      ├─ GitHubScene    │
      ├─ AttackPathScene┘
      ├─ Steps              connect, defend, heal: read beside a dish that follows along
      ├─ Access             approve a device
      ├─ Teammates          lock out a teammate (Access.tsx)
      ├─ Source             source and licence (Access.tsx)
      ├─ DeployScene        words + model + console demo (Scenes.tsx)
      └─ Closing            sign-up form, ServX mark, footer
```

### Layers

| `z-index` | What |
|---|---|
| 0 | Day and lockdown grounds |
| 1 | 3D canvas |
| 10 | Page content |
| 30 | Header |
| 40 | Dock |
| 50 | Skip link, while focused |

The canvas ignores the pointer, so it can sit behind text and buttons without blocking them.

## One section, one window

From 1,024 × 600 px, every section is exactly as tall as the window, and scrolling snaps from one to the next. Smaller windows cannot hold a whole section, so they scroll freely.

- **Stops.** Every element with `landing-stop` is a place to rest. Three steps has one for each step, while its heading and dish stay put. There are 16 in all.
- **Snapping** is CSS: `scroll-snap-type: y mandatory` and `scroll-snap-stop: always`, at the end of `landing.css`. It covers touch, keys and resizing.
- **Wheel and touchpad** go through `useMagnet()` in `magnet.ts`, because CSS lets a short swipe fall back to where it started. One swipe is one stop, however hard it is.
- **Demos** are scaled to the height that is left as well as the width, in `DemoFrame.tsx`.
- **Models** shrink away as their slot leaves the window, so a neighbour's model never hangs into the section being read.
- The limit is written twice: in `landing.css` and in `useFits()` in `parts.tsx`. Change both.
- Do not put a transform around a `landing-stop`. It moves the place where the browser snaps.

The sign-up section may grow past the window when its form shows a message. It then scrolls to its edge before the page moves on.

## Tones

The page has two grounds, and a third for emergencies. The colours are defined in `landing.css` and used as `var(--l-…)`.

| Token | Night | Day | Lockdown |
|---|---|---|---|
| `--l-bg` ground | `#000000` | `#ffffff` | `#000000` |
| Light in the background (`.landing-ground`) | None | None | `#7a0f15`, behind the demo only |
| `--l-fg` text | `#f5f5f5` | `#0a0a0a` | `#fff1f0` |
| `--l-muted` secondary text | `#a8a8a8` | `#525252` | `#f0b4b1` |
| `--l-line` borders | `#292929` | `#dedede` | `#6b2226` |
| `--l-accent` accent | `#24d5de` | `#00646d` | `#ff8078` |
| `--l-panel` panels | `#0a0a0a` | `#ffffff` | `#2a070a` |

**How a tone changes.** Every section has `data-tone="night"` or `"day"`, and always keeps the colours of its own tone. An `IntersectionObserver` watches a line across the middle of the window. When a section crosses it, its tone goes on the root element, the ground behind the page fades, and the 3D lighting follows through `stage.setNight()`.

**Why only the ground fades.** The grounds are fixed layers, and only their opacity changes, which the graphics card does alone. The colours themselves used to fade on the root element. That made the browser restyle every element on the page in every frame, and was the main reason section changes stuttered. Do not bring it back.

**Lockdown** applies when the Global Ops demo is in lockdown **and** that section is the current one. Scrolling away always clears it.

## Type and layout

- Headlines use Archivo Variable at 125% width and weight 800, already bundled with the site.
- Sizes are fluid: `clamp(2.75rem, 4.7vw, 5rem)` in the hero and `clamp(2.1rem, 4.4vw, 4rem)` in sections.
- Content is at most 1,400 px wide. From 1,024 px there is extra space on the left for the dock.
- Below 1,024 px everything is one column: words, model, demo.

No two neighbouring sections share a layout, which keeps a long page from feeling repetitive:

| Section | Tone | Layout from 1,024 px |
|---|---|---|
| Hero | Night | Words left, rack right |
| Auto-Medic | Night | Heading on top; model 4 columns, demo 8 |
| Databases | Day | Words 7, model 5; demo full width below |
| Hosting | Night | Heading on top; demo 8, model 4 |
| Global Ops | Night | No model: heading and three points in short lines, then the demo as large as fits |
| Kill switch | Day | Words over model in 4; demo 8 |
| GitHub | Day | Wide heading; model 3, demo 9 |
| Attack Paths | Night | Words over model in 5; demo 7 |
| Access | Day | Words beside the vault, two device panels below; teammates and source have a window each |
| Sign up | Night | Words over the mark in 7; form 5 |

## Motion

| Movement | Trigger | Detail |
|---|---|---|
| Rack grows and drifts, words fade | Scrolling the hero | Follows the hero out of the window |
| Heading words tip up | First time in view | 0.8 s each, 45 ms apart |
| Demo panels make their entrance | Their section arrives; scroll position in small windows | One per section, listed below, 1.1 s |
| Models arrive | Coming into view | One way per model, listed below |
| A section sinks away | Its end passes 62% of the window | Tips back 16°, shrinks to 80% and fades |
| A bar of light crosses the window | Leaving the hero for the first time, once per load | 0.95 s, upwards |
| Models follow the mouse | Mouse only | Up to 0.2 radians |
| Panel is knocked | Something breaks | 460 ms |
| Red light behind the demo | Lockdown | 0.25 s in, 0.7 s out, glow pulses every 1.2 s |

### Entrances

| Section | Panel | Heading words | Model |
|---|---|---|---|
| Auto-Medic | `swing`: turns from its model | Tip up | Pulls itself together |
| Databases | `shutter`: opens from a line | From the left | Drops in, spinning |
| Hosting | `swing` | Out of the distance | Bursts inwards from far apart |
| Global Ops | `horizon`: stands up from the floor | Drop | None |
| Kill switch | `iris`: opens like a lens | From the right | Falls in, tilted |
| GitHub | `slide`: from the side | From the left | Swings in from the left |
| Attack Paths | `flip`: turns over like a card | Out of the distance | Tumbles closer |
| Three steps | Cards beside a dish that stays put | From the right | Rises |
| Access | None | Tip up, then from the left | Rolls in like a wheel |
| Deployments | `lift`: from underneath | Drop | Rises with its pad |

- Panel entrances are in `ENTER` in `DemoFrame.tsx`. Where sections snap, they run to the end once 60% of the panel is in view, and play again on the next visit. In smaller windows they follow the scroll and play backwards on the way up.
- Heading entrances are in `WORDS` in `parts.tsx`. They play on every visit where sections snap, and once elsewhere.
- Model entrances are `enter` in `SCENES` in `stage/engine.ts`. They depend on `apart`, which is 0 when the model is in view.
- `<Section>` in `parts.tsx` does the exit. It moves an inner wrapper, not the section, so links and the dock still find the right place.

With `prefers-reduced-motion`, the entrances, exits, light bar, knocks and pulse are off, models are still and demos wait for Play.

### Which side a model stands on

Each visit deals every section a side, left or right, by chance. The same side never comes up three times running, and it does not change until the page is loaded again. `sides.ts` holds the draw.

A mirrored section runs its columns from the right on wide screens (`.landing-swap` in `landing.css`). Its model turns to face the words, and its panel and heading come in from the opposite side. The order in the page stays the same, so keyboards and screen readers are not affected. The hero keeps its rack on the right, because its switches hang from that edge. On narrow screens everything is one column.

To add a section, give its grid the class `landing-swap` and list it in `WRITTEN` in `sides.ts` with the side it is written for.

## Hero

The rack is interactive, and it demonstrates the product's main promise: switching a system off.

- Five real `role="switch"` buttons, labelled with the system and its host.
- Turning one off sets `on: 0, slide: 0.42` on that rack unit. It loses its lights and slides out.
- One more button switches everything off, or back on.
- On wide screens the switches hang off the rack. After each frame, `stage.project()` gives the position of each unit's edge and the matching switch moves there.
- The rack sways slightly, so while the pointer is over any switch they all hold still. Without this, a moving target would be hard to press.
- On small screens, and without WebGL, they are an ordinary list.

The systems are invented. The list is named "Example stack" for screen readers; the visible label was removed on 24 December 2026 at the owner's request.

## Access

Visitors answer a sign-in request as the main device. Approve or Deny changes the second panel, which is a polite live region, so the outcome is announced. It shows ServX's device approval without needing an account. The vault beside it opens or turns red with the answer.

Below it, **Lock out anyone in one click** is the access control section of the original landing with locks that work. Each button names the person it acts on, and the count is a polite live region.

## Dock

The rail on the left is the idea from the earlier page, rebuilt on the Scrollspy component already in the repository. It opens on hover or keyboard focus, marks the current section and moves focus to the section it scrolls to. It is hidden below 1,024 px. On dark ground it has a white outline, which fades out on light ground.

## Sign-up

`SignUpBlock.tsx` is shared with `/auth`. Both set it on `data-sheet="night"` (in `index.css`), which gives the form the page's night colours: black, white and teal.

## Claims

Text on this page follows the rules in `apps/web/PRODUCT.md`:

- "Source is public" and "source available", never "open source"
- No invented customers, numbers or quotes
- Everything made up is labelled as an example

## Changing the page

| To… | Edit |
|---|---|
| Change words | `Hero.tsx`, `Scenes.tsx`, `Steps.tsx`, `Access.tsx`, `Closing.tsx` |
| Change colours | `landing.css`, then check contrast in all three tones |
| Reorder sections | `Landing.tsx` and `Dock.tsx`, and check that tones still alternate well |
| Change a demo | `showcases/`; see [console-demos.md](./console-demos.md) |
| Change a model | `stage/models.ts`; see [3d-models.md](./3d-models.md) |
