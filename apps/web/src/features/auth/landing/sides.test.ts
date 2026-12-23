import { describe, expect, it } from "vitest";
import { shuffleSides } from "./sides";

describe("shuffleSides", () => {
  it("never stands models on the same side three times running", () => {
    for (let run = 0; run < 500; run++) {
      const sides = Object.values(shuffleSides());
      sides.forEach((side, i) => i > 1 && expect(side === sides[i - 1] && side === sides[i - 2]).toBe(false));
    }
  });

  it("gives different visits different layouts", () => {
    const seen = new Set(Array.from({ length: 50 }, () => Object.values(shuffleSides()).join()));
    expect(seen.size).toBeGreaterThan(20);
  });
});
