# Intro Animation

Source: `LandingIntro.tsx`, `mosaic.ts`, `Tiles.tsx`, `LandingPage.tsx` in
`apps/web/src/features/landing-intro/`.

---

## 1. Scroll model

The intro is a `520vh` tall block containing a `position: sticky` stage one screen high.
`framer-motion`'s `useScroll` reports progress `p` from `0` (block top at screen top) to
`1` (block bottom at screen bottom), so the scroll distance is `420vh`.

The original page follows with `margin-top: -100vh`, which makes it slide over the last
screen of the stage. It begins to enter at about `p = 0.76`.

### Timeline

Defined in the `AT` constant in `LandingIntro.tsx`.

| Progress `p` | Beat |
|---|---|
| on load | Guides and letters enter over 1.8 s (time-based, not scroll-based) |
| 0.00 – 0.06 | Tagline fades out |
| 0.02 – 0.40 | `sweep`: letters break up, squares fly, mosaic forms |
| 0.42 – 0.55 | `zoom`: scale from 1 to the layout's zoom (1.55 landscape, 1.4 portrait), smoothstep |
| ≥ 0.545 | Units start flipping on timers |
| 0.545 – 0.67 | Grid at rest and clickable |
| 0.67 – 0.80 | Opening box grows and turns; word and icons stay up |
| ≈ 0.76 – 1.00 | Original page rises over the stage |

`span(p, [from, to])` converts progress into a clamped 0–1 value for each beat.

---

## 2. Canvas renderer (`mosaic.ts`)

### 2.1 Preparing a scene

`buildScene(width, height, layout)` runs once per window size.

1. The font size is the smaller of "wordmark fills 80% of the width" and "half the
   height". Letters are drawn in `Arial Black` (fallback Helvetica/Arial), condensed to
   95%.
2. Each letter is drawn alone on an off-screen canvas. It is cut into squares of side
   `fontSize / 11`; a square is kept if the pixel at its centre is inked.
3. All grid units are sorted left to right with slight stable noise, then divided into
   five equal shares. Letter 1 gets the leftmost share, letter 5 the rightmost.
4. Within a share, each unit takes one square of its letter, sampled evenly across the
   letter. Squares no unit needs are "leftovers".

Randomness inside the renderer uses `noise(x, y, salt)`, a stable hash, so a frame looks
the same every time it is drawn.

### 2.2 Per-letter timing

All values are fractions of `sweep`.

| Constant | Value | Meaning |
|---|---|---|
| `LETTER_STEP` | 0.145 | Delay between one letter starting and the next |
| `SLICE` | 0.05 | Time the white cut lines take to appear |
| `SPREAD` | 0.12 | Random spread of departure times within a letter |
| `FLIGHT` | 0.22 | Duration of one square's flight |

Letter `i` starts at `i × LETTER_STEP`. The last letter starts at 0.58 and every flight
has landed by 0.97.

> If you change these, keep `4 × LETTER_STEP + SLICE + SPREAD + FLIGHT ≤ 1`, otherwise
> some squares never land.

### 2.3 What one frame draws, in order

1. White background.
2. Guide lines (fade out as `sweep` begins).
3. Letters that are still whole or being sliced.
4. Squares waiting to leave, and leftovers shrinking and drifting left.
5. Flights, ordered by departure time so later fliers pass over landed units. Each
   interpolates position and size with ease-in-out. Between 30% and 75% of the flight the
   black square cross-fades into its slice of the block image.
6. A 22% dark overlay on the block under the pointer.

A unit that has not got its image yet is drawn light grey (`#D4D6D9`).

### 2.4 Image preparation

`renderArt(image, width, height)` crops each image to its block once (centre crop, like
`object-fit: cover`) and multiplies it by a very light tint (`#EEF0F3`) so that white
unit lines stay visible against pale screenshots. The cached bitmap is sized at
`min(2.4, devicePixelRatio × zoom)` for sharpness after zooming.

`drawSlice` copies the part of that bitmap belonging to one unit. The same function
paints the front face of each flip card, so card and mosaic match exactly.

### 2.5 Canvas sizing

The canvas backing store uses `devicePixelRatio`, capped at 2. Redraws happen when
scroll progress changes, during the entrance, when an image loads, and on hover. Nothing
runs continuously.

---

## 3. Flips

### 3.1 The card

`FlipUnit` places a card exactly over one zoomed unit. The front is the image slice; the
back is the content. Turning takes 700 ms. A card is fully hidden while not shown, and
stays visible long enough to finish turning back.

| Back face | Look |
|---|---|
| `LogoCard` | Round ServX logo on white |
| `LetterCard` | White letter on black |
| `FeatureCard` | Black icon on white; on hover or focus it inverts and shows the name. The name is always visible below the `md` breakpoint. |

### 3.2 Scheduling (`useFlips`)

- Ten cards turn up in a random order: 1 logo, 5 letters, 4 icons. The first after
  250 ms, then one every 170 ms.
- Auto-Medic (`HERO`) always holds one of the four icon places.
- Afterwards, every 2.2 s one other icon turns back; 800 ms later a feature that was not
  showing turns up at its own unit.
- An icon under the pointer is never turned away.
- Scrolling back before the zoom ends resets the sequence.

---

## 4. The opening box

`OpeningBox` starts as the Auto-Medic unit and, between `p = 0.67` and `0.80`,
interpolates its left, top, width and height to the full screen while rotating from 0° to
180° on the Y axis. At the midpoint it is edge-on, so it briefly looks like a thin
sliver; this is expected. The original Auto-Medic card is hidden while it runs.

---

## 5. Interactions

| Action | Result |
|---|---|
| Hover a picture (from mosaic complete until the box opens) | Pointer cursor; that picture dims |
| Click a picture | It grows to full screen, the page jumps to the section it came from, then the overlay fades. Pictures with no section go to the top of the original page. |
| Hover or focus an icon card | Card turns black and shows the feature name |
| Click an icon card | The card flips while growing, then the page jumps to the feature's section |
| Sign in (top right, intro only) | Goes to `/auth` |

### Section jumps

`goTo` in `LandingPage.tsx` scrolls instantly to the section, then watches the page with
a `ResizeObserver` for 2.5 s and re-aligns while demos load and change height. Any
wheel, touch, pointer or key input stops this at once.

---

## 6. Accessibility

- With **reduced motion** enabled, the animation is replaced by a static 3×3 grid of the
  nine features, and clicks jump directly without the growing overlay.
- Icon cards are real buttons with labels and visible focus styles. They are removed from
  the tab order when not clickable.
- The canvas is hidden from assistive technology; a screen-reader heading names the page.
- Clicking pictures is pointer-only. Keyboard users reach features through the icon
  cards, which rotate, or through the original page below.
