import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";
import { StageEngine } from "./engine";
import type { SceneId } from "./models";
import { useFits } from "../parts";
import { useMirrored } from "../sides";

export type { SceneId } from "./models";

const StageContext = createContext<StageEngine | null>(null);

export function useStage() {
  const engine = useContext(StageContext);
  if (!engine) throw new Error("useStage needs a <Stage> above it");
  return engine;
}

/**
 * One fixed canvas behind the whole page. Sections mark where their model belongs with <StageSlot>,
 * and the engine keeps it there as the page scrolls.
 * `still` is for the console, which stays open all day: models stand still, and frames are drawn only when something changes.
 */
export function Stage({ children, still = false }: { children: ReactNode; still?: boolean }) {
  const engine = useMemo(() => new StageEngine(), []);
  const canvas = useRef<HTMLCanvasElement>(null);
  const reduced = !!useReducedMotion();
  const [off, setOff] = useState(false);

  const fits = useFits();
  engine.reduced = reduced || still;
  engine.snaps = fits && !still;

  useEffect(() => {
    // Let the headline paint first
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => {
        if (canvas.current) setOff(!engine.attach(canvas.current));
      });
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
      engine.detach();
    };
  }, [engine]);

  return (
    <StageContext.Provider value={engine}>
      <div className="group/stage" data-models={off ? "off" : "on"}>
        <canvas ref={canvas} aria-hidden className="pointer-events-none fixed inset-0 z-[1] h-lvh w-full" />
        {children}
      </div>
    </StageContext.Provider>
  );
}

/** The space a model fills. Purely visual: the section's words and demo say the same thing. */
export function StageSlot({ id, className }: { id: SceneId; className?: string }) {
  const engine = useStage();
  const mirrored = useMirrored();
  const ref = useCallback((el: HTMLDivElement | null) => engine.setSlot(id, el, mirrored), [engine, id, mirrored]);
  return <div ref={ref} aria-hidden data-stage-slot={id} className={cn("group-data-[models=off]/stage:hidden", className)} />;
}
