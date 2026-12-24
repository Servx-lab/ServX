/** How long the page has to stand still, in ms, before heavy work may start */
const STILL = 300;

let moved = 0;
let timer = 0;
const queue: (() => void)[] = [];

/** True while the page scrolls, or has only just stopped */
export const isMoving = () => performance.now() - moved < STILL;

if (typeof window !== "undefined") window.addEventListener("scroll", () => (moved = performance.now()), { passive: true });

function next() {
  timer = 0;
  if (!queue.length) return;
  const busy = isMoving() || document.hidden || document.querySelector('[data-opening="true"]');
  if (!busy) queue.shift()!();
  timer = window.setTimeout(next, busy ? 100 : 180);
}

/** Runs heavy work one piece at a time, and never during the opening or a glide between sections. Urgent work goes first. */
export function whenQuiet(work: () => void, urgent = false) {
  if (urgent) queue.unshift(work);
  else queue.push(work);
  if (!timer) timer = window.setTimeout(next, 180);
  return () => {
    const at = queue.indexOf(work);
    if (at >= 0) queue.splice(at, 1);
  };
}
