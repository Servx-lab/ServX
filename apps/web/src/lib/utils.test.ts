import { describe, expect, it } from "vitest";
import { personName } from "./utils";

describe("personName", () => {
  it("prefers the profile name, else builds one from the email", () => {
    expect(personName("sam@servx.dev", "Sam Okafor")).toBe("Sam Okafor");
    expect(personName("sam.okafor@servx.dev")).toBe("Sam Okafor");
    expect(personName("priya_nair@servx.dev", "  ")).toBe("Priya Nair");
  });
});
