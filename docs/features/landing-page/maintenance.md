# Maintenance

---

## 1. Common changes

| To change | Edit |
|---|---|
| When a beat happens | `AT` in `LandingIntro.tsx` |
| How long the whole intro scrolls | `h-[520vh]` in `LandingIntro.tsx` (then recheck when the next page rises) |
| Speed of the letter break-up | `LETTER_STEP`, `SLICE`, `SPREAD`, `FLIGHT` in `mosaic.ts` |
| Line thickness between units | `GAP` in `mosaic.ts` |
| Colour strength of images | `TINT` in `mosaic.ts` (`#FFFFFF` removes the tint) |
| Number of icons face up | `ICONS_SHOWN` in `LandingIntro.tsx` |
| Pace of flips | timeouts in `useFlips` |
| Which box opens at the end | `HERO` in `LandingIntro.tsx` (the first section below should match) |
| Block shapes or zoom | `LANDSCAPE` / `PORTRAIT` in `layout.ts` |
| Features, titles, targets | `features.ts` |
| Images | [layout-and-images.md](./layout-and-images.md) |

If you rename a showcase section id in `Landing.tsx`, update both `features.ts` and
`images.ts`. A missing id makes the click do nothing.

---

## 2. Verifying a change

From the repository root:

```bash
npx tsc -p apps/web/tsconfig.app.json --noEmit
npx eslint apps/web/src/features/landing-intro
npx vite build apps/web --config apps/web/vite.config.ts
```

Unit tests must be run from the web app folder:

```bash
cd apps/web && npx vitest run
```

Notes:

- The type check reports errors elsewhere in the repository that predate this feature.
  Check that no line mentions `landing-intro` or `App.tsx`.
- The root `npm test` command fails because it resolves to the doubled path
  `apps/web/apps/web/vitest.config.ts`.
- There are no automated tests for the intro itself.

### Manual checklist

- [ ] Opening: wordmark and tagline appear on white
- [ ] Letters break one at a time, and reassemble when scrolling up
- [ ] Mosaic fills the screen with no empty blocks
- [ ] After the zoom: logo, `S E R V X` in reading order, four icons
- [ ] Icons rotate; a hovered icon stays
- [ ] Clicking a picture and an icon each lands on a section
- [ ] Only the Auto-Medic box opens, and the page below follows
- [ ] Sign in goes to `/auth`; the floating menu appears only after the intro
- [ ] Repeat at a phone size, and with reduced motion enabled
- [ ] No new console errors

---

## 3. Troubleshooting

| Symptom | Likely cause |
|---|---|
| `Failed to resolve entry for package "@servx/react"` | Run `npm run build --workspace @servx/react` |
| Light grey units that never fill | An image failed to load; check the file name against `SHOTS` |
| `Cannot read properties of undefined (reading 'section')` | Fewer images than blocks, or a non-finite aspect value |
| An image is badly cropped | Its `aspect` in `images.ts` does not match the file |
| Letters or icons partly off screen | `visible` in `layout.ts` does not match the zoom |
| Opening box looks like a thin line | Normal at the halfway point of its turn |
| `ERR_CONNECTION_REFUSED` in the console | The API on port 5000 is not running |

---

## 4. Known limitations

- **Handover.** The box that opens is Auto-Medic, but the original page starts with its
  sign-in hero, so the transition is not continuous in meaning.
- **Two features without a section.** Exposure opens Attack Paths and Kill Switch opens
  VS Code Sync.
- **Sign in button** covers part of the top-right unit, more noticeably on phones.
- **Loading.** The intro images load as soon as the page opens, and the original page
  below still loads all its demos at once, including 3D scenes.
- **Sharpness.** Some captures contain small text that is soft on very large screens.
- **Cropped content.** A few captures end mid-content because the demo continues beyond
  its frame.
- **Pictures are pointer-only** to open; see [animation.md](./animation.md#6-accessibility).

### Suggested next steps

1. Connect the opening box to what follows it.
2. Give Exposure and Kill Switch their own sections.
3. Check large desktops, reduced motion, Safari, Firefox and real phones.
4. Measure load time; lazy-load the demos below the intro.
5. Move the Sign in button or reserve a unit for it.
6. Match `/auth` to the new landing style if wanted.

---

## Install problem in `apps/worker`

`apps/worker/package.json` lists `nuclei`, `gitleaks`, `trivy`, `semgrep`, `syft` and
`cloudsploit` as optional npm dependencies, and `package-lock.json` does not include
them, so `npm ci` fails. This predates the landing page and was **not changed** by it.

Several of these tools are normally distributed outside npm, so an npm package of the
same name may be unrelated code. Verify each one before running `npm install`; the
`render-build` script runs it.

---

## 5. Rolling back

To restore the previous home page, edit `apps/web/src/App.tsx`:

```tsx
import Landing from "./features/auth/Landing";
// ...
<Route path="/" element={<Landing />} />
```

and remove the `LandingPage` import. The `landing-intro` folder and `public/mosaic` can
then be deleted. No other file depends on them.
