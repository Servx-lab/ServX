import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { motion, useInView, useReducedMotion, useScroll, useSpring, useTransform } from "framer-motion";
import { Pause, Play } from "lucide-react";
import { cn } from "@/lib/utils";
import { DemoContext } from "./showcases/demo";

/** Below this the showcase stops shrinking, and the view follows the demo cursor across it instead */
const MIN_SCALE = 0.7;

/**
 * Holds one console showcase. It is drawn at its own width and scaled to fit, swings up into place as it
 * scrolls in, and plays only while it can be seen.
 */
export function DemoFrame({
  label,
  width,
  height,
  turn = 0,
  className,
  children,
}: {
  /** What happens in the showcase, for people who cannot see it */
  label: string;
  width: number;
  height: number;
  /** Degrees it is turned towards its model before it settles */
  turn?: number;
  className?: string;
  children: ReactNode;
}) {
  const reduced = !!useReducedMotion();
  const frame = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const shell = useRef<HTMLDivElement>(null);
  const near = useInView(frame, { once: true, margin: "900px 0px" });
  const seen = useInView(frame, { amount: 0.35 });
  const [playing, setPlaying] = useState(!reduced);
  const [fit, setFit] = useState(0);
  const running = seen && playing;

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const measure = () => setFit(el.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const scale = Math.min(1.12, Math.max(MIN_SCALE, (fit || width) / width));
  const wider = fit > 0 && width * scale > fit + 1;

  const { scrollYProgress } = useScroll({ target: frame, offset: ["start end", "center center"] });
  const eased = useSpring(scrollYProgress, { stiffness: 140, damping: 28, mass: 0.4 });
  const rotateX = useTransform(eased, [0, 0.9], [26, 0]);
  const rotateY = useTransform(eased, [0, 0.9], [turn, 0]);
  const zoom = useTransform(eased, [0, 0.9], [0.88, 1]);
  const lift = useTransform(eased, [0, 0.9], [90, 0]);

  const jolt = useCallback(() => {
    if (reduced) return;
    const knock = [0, -9, 8, -6, 5, -3, 0].map((x, i) => ({ transform: `translate(${x}px, ${i % 2 ? 3 : -2}px)` }));
    knock[0].transform = knock[knock.length - 1].transform = "none";
    shell.current?.animate(knock, { duration: 460, easing: "ease-out" });
  }, [reduced]);

  // On narrow screens, keep the demo cursor in view unless the visitor is panning
  useEffect(() => {
    const el = scroller.current;
    if (!running || !wider || !el) return;
    let raf = 0;
    let hold = 0;
    let at = el.scrollLeft;
    const touched = () => (hold = performance.now() + 4000);
    const follow = (t: number) => {
      raf = requestAnimationFrame(follow);
      const cursor = el.querySelector<HTMLElement>("[data-demo-cursor]");
      if (!cursor || t < hold) return void (at = el.scrollLeft);
      const goal = Math.max(0, Math.min(width * scale - fit, cursor.offsetLeft * scale - fit / 2));
      at += (goal - at) * 0.06;
      el.scrollLeft = at;
    };
    raf = requestAnimationFrame(follow);
    el.addEventListener("pointerdown", touched, { passive: true });
    el.addEventListener("wheel", touched, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener("pointerdown", touched);
      el.removeEventListener("wheel", touched);
    };
  }, [running, wider, scale, fit, width]);

  const context = useMemo(() => ({ running, jolt }), [running, jolt]);

  return (
    <div ref={frame} className={cn("min-w-0 [perspective:1600px]", className)}>
      <motion.div data-demo-tilt style={reduced ? undefined : { rotateX, rotateY, scale: zoom, y: lift }}>
        <div ref={shell}>
          <div
            ref={scroller}
            role="img"
            aria-label={label}
            tabIndex={wider ? 0 : undefined}
            className={cn("rounded-2xl", wider && "overflow-x-auto overflow-y-hidden overscroll-x-contain [scrollbar-width:none]")}
            style={{ height: height * scale }}
          >
            <div
              // React 18 has no `inert` prop: the attribute keeps the drawn controls out of the tab order
              {...{ inert: "" }}
              data-paused={!running}
              className="landing-demo origin-top-left select-none"
              style={{ width, height, transform: `scale(${scale})` }}
            >
              {near && (
                <DemoContext.Provider value={context}>
                  <Suspense fallback={null}>{children}</Suspense>
                </DemoContext.Provider>
              )}
            </div>
          </div>
        </div>
      </motion.div>
      <div className="mt-4 flex items-center justify-between text-sm text-[color:var(--l-muted)]">
        <span>Example data</span>
        <button
          type="button"
          onClick={() => setPlaying((v) => !v)}
          className="inline-flex h-9 items-center gap-2 rounded-full border border-[color:var(--l-line)] px-4 font-medium text-[color:var(--l-fg)] transition-colors hover:border-[color:var(--l-accent)]"
        >
          {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          {playing ? "Pause demo" : "Play demo"}
        </button>
      </div>
    </div>
  );
}
