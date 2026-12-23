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
      ├─ Access             approve a device yourself; source and licence
      └─ Closing            sign-up form, ServX mark, footer
```

### Layers

| `z-index` | What |
|---|---|
| 0 | Background glow |
| 1 | 3D canvas |
| 10 | Page content |
| 30 | Header |
| 40 | Dock |
| 50 | Skip link, while focused |

The canvas ignores the pointer, so it can sit behind text and buttons without blocking them.

## Tones

The page has two grounds, and a third for emergencies. The colours are defined in `landing.css` and used as `var(--l-…)`.

| Token | Night | Day | Lockdown |
|---|---|---|---|
| `--l-bg` ground | `#060b14` | `#e4ebf1` | `#1a0305` |
| `--l-glow` light in the background | `#0d2a3a` | `#f8fbfd` | `#6d0d12` |
| `--l-fg` text | `#eef4fa` | `#0a1320` | `#fff1f0` |
| `--l-muted` secondary text | `#a3b4c8` | `#43536a` | `#f0b4b1` |
| `--l-line` borders | `#22324a` | `#b9c6d3` | `#6b2226` |
| `--l-accent` accent | `#24d5de` | `#00646d` | `#ff8078` |
| `--l-panel` panels | `#0c1524` | `#f4f8fb` | `#2a070a` |

**How a tone changes.** Every section has `data-tone="night"` or `"day"`. An `IntersectionObserver` watches a line across the middle of the window. When a section crosses it, its tone goes on the root element, and the 3D lighting follows through `stage.setNight()`.

**Why the whole page changes at once.** If each section had its own background, a hard edge would scroll past, and the fixed canvas could not match both halves. With one tone for the window, text always has the contrast it was designed for.

**How the colours fade.** Browsers cannot animate an ordinary custom property, because they do not know it is a colour. `@property` registers each token as a `<color>`, and one `transition` on the root fades them all.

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
| Global Ops | Night | Large globe behind the heading; demo full width |
| Kill switch | Day | Model 5, words 7; demo full width below |
| GitHub | Day | Wide heading; model 3, demo 9 |
| Attack Paths | Night | Words over model in 5; demo 7 |
| Access | Day | Two device panels; source and licence below |
| Sign up | Night | Words over the mark in 7; form 5 |

## Motion

| Movement | Trigger | Detail |
|---|---|---|
| Hero words rise in | Page load | 1.1 s, staggered |
| Rack grows and drifts, words fade | Scrolling the hero | The hero is 150% of the window and sticky |
| Heading words tip up | First time in view | 0.8 s each, 45 ms apart |
| Demo panels swing up | Scroll position | 26° to 0° with a spring |
| Models assemble | Coming into view | 80% apart to whole |
| Models follow the mouse | Mouse only | Up to 0.2 radians |
| Panel is knocked | Something breaks | 460 ms |
| Page turns red | Lockdown | 0.25 s in, 0.7 s out, glow pulses every 1.2 s |

With `prefers-reduced-motion`, the scroll-linked movements, knocks and pulse are off, models are still and demos wait for Play.

## Hero

The rack is interactive, and it demonstrates the product's main promise: switching a system off.

- Five real `role="switch"` buttons, labelled with the system and its host.
- Turning one off sets `on: 0, slide: 0.42` on that rack unit. It loses its lights and slides out.
- One more button switches everything off, or back on.
- On wide screens the switches hang off the rack. After each frame, `stage.project()` gives the position of each unit's edge and the matching switch moves there.
- The rack sways slightly, so while the pointer is over any switch they all hold still. Without this, a moving target would be hard to press.
- On small screens, and without WebGL, they are an ordinary list.

The systems are invented and labelled "Example stack".

## Access

Visitors answer a sign-in request as the main device. Approve or Deny changes the second panel, which is a polite live region, so the outcome is announced. It shows ServX's device approval without needing an account.

## Dock

The rail on the left is the idea from the earlier page, rebuilt on the Scrollspy component already in the repository. It opens on hover or keyboard focus, marks the current section and moves focus to the section it scrolls to. It is hidden below 1,024 px.

## Sign-up

`SignUpBlock.tsx` is unchanged and shared with `/auth`. It sits in a `data-sheet="white"` card, which gives it the console's light tokens on a dark page.

## Claims

Text on this page follows the rules in `apps/web/PRODUCT.md`:

- "Source is public" and "source available", never "open source"
- No invented customers, numbers or quotes
- Everything made up is labelled as an example

## Changing the page

| To… | Edit |
|---|---|
| Change words | `Hero.tsx`, `Scenes.tsx`, `Access.tsx`, `Closing.tsx` |
| Change colours | `landing.css`, then check contrast in all three tones |
| Reorder sections | `Landing.tsx` and `Dock.tsx`, and check that tones still alternate well |
| Change a demo | `showcases/`; see [console-demos.md](./console-demos.md) |
| Change a model | `stage/models.ts`; see [3d-models.md](./3d-models.md) |
