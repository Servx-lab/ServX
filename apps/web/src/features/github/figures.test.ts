import { describe, expect, it } from "vitest";
import { everyDay, languageShares } from "./figures";

describe("GitHub figures", () => {
  it("shares add up to all code, small languages become Other", () => {
    const languages = [50, 20, 10, 7, 6, 4, 2, 1].map((bytes, i) => ({ name: `L${i}`, bytes }));
    const shares = languageShares(languages);
    expect(shares).toHaveLength(7);
    expect(shares.at(0)).toEqual({ name: "L0", share: "50.0" });
    expect(shares.at(-1)).toEqual({ name: "Other", share: "3.0" });
    expect(languageShares([])).toEqual([]);
  });

  it("fills quiet days and ends today", () => {
    const today = new Date().toISOString().slice(0, 10);
    const days = everyDay({ days: [{ date: today, count: 3 }], total: 3, more: false });
    expect(days).toHaveLength(112);
    expect(days.at(-1)).toEqual({ date: today, count: 3 });
    expect(days.at(0)?.count).toBe(0);
  });
});
