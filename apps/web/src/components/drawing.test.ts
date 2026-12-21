import { describe, expect, it } from "vitest";

import { toneFor } from "./drawing";

describe("toneFor", () => {
  it("keeps green for healthy states only", () => {
    expect(toneFor("LOW")).toBe("note");
    expect(toneFor("info")).toBe("neutral");
    expect(toneFor("ready")).toBe("approved");
    expect(toneFor("allowed")).toBe("approved");
  });

  it("does not read 'low' inside other words", () => {
    expect(toneFor("workflow")).toBe("neutral");
    expect(toneFor("below")).toBe("neutral");
  });

  it("maps severities to markup tones", () => {
    expect(toneFor("critical")).toBe("redline");
    expect(toneFor("medium")).toBe("hold");
  });
});
