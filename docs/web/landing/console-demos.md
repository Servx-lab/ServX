# The console demos: how they work and what changed

**Code:** `apps/web/src/features/auth/landing/showcases/` and `landing/DemoFrame.tsx`

Each product section on the landing page plays a real task from the signed-in console with an animated cursor. The seven demos were designed and built by hand between June and July 2026. The redesign of 18 December (commit `2bcf71a`) deleted them. They were recovered from the commit before it (`2bcf71a^`) and ported, not redrawn: the screens, steps and order are the originals.

What each demo shows is described in [docs/features/landing-page-showcases](../../features/landing-page-showcases/).

## Why they needed more than copying back

Reading the old code explained most of what felt broken.

| Old behaviour | Effect on a visitor |
|---|---|
| Three demos loaded the Spline runtime, about 2 MB of script | Long wait before the section worked |
| The GitHub demo waited for its Spline model before starting | If the model was slow or failed, the demo never played |
| Models were driven by fake key presses sent to a canvas (`a`, `s`, `q`) | The model could get out of step with the demo |
| The Hosting demo sent its key press to the **first** canvas on the page | With several canvases, the wrong one could receive it |
| Real `a` and `s` key presses outside text fields were blocked for the whole page | Interfered with the keyboard |
| Each demo had its own timers, visibility checks and pause logic | They behaved differently when scrolled away |
| Layouts changed with the window width | Text was cramped on phones and cursor targets moved |
| Avatars were fetched from an external service | Another request that could fail |

## How a demo is put together

```tsx
export const ExampleShowcase = () => {
  const running = useDemoRunning(); // on screen and not paused
  const stage = useStage();         // the 3D model beside it
  const [state, setState] = useState("idle");

  useEffect(() => {
    stage.set("hosting", { shatter: state === "waiting" ? 1 : 0 });
  }, [state, stage]);

  useEffect(() => {
    if (!running) return;
    const abort = new AbortController();
    play(abort.signal).catch(() => undefined); // paused or scrolled away
    return () => abort.abort();
  }, [running]);

  return <div>…the console screen…</div>;
};
```

One effect turns the demo's state into the model's state. Another plays the steps. Because both read the same state, the model cannot get out of step.

### Shared helpers (`showcases/demo.ts`)

| Helper | What it does |
|---|---|
| `useDemoRunning()` | True while the demo is on screen and not paused |
| `useJolt()` | Knocks the whole panel when something breaks. Does nothing with reduced motion. |
| `cursorAt(container, target, offset)` | Where a button is inside its demo, for the cursor |
| `sleep(ms, signal)` | A wait that ends at once when the demo stops |

`cursorAt` matters. `getBoundingClientRect()` gives positions **after** scaling and tilting, so the cursor would miss its buttons. The helper removes the tilt for the length of the measurement and divides out the scale.

### The frame (`DemoFrame.tsx`)

| Feature | Detail |
|---|---|
| Fixed drawing size | Each demo is drawn at one width, so its layout never changes |
| Fitting | Scaled between 0.7 and 1.12 to fit its column |
| Phones | Below 0.7 it stops shrinking. The view follows the cursor, and a visitor who swipes takes over for four seconds. |
| Entrance | Swings up from 26 degrees as it scrolls in, driven by the scroll position |
| Loading | Fetched when it is within 900 px of the window |
| Playing | Runs while at least 35% of it is visible |
| Pause and Play | A real button under each demo |
| Reduced motion | No tilt, and it waits for Play |
| Accessibility | The drawn controls are `inert`; a written label describes the whole demo |
| Honesty | Captioned "Example data" |

## Demo by demo

### Auto-Medic

| Time | State | Panel | Model |
|---|---|---|---|
| 0.0 s | `healthy` | Logs run normally | Slow turn |
| 4.0 s | `corrupted` | Error arrives, analysis fills in, the panel is knocked | Red, buckling, shaking, faces part |
| 7.0 s | `resolving` | Cursor moves to Deploy | Still failing |
| 8.5 s | `healing` | Fix ships | Teal rises, particles stream in |
| 11.0 s | next | The next of four incidents | Whole again |

Changed: the incident counter now carries on when the demo restarts, so visitors do not always see the first one.

### Databases

A loop of about 19.5 seconds for each of MongoDB, PostgreSQL and Firebase: idle (2 s), add (1.5 s), provider (1.5 s), credentials (3.5 s), connecting (1 s), connected (1 s), rename (2 s), search (3 s), results (4 s).

Changed: always three columns; headings use the site's own font, because Bebas Neue came from Google Fonts and is no longer loaded.

### Hosting

Open Render, create and name a key, copy it, paste it into ServX, connect, then eight seconds of live services.

Changed:

- The Spline cube and its simulated key presses are gone.
- The mock Render profile showed a real name and email address. It now shows "Priya Patel" and an `example.com` address.
- The key that is typed is now plainly an example.
- The card behind the dark Render screen no longer shows white corners.

### Global Ops

Choose a teammate, view their session, then start a lockdown that holds for six seconds.

Changed:

- A lockdown now reaches the whole page through `onLockdown`.
- The timer that writes "IP banned" lines is cleared when the demo stops.
- Avatars are initials.
- Its heading moved to the page, where it is a real heading.

> The demo shows DEFCON levels. The current console has maintenance mode and viewing as a teammate, but no control with that name. Add one or adjust the demo, so that the page only shows what exists.

### VS Code

Initialise the kill switch, install `@servx/react`, paste the key into `.env`, run `npx @servx/cli init`, then the link is confirmed for six seconds.

Changed: the window title no longer overlaps the menu, spacing in the code sample is correct, and the `svx_` key is now plainly an example.

### GitHub

Authorise the app, load the charts, change repository, open Manage Access and switch one person off.

Changed: it no longer waits for a 3D model. The light bulb is replaced by a branch graph, because a bulb said little about repositories.

### Attack Paths

Choose a repository, queue a scan, and watch four steps finish 1.5 seconds apart.

Changed: the puzzle cube is kept as an idea and rebuilt. It used to play one fixed animation; now each finished step turns a layer.

### Deployments

A build fails because `DATABASE_URL` is not set, the fix is pushed, and the next build goes live. The rocket breaks, heals and launches in step.

New: it replaces the still log of the original landing and keeps its wording where that was accurate.

## Adding a demo

1. Write the component in `showcases/`, drawn at a fixed width.
2. Mark the cursor element with `data-demo-cursor`, or phones cannot follow it.
3. Read `useDemoRunning()` and stop all work when it is false.
4. Use only invented names, `example.com` addresses and keys that are plainly fake.
5. Load it with `lazy()` in `Scenes.tsx` and wrap it in `<DemoFrame>` with a label that says what happens.
