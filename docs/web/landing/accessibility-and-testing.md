# Accessibility and testing

The target in `PRODUCT.md` is WCAG 2.2 level AA. This page records what was built for it, what was tested and what is still missing.

## Built in

| Need | How it is met |
|---|---|
| Stop moving content | Pause and Play under every demo |
| Less motion | With the system's reduced-motion setting, models are still and assembled, panels do not tilt, and demos wait for Play |
| Keyboard | Skip link, visible focus, dock opens on focus, every control is a real button or link |
| Screen readers | Each demo is one image with a full description. Canvas and slots are hidden, because words say the same. |
| No false controls | Buttons drawn inside demos are `inert` |
| Switch state | Hero switches use `role="switch"` with `aria-checked` |
| Announcements | The result of approving or denying a device is a polite live region |
| Not only colour | Switched-off systems also say "Off" and slide out; the answer shows an icon and words |
| Flashing | The lockdown glow pulses about once in 1.2 seconds, well under three times a second |

## Contrast

Calculated from the colour tokens. Text needs 4.5:1. The lowest value against ground, glow and panel is shown.

| Tone | Text | Secondary text | Accent |
|---|---:|---:|---:|
| Night | 17.6 | 9.1 | 10.8 |
| Day | 15.5 | 6.5 | 5.7 |
| Lockdown | 11.1 | 6.9 | 5.0 |

Borders are deliberately faint, at 1.1 to 1.8. They decorate controls that also have a visible text label, and nothing depends on seeing them.

## Test results

### Automated

| Check | Command | Result |
|---|---|---|
| Types | `npx tsc --noEmit -p apps/web/tsconfig.app.json` | No errors |
| Lint | `npx eslint apps/web/src` | No errors |
| Unit tests | `npm run test:web` | 14 of 14 pass, in 6 files |
| Production build | `npx vite build apps/web --config apps/web/vite.config.ts` | Succeeds |

The unit tests existed before. **None of them covers the new page**, apart from the Scrollspy it uses.

### Accessibility audit

axe-core 4.14.1 on the production build, with the WCAG 2.0, 2.1 and 2.2 A and AA rules and its best-practice rules:

| Window | Motion | Position | Violations | To check by hand |
|---|---|---|---:|---|
| 1280 × 800 | Full | End of page | 0 | 4 contrast |
| 1280 × 800 | Full | Databases | 0 | 11 contrast |
| 1280 × 800 | Full | Sign up | 0 | 4 contrast |
| 1280 × 800 | Reduced | End of page | 0 | 8 contrast |
| 390 × 844 | Reduced | End of page | 0 | 5 label matches |

- **Contrast:** axe cannot judge text over the 3D canvas. The token values above cover the ground colours, but not text that passes over a model.
- **Label matches:** the switches are announced as "orders-api on Render" while the screen shows "orders-api" and "Render". Someone using voice control should say the system's name.

After the second round (three more sections, and an entrance for each) the same five runs again gave **0 violations**. One was found and fixed on the way: the spoken names of the lock buttons did not contain their visible text.

Automated tools find only part of all accessibility problems. No screen reader was used.

### In a browser

Chromium through Playwright, with software rendering:

| Checked | Result |
|---|---|
| 1440, 1200, 820 and 390 px wide | No sideways scrolling, no page errors |
| Hero switches, and switching everything off | Units lose power and slide out |
| Approve and deny a device | The second panel answers |
| Dock links | Scroll to the section and mark it |
| Global Ops lockdown | Red light behind the demo |
| Kill switch, Attack Paths | Play to the end |
| Hosting | Plays through connecting, and the cube comes back together |
| GitHub | Loads the charts, removes access, and the branch breaks off |
| No WebGL2 | Page closes up without models |
| Reduced motion | Still models, demos wait |
| Requests | None to other hosts |
| `/auth` | Looks as before |

### Not tested

- Firefox and Safari
- Real phones and real graphics hardware
- A complete pass with a screen reader
- The whole Databases loop from start to finish

## Open problem: idle movement

WCAG 2.2.2 asks for a way to pause, stop or hide movement that starts by itself, lasts longer than five seconds and sits beside other content. The demos have one. The **models' slow turn does not**: it only stops with the system's reduced-motion setting, which does not count as a control on the page.

Until this is fixed, the page does not fully meet its own target. The simplest fix is one "Pause motion" button for the page that sets `engine.reduced` and pauses the demos.

## Checking a change by hand

1. Run `npm run dev:web` and open `/`.
2. Scroll slowly from top to bottom. Each model should assemble, and each demo should start.
3. Scroll away from a demo and back. It should restart cleanly.
4. Press Pause, then Play.
5. Go through the page with only the Tab key.
6. In DevTools → **Rendering**, emulate `prefers-reduced-motion: reduce` and reload.
7. Repeat at 390 px wide.
8. In the Network panel, confirm that every request goes to your own host.
