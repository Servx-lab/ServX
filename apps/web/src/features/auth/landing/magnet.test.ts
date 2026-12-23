import { describe, expect, it } from "vitest";
import { createSwipes } from "./magnet";

/** Feeds events 16 ms apart. The page is busy for `glide` ms after each step, as in the browser. */
function play(deltas: number[], glide = 600) {
  const swipe = createSwipes();
  let until = -1;
  return deltas.map((d, i) => {
    const step = swipe(d, i * 16, i * 16 < until);
    if (step) until = i * 16 + glide;
    return step;
  });
}
const total = (steps: number[]) => steps.reduce((a, b) => a + b, 0);
const flick = (peak: number) => [
  ...Array.from({ length: 8 }, (_, i) => (peak * (i + 1)) / 8),
  ...Array.from({ length: 90 }, (_, i) => peak * Math.exp(-i / 22)),
];

describe("createSwipes", () => {
  it("takes one step for a swipe, gentle or hard, and ignores what follows it", () => {
    expect(total(play(flick(12)))).toBe(1);
    expect(total(play(flick(250)))).toBe(1);
    expect(total(play(flick(-250).map((d) => (d < 0 ? d : -d))))).toBe(-1);
  });

  it("takes one step for one notch of a mouse wheel", () => {
    expect(total(play([100]))).toBe(1);
  });

  it("does not move for a finger that only rests", () => {
    expect(total(play([1, -1, 2, 1, -2, 1]))).toBe(0);
  });

  it("notices a second swipe while the first still fades", () => {
    expect(total(play([...flick(120).slice(0, 60), ...flick(120)]))).toBe(2);
  });

  it("turns back at once when the direction changes", () => {
    expect(total(play([...flick(120).slice(0, 60), ...flick(120).map((d) => -d)]))).toBe(0);
  });
});
