import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion, useScroll, useTransform } from "framer-motion";
import { ArrowDown, Power } from "lucide-react";
import { cn } from "@/lib/utils";
import { StageSlot, useStage } from "./stage/Stage";
import { primaryButton, quietButton, shell, useWide } from "./parts";

const UNITS = [
  { name: "web-app", host: "Vercel" },
  { name: "orders-api", host: "Render" },
  { name: "main-db", host: "PostgreSQL" },
  { name: "sessions", host: "Redis" },
  { name: "worker", host: "Railway" },
];

/** Outer back edge of each rack unit, where its switch is tied on */
const anchor = (unit: number): [number, number, number] => [0.86, 0.8 - unit * 0.4, -0.55];

/** `waiting` holds the words back while the opening builds the rack */
export function Hero({ waiting }: { waiting: boolean }) {
  const stage = useStage();
  const reduced = !!useReducedMotion();
  const wide = useWide();
  const section = useRef<HTMLElement>(null);
  const tags = useRef<(HTMLLIElement | null)[]>([]);
  const heldAt = useRef(0);
  const placed = useRef(false);
  const [on, setOn] = useState(UNITS.map(() => true));
  // After the opening the switches click on one after another
  const [lit, setLit] = useState(waiting ? 0 : UNITS.length);
  const allOff = on.every((v) => !v);

  useEffect(() => {
    on.forEach((live, unit) => stage.setGroup("rack", unit, { on: live ? 1 : 0, slide: live ? 0 : 0.42 }));
  }, [on, stage]);

  useEffect(() => {
    if (waiting || lit === UNITS.length) return;
    const next = setTimeout(() => setLit(lit + 1), lit ? 90 : 500);
    return () => clearTimeout(next);
  }, [waiting, lit]);

  // On wide screens the switches hang off the rack itself
  useEffect(
    () =>
      stage.onFrame(() => {
        // The rack sways. A switch under the pointer stays put, so it is easy to press.
        const held = window.scrollY === heldAt.current && tags.current.some((tag) => tag?.matches(":hover"));
        if (held) return;
        heldAt.current = window.scrollY;
        const points = UNITS.map((_, unit) => (wide ? stage.project("rack", anchor(unit)) : null));
        // Out of sight, there is nothing to place
        if (!points[0] && !placed.current) return;
        placed.current = !!points[0];
        const list = tags.current[0]?.parentElement?.getBoundingClientRect();
        const edge = document.documentElement.clientWidth - 12;
        // Every size is read before anything is moved, so the page is laid out once a frame
        const widths = tags.current.map((tag) => tag?.offsetWidth ?? 0);
        tags.current.forEach((tag, unit) => {
          const at = points[unit];
          if (!tag || !list) return;
          tag.style.transform = at ? `translate(${Math.min(at[0], edge - widths[unit]) - list.left}px, ${at[1] - list.top}px) translateY(-50%)` : "";
          tag.style.visibility = at ? "visible" : "";
        });
      }),
    [stage, wide],
  );

  // Scrolling pushes in on the rack until it comes apart around the visitor
  const { scrollYProgress } = useScroll({ target: section, offset: ["start start", "end start"] });
  const zoom = useTransform(scrollYProgress, [0, 1], [1, 1.28]);
  const drift = useTransform(scrollYProgress, [0, 1], ["0%", "-10%"]);
  const fade = useTransform(scrollYProgress, [0.1, 0.55], [1, 0]);
  const rise = useTransform(scrollYProgress, [0, 0.6], [0, -120]);
  const push = !reduced;

  const enter = (delay: number) => ({
    initial: { opacity: 0, y: 40 },
    animate: waiting ? { opacity: 0, y: 40 } : { opacity: 1, y: 0 },
    transition: { duration: 1.1, delay, ease: [0.16, 1, 0.3, 1] as const },
  });

  return (
    <section ref={section} id="home" data-tone="night" className="landing-stop relative">
      <div className="landing-hero lg:h-svh lg:min-h-[640px] lg:overflow-clip">
        {wide && (
          <motion.div
            style={push ? { scale: zoom, x: drift } : undefined}
            className="pointer-events-none absolute inset-y-0 right-[11%] flex w-[46%] items-center"
          >
            <StageSlot id="rack" className="h-[76%] w-full" />
          </motion.div>
        )}

        <motion.div
          style={push ? { opacity: fade, y: rise } : undefined}
          className={cn(shell, "relative flex flex-col justify-center pb-10 pt-28 lg:h-full lg:py-0")}
        >
          <div className="lg:max-w-[44%]">
            <motion.h1 {...enter(0.05)} className="landing-display font-display text-[clamp(2.75rem,4.7vw,5rem)]">
              See every system. Switch any of it off.
            </motion.h1>
            <motion.p {...enter(0.18)} className="mt-7 max-w-[46ch] text-lg leading-relaxed text-[color:var(--l-muted)]">
              ServX puts your hosting, databases, repositories and incidents on one console, with a real off switch
              wired into your app.
            </motion.p>
            <motion.div {...enter(0.3)} className="mt-9 flex flex-wrap gap-3">
              <a href="#signup" className={primaryButton}>
                Create free account
              </a>
              <a href="#auto-medic" className={quietButton}>
                See it work <ArrowDown aria-hidden className="h-4 w-4" />
              </a>
            </motion.div>
          </div>

          {!wide && <StageSlot id="rack" className="mt-4 h-[320px] sm:h-[420px]" />}

          <motion.div {...enter(0.55)} className="lg:absolute lg:inset-0">
            <ul aria-label="Example stack. Switch a system off to pull it from the rack." className="grid gap-2 sm:grid-cols-2 lg:pointer-events-none lg:block group-data-[models=off]/stage:lg:absolute group-data-[models=off]/stage:lg:right-12 group-data-[models=off]/stage:lg:top-1/2 group-data-[models=off]/stage:lg:grid group-data-[models=off]/stage:lg:w-72 group-data-[models=off]/stage:lg:-translate-y-1/2 group-data-[models=off]/stage:lg:grid-cols-1">
              {UNITS.map((unit, i) => (
                <li key={unit.name} ref={(el) => (tags.current[i] = el)} className="lg:pointer-events-auto lg:invisible lg:absolute lg:left-0 lg:top-0 lg:flex lg:items-center group-data-[models=off]/stage:lg:visible group-data-[models=off]/stage:lg:static">
                  <span aria-hidden className={cn("hidden h-px w-7 transition-colors lg:block", on[i] && i < lit ? "bg-[color:var(--l-accent)]" : "bg-[color:var(--l-line)]")} />
                  <button
                    type="button"
                    role="switch"
                    aria-checked={on[i]}
                    aria-label={`${unit.name} on ${unit.host}`}
                    onClick={() => setOn((v) => v.map((live, j) => (j === i ? !live : live)))}
                    className="flex w-full items-center gap-3 rounded-full border border-[color:var(--l-line)] bg-[color:var(--l-panel)] py-1.5 pl-2 pr-4 text-left transition-colors hover:border-[color:var(--l-accent)] lg:w-auto"
                  >
                    <span
                      aria-hidden
                      className={cn("relative h-6 w-10 shrink-0 rounded-full transition-colors duration-300", on[i] && i < lit ? "bg-[#24d5de]" : "bg-[#3b4a60]")}
                    >
                      <span className={cn("absolute left-1 top-1 h-4 w-4 rounded-full bg-[#04161a] transition-transform duration-300", on[i] && i < lit ? "translate-x-4" : "bg-[#dfe8f1]")} />
                    </span>
                    <span className="text-sm leading-tight">
                      <span className="block font-semibold">{unit.name}</span>
                      <span className="block text-[13px] text-[color:var(--l-muted)]">{on[i] ? unit.host : "Off"}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex items-center gap-4 lg:absolute lg:bottom-8 lg:right-12 lg:mt-0">
              <span className="text-sm text-[color:var(--l-muted)]">Example stack</span>
              <button
                type="button"
                onClick={() => setOn(UNITS.map(() => allOff))}
                className="inline-flex h-10 items-center gap-2 rounded-full border border-[color:var(--l-line)] bg-[color:var(--l-panel)] px-4 text-sm font-semibold transition-colors hover:border-[color:var(--l-accent)]"
              >
                <Power aria-hidden className="h-4 w-4" />
                {allOff ? "Bring everything back" : "Switch everything off"}
              </button>
            </div>
          </motion.div>
        </motion.div>
      </div>
    </section>
  );
}
