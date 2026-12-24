import { describe, expect, it } from "vitest";
import { sceneFor } from "./pageScenes";

describe("sceneFor", () => {
  it("covers a page and the pages under it", () => {
    expect(sceneFor("/databases").model).toBe("database");
    expect(sceneFor("/hosting/render/123").model).toBe("hosting");
  });

  it("gives other pages a title but no model", () => {
    expect(sceneFor("/settings").model).toBeUndefined();
    expect(sceneFor("/administrator").model).toBeUndefined();
  });
});
