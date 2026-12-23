# The twelve 3D models

**Code:** `apps/web/src/features/auth/landing/stage/models.ts`

The page is built on one idea, set by the original Auto-Medic section: a solid object that visibly breaks when the system breaks, and repairs itself when the fix ships. These models give that idea a different shape for each part of ServX. The shape always comes from the subject.

## Overview

| Model | Section | Why this shape | What breaks or changes |
|---|---|---|---|
| Server rack | Hero | The thing ServX looks after | A unit loses power and slides out |
| Faceted solid | Auto-Medic | The original model | Turns red, buckles and splits, then heals upwards |
| Four discs | Databases | Disk platters, and the usual symbol for a database | A disc lights and spins for each connection |
| Cube of shards | Hosting | Services scattered over several hosts | Bursts while disconnected, assembles when the key connects |
| Armoured globe | Global Ops | A system spread around the world | Plates lift off a red core during lockdown |
| Padlock | Kill switch | A repository that is or is not secured | Sprung open and red, then snaps shut |
| Branch graph | GitHub | A Git history | One contributor's branch turns red and breaks off |
| Puzzle cube | Attack Paths | Finding a route through layers | Layers turn as steps finish; the route glows red |
| Radar dish | Three steps | Watching everything from one place | Panels turn red and come apart, then heal as you read the third step |
| Bank vault | Access | A way in that someone has to open | Approve draws the bolts and swings the door; Deny turns it red |
| Rocket | Deployments | A deploy is a launch | A failed build splits it at the joints; a good one lights the engines and it flies |
| ServX mark | Sign up | The logo | Assembles as it scrolls in |

## Measurements

Counted from the built geometry. Build time is the median of five runs in Node.js 22 on the development container, so expect other numbers in a browser and longer times on a phone.

| Model | Triangles | Buffer | Independent pieces | Build time |
|---|---:|---:|---:|---:|
| Server rack | 16,200 | 2,278 KB | 11 | 45 ms |
| Faceted solid | 1,040 | 146 KB | 91 | 6 ms |
| Four discs | 15,408 | 2,167 KB | 55 | 42 ms |
| Cube of shards | 1,956 | 275 KB | 124 | 29 ms |
| Armoured globe | 9,984 | 1,404 KB | 1,281 | 36 ms |
| Padlock | 3,856 | 542 KB | 52 | 13 ms |
| Branch graph | 16,704 | 2,349 KB | 14 | 65 ms |
| Puzzle cube | 8,748 | 1,230 KB | 27 | 25 ms |
| Radar dish | 8,336 | 1,172 KB | 145 | 29 ms |
| Bank vault | 21,560 | 3,032 KB | 143 | 78 ms |
| Rocket | 10,320 | 1,451 KB | 117 | 36 ms |
| ServX mark | 1,172 | 165 KB | 146 | 3 ms |
| **Total** | **115,284** | **15.9 MB** | | |

The buffers are memory on the visitor's device, not downloads (1 KB = 1,024 bytes here). "Independent pieces" includes the repair particles: 70 in the solid, 60 in the cube, 50 in the discs, padlock and dish, and 40 in the mark.

## Building blocks

All models are assembled by a small `Mesh` class.

| Method | Makes | Used for |
|---|---|---|
| `box` | A box with rounded edges. The edges catch the light, which is what makes a part look machined. | Rack, puzzle cube, padlock body |
| `lathe` | A solid turned around an axis | Discs, bolts, rings |
| `sphere` | A sphere | Branch nodes, lamps, the globe's core |
| `tube` | A round bar along a path | Padlock shackle, branches |
| `piece` | Any set of triangles that moves as one | Shards, plates, the mark |
| `particles` | Small sparks for repairs | Six of the models |
| `turned` | Turns everything drawn inside it about a point | Dish tilt, vault rods, rocket fins |

Each piece can say how much it belongs to the fault (`hot`), which `group` it is in, whether it is a `light`, how much `metal` it has and which `bond` keeps it attached to its neighbours.

Randomness comes from a seeded generator, so every visitor gets the same model.

## Model by model

### Server rack (`rack`)

