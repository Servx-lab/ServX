import { useEffect, useRef } from "react";
import { useReducedMotion } from "framer-motion";
import { useTheme } from "next-themes";
import { StageEngine } from "@/features/auth/landing/stage/engine";
import type { SceneId } from "@/features/auth/landing/stage/models";

type Beat = [ms: number, play: (engine: StageEngine) => void];

/** What a model does once it has flown in. Each one flies in its own way already (see SCENES in the engine). */
const ARRIVE: Partial<Record<SceneId, Beat[]>> = {
  // Units slide into the cabinet one after another
  rack: [
    [0, (e) => [0, 1, 2, 3, 4].forEach((unit) => e.setGroup("rack", unit, { slide: 0.7 }))],
    ...[0, 1, 2, 3, 4].map((unit): Beat => [700 + unit * 220, (e) => e.setGroup("rack", unit, { slide: 0 })]),
  ],
  // Red and broken, then the repair climbs through it
  automedic: [
    [0, (e) => e.set("automedic", { heat: 1, distort: 0.6 })],
    [1100, (e) => e.set("automedic", { heal: 1, distort: 0, particles: 1 })],
    [3200, (e) => e.set("automedic", { heat: 0, particles: 0 })],
  ],
  // Snaps shut
  vscode: [
    [0, (e) => e.setGroup("vscode", 1, { slide: 0.34 })],
    [1300, (e) => e.setGroup("vscode", 1, { slide: 0 })],
  ],
  // The door swings to, and the bolts go home
  vault: [
    [0, (e) => [1, 2].forEach((group) => e.setGroup("vault", group, { twist: -1.1 }))],
    [1300, (e) => [1, 2].forEach((group) => e.setGroup("vault", group, { twist: 0 }))],
  ],
};

/** The landing page's model for a console page, small, beside its title. Decoration only. */
export default function PageModel({ id }: { id: SceneId }) {
  const box = useRef<HTMLDivElement>(null);
  const engine = useRef<StageEngine | null>(null);
  const reduced = !!useReducedMotion();
  const night = useTheme().resolvedTheme === "dark";

  useEffect(() => {
    // Its own canvas each time: one whose drawing context was given back cannot be used again
    const canvas = document.createElement("canvas");
    canvas.className = "h-full w-full";
    const stage = new StageEngine(true);
    stage.reduced = reduced;
    stage.setSlot(id, canvas);
    box.current!.append(canvas);
    engine.current = stage;
    const timers: number[] = [];
    if (stage.attach(canvas) && !reduced) {
      ARRIVE[id]?.forEach(([ms, play]) => (ms ? timers.push(window.setTimeout(() => play(stage), ms)) : play(stage)));
    }
    return () => {
      timers.forEach(clearTimeout);
      stage.detach();
      canvas.remove();
      engine.current = null;
    };
  }, [id, reduced]);

  useEffect(() => engine.current?.setNight(night), [night, id, reduced]);

  return <div ref={box} aria-hidden onPointerEnter={() => engine.current?.wake()} className="h-full w-full" />;
}
