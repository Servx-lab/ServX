import { createContext, useContext, type RefObject } from "react";

/** Set by <DemoFrame>. `running` is true while the showcase is on screen and not paused. */
export const DemoContext = createContext({ running: false, jolt: () => {} });
export const useDemoRunning = () => useContext(DemoContext).running;
/** Knocks the whole showcase, for the moment something breaks */
export const useJolt = () => useContext(DemoContext).jolt;

/**
 * Where the middle of a control is inside its showcase, for the demo cursor.
 * Showcases are drawn at a fixed width, scaled to fit and tilted in 3D, so the tilt is lifted
 * for the length of the measurement and the scale divided out.
 */
export function cursorAt(
  container: HTMLElement | null,
  target: HTMLElement | null,
  offset = { x: 0, y: 0 },
): { left: string; top: string } {
  if (!container || !target) return { left: "50%", top: "50%" };
  const tilt = container.closest<HTMLElement>("[data-demo-tilt]");
  const transform = tilt?.style.transform ?? "";
  if (tilt) tilt.style.transform = "none";
  const box = container.getBoundingClientRect();
  const rect = target.getBoundingClientRect();
  if (tilt) tilt.style.transform = transform;
  const scale = box.width / container.offsetWidth || 1;
  return {
    left: `${(rect.left - box.left + rect.width / 2) / scale + offset.x}px`,
    top: `${(rect.top - box.top + rect.height / 2) / scale + offset.y}px`,
  };
}

/** A pause that ends early, by throwing, when the showcase is paused or scrolls away */
export const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(new Error("aborted"));
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      reject(new Error("aborted"));
    });
  });

export type Target = RefObject<HTMLElement>;