- Five units, groups 0–4, in a cabinet of four posts and two plates. The cabinet is group 5 and never switches off.
- Units alternate between eight drive bays and a vented front with a status bar.
- Each unit is bonded, so a burst separates whole servers and not loose screws.
- It slides forwards (`z`), where every other model slides up.

### Faceted solid (`automedic`)

This is the model the rest of the page follows, rebuilt to behave like the original.

| | Original | Now |
|---|---|---|
| Shape | Icosahedron | The same twenty faces, each cut into its own shard |
| Failing | Red, distorting and shaking | The same, and the faces also part to show a light inside |
| Healing | Teal wipe from the bottom to the top | The same, with a bright line at the front |
| Particles | Fly into the core | The same |
| Colours | Recalculated on the CPU every frame | Calculated in the shader |
| Reflections | Photograph downloaded from a CDN | Generated in the shader |

### Four discs (`database`)

- Each disc is a group with a chrome face, a teal seam, three grooves and eighteen rim lamps.
- Lit discs keep turning, in alternating directions (`spinLit`).
- The demo connects three databases in turn, so the fourth disc stays dark.

### Cube of shards (`hosting`)

- Starts as one cube. The largest remaining piece is cut by a random plane near its middle, again and again, until there are about 64 convex shards.
- `slice()` splits each face at the plane and closes both halves with a new face. New faces are teal, so the inside only shows when the cube is broken.
- Shards are drawn at 98.5% size, which leaves the hairline cracks that are visible when the cube is whole.

### Armoured globe (`globalops`)

- An icosahedron divided three times gives 1,280 plates.
- A plate is land if it falls inside one of twenty hand-placed ellipses. Land is raised and chrome; sea is dark. Continents are therefore approximate on purpose.
- Eight small groups of lit plates mark example regions.
- The red core is only seen when the plates lift.

### Padlock (`vscode`)

- The shackle is group 1 and moves on its own. The lamp under the keyhole is group 2.
- One end of the shackle is shorter, as on a real padlock, so it can be seen to leave its hole.

### Branch graph (`github`)

- Main is group 0. Two branches are groups 1 and 2. Group 3 is the contributor whose access is removed.
- Bars follow a smoothstep curve, the way Git graphs are usually drawn.

### Puzzle cube (`attackpath`)

- Twenty-seven rounded blocks with raised stickers. The three layers are groups 0–2 and turn by a quarter each.
- Seven blocks form the route. Only they respond to `heat`.

### Radar dish (`radar`)

- The dish is a parabola made of 48 panels in three rings, the way a real one is put together. Only the panels carry the fault.
- Yoke and dish are group 1 and sweep round the pedestal (`sweep: 1`). `spin` sets how fast.
- `Steps.tsx` drives it from the step in the middle of the window: slow and white, fast and red, then healing.

### Bank vault (`vault`)

- The door is group 1 and the bolts and wheel are group 2. Both turn about the hinge, which is the scene's `pivot`.
- The bolts use `slide`. The wheel has `act: ROLL`, so the same value turns it instead of moving it.
- Order matters: bolts first and door 650 ms later on Approve, door first and bolts 500 ms later when it closes.
- The deposit boxes behind the door are only seen when it is open.

### Rocket (`rocket`)

- Pad and tower are group 0, the rocket 1, its fire 2 and the holding arms 3.
- Each stage is its own solid, so a failed launch breaks at the joints.
- Fire has `act: FLAME`: the shader stretches it down from the nozzle by the group's `on`, with a flicker.
- `DeployShowcase.tsx` moves groups 1 and 2 together with an accelerating curve. With reduced motion the engines light but it stays on the pad.

### ServX mark (`mark`)

- Follows the strokes of `public/Servx.webp`, measured in the logo's own pixels, as a ribbon with depth.
- Cut into short segments so the mark can assemble itself.

## Adding a model

1. Add its name to `SceneId`.
2. Write a function that takes a `Mesh`, and add it to `BUILD`. Keep it inside a sphere of radius 1.
3. Give it an angle, size, idle movement and entrance (`enter`) in `SCENES` in `engine.ts`.
4. Put a `<StageSlot id="…">` in a section and drive it with `useStage()`.

Check it whole, burst (`shatter: 1`) and failing (`heat: 1, distort: 1`), on both a dark and a light section.
