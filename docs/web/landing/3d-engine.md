# The landing page's 3D engine

**Code:** `apps/web/src/features/auth/landing/stage/`

| File | Lines | Job |
|---|---|---|
| `models.ts` | 810 | Builds all twelve models from code |
| `shaders.ts` | 244 | GLSL for the models, their shadows and the floor |
| `engine.ts` | 700 | Set-up, animation, placement on the page and drawing |
| `word.ts`, `word-outline.ts` | 99 | The name in the [opening](./opening.md) |
| `Stage.tsx` | 61 | React bindings: `<Stage>`, `<StageSlot>` and `useStage()` |

The models themselves are described in [3d-models.md](./3d-models.md).

## What it has to do

1. Show a different 3D model in each section, and let every one of them **break and repair itself** the way the original Auto-Medic solid does.
2. Appear with the page. No model file, HDR image, decoder or script may be fetched from another server.
3. Never blank the page. If 3D cannot run, the words and the console demos must still work.
4. Follow the page's own layout, so a section can be rearranged in Tailwind without touching 3D coordinates.

## The approach in one paragraph

One transparent WebGL2 canvas is fixed behind the whole page. Each section contains an empty `<div>` (a *slot*) where its model belongs. On every frame the engine reads the slot's position with `getBoundingClientRect()` and draws the model there. Each model is one vertex buffer made of many small solid *pieces*, and the vertex shader moves whole pieces, so shattering costs the same as standing still.

```text
React section ── <StageSlot id="hosting">  ──►  where to draw
console demo ─── stage.set("hosting", …)  ──►  what state to be in
                                                 │
requestAnimationFrame ─► step() eases state ─► place() finds the slot
                                                 │
                    shadow pass ─► model pass ─► floor shadow
                                                 │
                              onFrame() ─► DOM labels follow the model
```

## Using it from React

```tsx
import { Stage, StageSlot, useStage } from "./stage/Stage";

<Stage>                                    {/* once, around the whole page */}
  <StageSlot id="hosting" className="h-[600px] lg:col-span-4" />
</Stage>;

const stage = useStage();
stage.set("hosting", { shatter: 1 });      // burst apart
stage.set("hosting", { shatter: 0 });      // pull back together
stage.setGroup("rack", 2, { on: 0, slide: 0.42 }); // power off and pull out unit 2
```

### `stage.set(id, target)`: the whole model

Every value eases towards its target. Callers never animate by hand.

| Field | Range | Meaning |
|---|---|---|
| `heat` | 0–1 | Failing. The fault pieces turn red and are pushed out of place. |
| `shatter` | 0–1 | Pieces fly outwards, each spinning on its own axis |
| `heal` | 0–1 | A repair front that climbs from the bottom to the top |
| `distort` | 0–1 | The skin buckles |
| `shake` | 0–1 | The whole model trembles |
| `spin` | 1 = idle | Multiplies the idle turning speed |
| `particles` | 0–1 | Teal sparks streaming into the core |

### `stage.setGroup(id, group, target)`: one part of a model

Groups 0–6 belong to the model. Group 7 is reserved for the repair particles.

| Field | Meaning |
|---|---|
| `on` | Lamps and surface brightness; 0 is powered off |
| `glow` | Teal light added to the group |
| `twist` | Rotation around the model's vertical axis, in radians |
| `slide` | Movement along the model's slide direction (up, forwards for the rack, sideways for the vault's bolts). It is applied before `twist` |

### Other calls

| Call | Use |
|---|---|
| `setNight(boolean)` | Fades the lighting between the dark and light sections |
| `project(id, [x, y, z])` | Screen position of a point on a model. The hero's switches use it to stay attached to the rack. |
| `onFrame(fn)` | Runs after each drawn frame; returns an unsubscribe function |

## How a frame is drawn

`frame()` runs once per animation frame:

1. **Skip if nothing can have changed.** With reduced motion, drawing stops 1.6 seconds after the last scroll, resize or state change.
2. **Check the speed.** `watchSpeed()` lowers the resolution if frames are slow (see below).
3. **Find the visible slots.** A model is drawn when its slot is within 12% of a window height of the screen.
4. **Prepare the next model.** One model within 1.5 window heights is built per frame, so it is ready before it is needed.
5. **Draw each visible model** in up to three draw calls: its shadow map, the model itself, and its shadow on the floor.

### Easing

Values follow `now += (target - now) * (1 - e^(-dt * rate))`. This gives the same movement at 30, 60 or 120 frames a second. Failing is faster than recovering: `heat` rises at rate 6 and falls at 2.2. The heal front is the exception. It climbs at a constant speed over 1.7 seconds, because an eased front looks as if it stalls near the top.

