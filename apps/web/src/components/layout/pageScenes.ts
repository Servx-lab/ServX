import type { SceneId } from "@/features/auth/landing/stage/models";

/** Where a page's title comes from. The page itself only fades in, so nobody waits for it. */
const FROM = {
  below: "translateY(0.7em)",
  above: "translateY(-0.7em)",
  left: "translateX(-1.4em)",
  right: "translateX(1.4em)",
  deep: "scale(0.8)",
};

interface PageScene {
  from: string;
  /** Pages of forms and lists have no model */
  model?: SceneId;
}

const SCENES: [path: string, scene: PageScene][] = [
  ["/dashboard", { from: FROM.below, model: "rack" }],
  ["/databases", { from: FROM.above, model: "database" }],
  ["/hosting", { from: FROM.deep, model: "hosting" }],
  ["/github", { from: FROM.left, model: "github" }],
  ["/exposure", { from: FROM.above, model: "radar" }],
  ["/auto-medic", { from: FROM.deep, model: "automedic" }],
  ["/operations", { from: FROM.right, model: "vscode" }],
  ["/admin", { from: FROM.right, model: "vault" }],
];

export const sceneFor = (pathname: string): PageScene =>
  SCENES.find(([path]) => pathname === path || pathname.startsWith(`${path}/`))?.[1] ?? { from: FROM.below };
