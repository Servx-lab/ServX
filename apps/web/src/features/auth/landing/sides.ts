import { createContext, useContext } from "react";

export type Side = "left" | "right";

/** The side each section's model stands on as the section is written */
const WRITTEN = {
  "auto-medic": "left",
  databases: "right",
  hosting: "right",
  "global-ops": "right",
  "kill-switch": "left",
  github: "left",
  "attack-paths": "left",
  "how-it-works": "left",
  access: "right",
  deployments: "right",
  closing: "left",
} satisfies Record<string, Side>;

export type Placed = keyof typeof WRITTEN;
const ORDER = Object.keys(WRITTEN) as Placed[];

/** A side for every section, by chance, but never the same one three times running */
export function shuffleSides(random: () => number = Math.random) {
  const sides: Side[] = [];
  ORDER.forEach((_, i) => {
    let side: Side = random() < 0.5 ? "left" : "right";
    if (i > 1 && sides[i - 1] === side && sides[i - 2] === side) side = side === "left" ? "right" : "left";
    sides.push(side);
  });
  return Object.fromEntries(ORDER.map((id, i) => [id, sides[i]])) as Record<Placed, Side>;
}

// Drawn once per visit, so nothing jumps across while someone is reading
const sides = shuffleSides();

/** True when a section is laid out the other way round from how it is written */
export const isMirrored = (id: string) => id in WRITTEN && sides[id as Placed] !== WRITTEN[id as Placed];

export const Mirrored = createContext(false);
export const useMirrored = () => useContext(Mirrored);