`dt` is capped at 0.1 seconds so that a stall does not throw the pieces across the screen.

### Placing a model on the page

The camera sits where the plane `z = 0` is exactly two units tall. One unit is therefore half the window height, and converting from CSS pixels needs one division:

```ts
scale = (Math.min(rect.width, rect.height) / H) * cfg.size;
x = ((rect.left + rect.width / 2 - W / 2) / H) * 2;
y = ((H / 2 - rect.top - rect.height / 2) / H) * 2;
```

Because the slot is measured in the same frame that is drawn, there is no second scroll position to fall out of step with. No smooth-scroll library is used. The browser may still move the page between two frames; the canvas is fixed and catches up on the next one.

## The shaders

### Vertex shader: moving pieces

Each vertex carries the centre of its piece and a random number for that piece.

| Attribute | Type | Contents |
|---|---|---|
| `aPos` | 3 floats | Position |
| `aNormal` | 3 floats | Normal |
| `aPiece` | 4 floats | Centre of the piece, random value |
| `aColor` | 4 bytes | Colour, and how much the piece belongs to the fault |
| `aMisc` | 4 bytes | Group, light, metal, act (roll or flame) |
| `aGoal` | 4 floats | Opening only: the point's place in the server its letter becomes |

That is 48 bytes a vertex. From the random value the shader derives a direction, a distance and a spin axis, then moves every vertex of the piece together. Nothing is uploaded again when a model breaks: only a few uniforms change.

Pieces given the same `bond` share a random value and a centre, so parts such as a server's drive bays stay attached to their unit when the rack bursts.

### Fragment shader: polished metal without an image file

Metal looks like metal because of what it reflects. The earlier version downloaded a photograph of a city for this. Here a small function called `studio()` returns the light arriving from any direction:

- a large softbox overhead, one to the left and two narrower ones to the right
- a row of small lights along the horizon
- a coloured kick from below, teal when well and red when failing
- a dark mix for night sections and a bright one for day sections

On top of that:

- **Fresnel clear coat** makes edges catch more light than faces.
- **One key light** with a tight highlight and a real shadow.
- **The healing front** compares each point's height with the front, giving teal below, red above and a bright line between.
- **Tone mapping** uses the five-constant ACES approximation published by Krzysztof Narkowicz (2.51, 0.03, 2.43, 0.59, 0.14), which stops bright reflections from clipping to flat white.
- **Faceted shading** for the Auto-Medic solid takes its normals from `dFdx`/`dFdy`, so its faces stay flat while its skin buckles.

### Shadows

The model is first drawn from the light's position into a depth texture (1024 pixels square, or 512 on small screens). The texture uses `COMPARE_REF_TO_TEXTURE`, so each lookup through `sampler2DShadow` returns a comparison and not a raw depth.

- On the model, nine lookups in a 3×3 grid soften the edge.
- On the floor, sixteen lookups in a spiral, rotated per pixel, give a wide soft shadow. In dark sections it is drawn as coloured light, because a black shadow on a near-black floor cannot be seen.

## Staying fast

| Measure | Detail |
|---|---|
| Resolution cap | 1.75 device pixels per CSS pixel, or 1.5 on windows under 800 px wide |
| Adaptive resolution | After a run of frames slower than 26 ms, quality drops by 0.2, to no less than half |
| Only what is visible | Models away from the screen are not drawn |
| Built on demand | A model's geometry is created the first time its section comes near |
| Background tab | Drawing stops while the tab is hidden |
| First paint first | The canvas starts two frames after the page, so the headline is not delayed |

Quality is not raised again once it has dropped. This avoids a page that keeps switching between sharp and soft.

Measured sizes and build times are in [performance.md](./performance.md).

## When things go wrong

| Situation | What happens |
|---|---|
| No WebGL2 | `attach()` returns false, `<Stage>` sets `data-models="off"`, slots are hidden and the layout closes up |
| A shader fails to compile | The same, with a warning in the console |
| The graphics context is lost | Drawing stops. When the browser restores the context, everything is rebuilt. |
| Reduced motion | Models are shown assembled and still. State changes still happen, because they carry meaning. |

## Limits

- Adding a model means writing code. There is no importer for `.glb` or Spline files.
- All pieces are opaque. There is no glass.
- The quality watcher assumes a 60 Hz target.
- Frame rates have only been seen on software rendering. They still need measuring on real graphics hardware.
- The idle turn has no on-page off switch; it stops only for visitors who ask their system for reduced motion. See [accessibility-and-testing.md](./accessibility-and-testing.md).
