import { startTransition, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { animate, motion, useInView, useMotionValue, useReducedMotion, useScroll, useSpring, useTransform } from "framer-motion";
import { Pause, Play } from "lucide-react";
import { cn } from "@/lib/utils";
import { useFits } from "./parts";
import { whenQuiet } from "./quiet";
import { useMirrored } from "./sides";
import { DemoContext } from "./showcases/demo";

/** Below this the showcase stops shrinking, and the view follows the demo cursor across it instead */
const MIN_SCALE = 0.7;

/** Height of the row under a demo, in px */
const CONTROLS = 48;

/**
 * How a panel comes on stage. Where sections snap, it plays through once its section arrives.
 * Elsewhere it is tied to the scroll, so it plays backwards on the way up.
 */
const ENTER = {
  /** Swings round from its model */
  swing: { rotateX: 26, scale: 0.88, y: 90 },
  /** Opens like a shutter, from a line across its middle */
  shutter: { scale: 0.94, clip: ["inset(48% 4% 48% 4%)", "inset(-14% -6% -14% -6%)"] },
  /** Stands up from flat on the ground */
  horizon: { rotateX: 68, scale: 0.7, y: 190 },
  /** Opens like a lens */
  iris: { scale: 1.12, clip: ["circle(4% at 50% 50%)", "circle(100% at 50% 50%)"] },
  /** Slides in from the side, turned away */
  slide: { rotateY: -38, scale: 0.9, x: 520 },
  /** Turns over like a card */
  flip: { rotateY: 82, scale: 0.78 },
  /** Comes up from underneath, leaning forward */
  lift: { rotateX: -34, scale: 0.86, y: 260 },
} satisfies Record<string, { x?: number; y?: number; scale: number; rotateX?: number; rotateY?: number; clip?: string[] }>;

/**
 * Holds one console showcase. It is drawn at its own size and scaled to fit, makes its entrance as it
 * comes in, and plays only while it can be seen.
 */
export function DemoFrame({
  label,
  width,
  height,
  turn = 0,
  enter = "swing",
  className,
  children,
}: {
  /** What happens in the showcase, for people who cannot see it */
  label: string;
  width: number;
  height: number;
  /** Degrees it is turned towards its model before it settles */
  turn?: number;
  enter?: keyof typeof ENTER;
  className?: string;
  children: ReactNode;
}) {
  const reduced = !!useReducedMotion();
  const fits = useFits();
  const frame = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const shell = useRef<HTMLDivElement>(null);
  const near = useInView(frame, { once: true, margin: "900px 0px" });
  const [ready, setReady] = useState(false);
  const seen = useInView(frame, { amount: 0.35 });
  const [playing, setPlaying] = useState(!reduced);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const running = seen && playing;
  // Where sections snap, demos are put in place one by one while the page is still. Elsewhere, as they come near.
  const mounted = fits ? ready : near || ready;

  useEffect(() => {
    if (fits && !ready) return whenQuiet(() => startTransition(() => setReady(true)), seen);
  }, [fits, ready, seen]);

  useLayoutEffect(() => {
    const el = frame.current;
    if (!el) return;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const fit = box.w;
  const across = (fit || width) / width;
  const scale = Math.min(1.12, fits ? Math.min(across, Math.max(0, box.h - CONTROLS) / height) : Math.max(MIN_SCALE, across));
  const wider = fit > 0 && width * scale > fit + 1;

  const from: { x?: number; y?: number; scale: number; rotateX?: number; rotateY?: number; clip?: string[] } = ENTER[enter];
  const face = useMirrored() ? -1 : 1;
  const { scrollYProgress } = useScroll({ target: frame, offset: ["start end", "center center"] });
  const followed = useSpring(scrollYProgress, { stiffness: 140, damping: 28, mass: 0.4 });
  const eased = useMotionValue(0);
  const arrived = useInView(frame, { amount: 0.6 });
  const gone = !useInView(frame);

  useEffect(() => {
    if (fits) return;
    eased.set(followed.get());
    return followed.on("change", (v) => eased.set(v));
  }, [fits, followed, eased]);

  // Never stops halfway: it runs to the end once most of it is in view, and rewinds only out of sight
  useEffect(() => {
    if (!fits) return;
    if (gone) return eased.set(0);
    if (!arrived || eased.get() === 1) return;
    const run = animate(eased, 1, { duration: 1.1, ease: [0.22, 0.8, 0.3, 1] });
    return () => run.stop();
  }, [fits, arrived, gone, eased]);

  const rotateX = useTransform(eased, [0, 0.9], [from.rotateX ?? 0, 0]);
  const rotateY = useTransform(eased, [0, 0.9], [(from.rotateY ?? turn) * face, 0]);
  const zoom = useTransform(eased, [0, 0.9], [from.scale, 1]);
  const x = useTransform(eased, [0, 0.9], [(from.x ?? 0) * face, 0]);
  const lift = useTransform(eased, [0, 0.9], [from.y ?? 0, 0]);
  // Moved by the graphics card on its way in, then drawn sharp once it stands
  const willChange = useTransform(eased, (v) => (v > 0 && v < 1 ? "transform" : "auto"));
  const clipPath = useTransform(eased, [0.12, 0.8], from.clip ?? ["none", "none"]);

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
    <div ref={frame} className={cn("landing-frame min-w-0 [perspective:1600px]", className)}>
      <div className="mx-auto" style={fits ? { width: width * scale } : undefined}>
        <motion.div data-demo-tilt style={reduced ? undefined : { rotateX, rotateY, scale: zoom, x, y: lift, willChange, ...(from.clip && { clipPath }) }}>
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
                {mounted && (
                  <DemoContext.Provider value={context}>
                    <Suspense fallback={null}>{children}</Suspense>
                  </DemoContext.Provider>
                )}
              </div>
            </div>
          </div>
        </motion.div>
        <div className="landing-controls mt-4 flex items-center justify-between text-sm text-[color:var(--l-muted)]">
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
    </div>
  );
}
