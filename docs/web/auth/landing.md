# Public Landing Page

**Route:** `/`  
**File:** `apps/web/src/features/auth/Landing.tsx`, with its parts in `apps/web/src/features/auth/landing/`

The public entry point. It needs no session, and sends signed-in visitors to `/dashboard`.

## Parts

| File | What it does |
|---|---|
| `Hero.tsx` | Headline and the server rack. Each rack unit has a switch that powers it off and slides it out. |
| `Scenes.tsx` | The seven product sections and deployments: words, a 3D model and a console showcase each. |
| `showcases/` | The console showcases. Each plays a real task from the console with an animated cursor. |
| `DemoFrame.tsx` | Frames a showcase: lazy loading, scaling, the 3D swing on scroll, Pause and Play. |
| `stage/` | The 3D engine and the models. |
| `Steps.tsx` | The three steps, read beside a radar dish. |
| `Access.tsx`, `Closing.tsx` | Device approval and teammate locks to try out, source and licence, sign-up form and footer. |
| `Dock.tsx` | The floating section rail on wide screens. |
| `landing.css` | The page's own colours: night, day and the lockdown red. |

## The 3D stage

One transparent WebGL2 canvas sits behind the whole page. `<StageSlot id="…">` marks where a model belongs and the engine keeps it there as the page scrolls. There is no 3D library and nothing to download: `stage/models.ts` builds every model from code the first time it comes near the window.

Every model is made of solid pieces, so all of them can fail the way the Auto-Medic solid does. A showcase drives its model through `useStage()`:

```ts
stage.set("automedic", { heat: 1, distort: 1, shake: 1 }); // failing
stage.set("automedic", { heal: 1, particles: 1 }); // repaired from the bottom up
stage.setGroup("rack", 2, { on: 0, slide: 0.4 }); // one part of a model
```

The canvas lowers its resolution before it drops frames, stops drawing in a background tab, and draws only on change when the visitor prefers reduced motion. Without WebGL2 the slots disappear and the page still works.

## Showcases

- Each is drawn at a fixed width and scaled to fit. On a phone it stays readable and the view follows the demo cursor. Visitors can also swipe it.
- `useDemoRunning()` is true while the showcase is on screen and not paused. The sequence restarts when it becomes true again.
- `cursorAt()` gives the position of a control for the cursor. Use it instead of `getBoundingClientRect()`, which is wrong inside a scaled and tilted frame.
- The contents are `inert`. `DemoFrame`'s `label` describes the showcase to screen readers.
- With reduced motion, showcases wait for the visitor to press Play.
- All data in them is made up and labelled "Example data".

To add a section, build a model in `stage/models.ts`, add its angle and size to `SCENES` in `stage/engine.ts`, write the showcase, and add both to `Scenes.tsx` and `Dock.tsx`.
