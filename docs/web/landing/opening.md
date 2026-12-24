# The opening

"ServX" is written in five letters, and the hero's rack holds five servers. In the opening, each letter becomes a server.

| Time | What happens |
|---|---|
| 0 s | A dark window. A script in `index.html` sets the colour before the app loads |
| 0–0.85 s | S, e, r, v and X grow up from the line one after another, solid and filled |
| 0.75–1.25 s | A bar of light crosses the name |
| 1.2–2.4 s | Each letter cracks, lit from inside, and crumbles. The pieces drop, tumble and stack up as one server |
| 2 s | The header, headline and navigation start to come in |
| 2.9 s | The opening is over. The switches beside the rack click on one by one |

Times are set in `OPENING` in `stage/engine.ts`.

## When it plays

It plays every time the page is loaded or refreshed, from the top. Coming back from another page of the app does not play it again. It is left out when:

- the visitor asked their device for less motion
- the address has a `#section` in it
- the browser has no WebGL2
- the 3D has not started within 4 seconds

A tab opened in the background waits until it is looked at. A refresh starts at the top of the page, so the browser's old scroll position cannot skip it.

Scrolling away, clicking, tapping or pressing a key skips it: the page's words come in at once and the letters finish five times faster. Links and buttons ignore the pointer until then, so a click meant to skip cannot open a hidden link. The words are in the page from the start for search engines and screen readers.

## How it works

- `stage/word-outline.ts` holds the outlines of the five letters, taken from Archivo, the page's display font, at width 125 and weight 800. Each letter is stored as 8 to 11 rows.
- `stage/word.ts` turns the outlines into bevelled letters. It makes each letter twice: whole, and as pieces with crooked edges that take its place the moment it cracks. Each point stores two positions: in the letter, and in the server.
- `fly()` in `stage/shaders.ts` moves each piece between the two on the graphics card.
- `opening.ts` decides whether to play it, listens for a skip and tells the page when to show its words.

The finished server grows around its stacked sheets, which hides the change from one model to the other.

## Cost

About 5 KB of compressed script together with the shuffled sides described in [page.md](./page.md). A first-time visitor waits about 2 seconds longer for the headline. That is the reason it is short and can be skipped.

## Checked

In Chromium with software rendering: the full opening, a reload, skipping by key, click and wheel, reduced motion, a `#signup` address, no WebGL, and 1280 and 390 px windows. Smoothness on a real graphics card or phone has **not** been measured.
