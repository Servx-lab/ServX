import { useEffect } from "react";
import { useReducedMotion } from "framer-motion";
import { useFits } from "./parts";

/** Wheel travel that counts as meaning it, in px. Less is a finger resting on the touchpad. */
const PULL = 12;
/** A pause this long, in ms, ends a swipe */
const PAUSE = 160;
/** A glide that has not reported its end by now is over, in ms */
const LONGEST = 1200;

/**
 * Decides which wheel events move the page on. One swipe is one step, however hard it is: a touchpad
 * keeps sending events for a second or more after the fingers lift, and those are not another swipe.
 */
export function createSwipes() {
  let last = -Infinity;
  let sum = 0;
  let spent = false;
  let level = 0;
  /** Returns 1 or -1 when the page should move, else 0. `busy` is true while it still is. */
  return (delta: number, now: number, busy: boolean): number => {
    // Speed, not size: a slow frame gathers several events into one big one
    const size = Math.abs(delta) / Math.max(1, Math.min(now - last, PAUSE) / 16);
    const turned = sum !== 0 && Math.sign(delta) !== Math.sign(sum);
    // Leftover movement only ever fades, so a clear rise is a new swipe
    const again = spent && !busy && size > level * 1.8 + 12;
    if (now - last > PAUSE || turned || again) {
      sum = 0;
      spent = false;
    }
    last = now;
    level = busy ? size : Math.min(level, size);
    sum += delta;
    if (busy) {
      spent = true;
      return 0;
    }
    if (spent || Math.abs(sum) < PULL) return 0;
    spent = true;
    level = size;
    return Math.sign(sum);
  };
}

/**
 * Pulls the page to the next section on every swipe or turn of the wheel. CSS scroll snapping does the
 * rest (touch, keys, resizing), but it lets a short swipe fall back to where it started.
 */
export function useMagnet() {
  const fits = useFits();
  const reduced = useReducedMotion();

  useEffect(() => {
    if (!fits) return;
    const swipe = createSwipes();
    let until = 0;
    let goal = 0;

    const arrived = () => (until = 0);
    const onWheel = (e: WheelEvent) => {
      // Pinch zoom and sideways scrolling are not ours
      if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || !e.deltaY) return;
      // The time the event was made, not when a busy page got round to it
      const now = e.timeStamp;
      const y = window.scrollY;
      const busy = now < until && Math.abs(y - goal) > 2;
      const height = window.innerHeight;
      const stops = [...document.querySelectorAll<HTMLElement>(".landing-stop")].map((el) => {
        const { top, height: tall } = el.getBoundingClientRect();
        return { top: top + y, tall };
      });
      if (!stops.length) return;
      let at = 0;
      stops.forEach(({ top }, i) => top <= y + height / 2 && (at = i));

      // A section that has grown past the window is read to its edge first
      const { top, tall } = stops[at];
      const spare = e.deltaY > 0 ? top + tall - (y + height) : y - top;
      if (!busy && tall > height + 2 && spare > 2) return;

      e.preventDefault();
      const step = swipe(e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? height : 1), now, busy);
      const next = stops[at + step];
      if (!step || !next) return;
      goal = next.top;
      until = now + LONGEST;
      window.scrollTo({ top: goal, behavior: reduced ? "instant" : "smooth" });
    };

    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("scrollend", arrived);
    return () => {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("scrollend", arrived);
    };
  }, [fits, reduced]);
}
