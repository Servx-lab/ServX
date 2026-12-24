import { useEffect, useRef, useState, type ReactNode } from "react";
import { motion, useReducedMotion, useScroll, useTransform } from "framer-motion";
import { cn } from "@/lib/utils";
import { isMirrored, Mirrored, useMirrored } from "./sides";

const EASE = [0.16, 1, 0.3, 1] as const;

/** Where a heading's words come from */
const WORDS = {
  tip: { y: "0.7em", rotateX: -70 },
  left: { x: "-1.6em", rotateY: 50 },
  right: { x: "1.6em", rotateY: -50 },
  deep: { scale: 0.3, y: "0.3em" },
  drop: { y: "-0.9em", rotateX: 70 },
};
const HOME = { opacity: 1, x: 0, y: 0, scale: 1, rotateX: 0, rotateY: 0 };

/** A section heading whose words fly into place, with one short paragraph under it */
export function Heading({
  title,
  children,
  className,
  enter = "tip",
}: {
  title: string;
  children: ReactNode;
  className?: string;
  enter?: keyof typeof WORDS;
}) {
  const mirrored = useMirrored();
  // Where sections snap, the words play again on every visit, like the demo beside them
  const once = !useFits();
  // Words from the left come from the right when the section is laid out the other way round
  const from = mirrored && enter === "left" ? "right" : mirrored && enter === "right" ? "left" : enter;
  return (
    <div data-heading className={cn("max-w-[42rem]", className)}>
      <motion.h2
        initial="down"
        whileInView="up"
        viewport={{ once, amount: 0.6 }}
        transition={{ staggerChildren: 0.045 }}
        className="landing-display font-display text-[clamp(2.1rem,4.4vw,4rem)] [perspective:900px]"
      >
        {title.split(" ").map((word, i) => (
          <span key={i}>
            <motion.span
              variants={{ down: { ...HOME, opacity: 0, ...WORDS[from] }, up: HOME }}
              transition={{ duration: 0.8, ease: EASE }}
              className="inline-block origin-bottom"
            >
              {word}
            </motion.span>{" "}
          </span>
        ))}
      </motion.h2>
      <motion.p
        initial={{ opacity: 0, y: 24 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once, amount: 0.6 }}
        transition={{ duration: 0.8, ease: EASE, delay: 0.15 }}
        className="mt-6 max-w-[52ch] text-[17px] leading-relaxed text-[color:var(--l-muted)] md:text-lg"
      >
        {children}
      </motion.p>
    </div>
  );
}

/**
 * One section of the page. As it leaves, its content tips back and sinks away, so the next section
 * takes the stage instead of just following on. Where sections snap, it fills exactly one window,
 * unless it is `long`: then its parts are the stops (see landing.css).
 */
export function Section({
  id,
  tone,
  className,
  inner,
  long = false,
  children,
}: {
  id: string;
  tone: "night" | "day";
  className?: string;
  inner?: string;
  long?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["end 0.62", "end start"] });
  const scale = useTransform(scrollYProgress, [0, 1], [1, 0.8]);
  const rotateX = useTransform(scrollYProgress, [0, 1], [0, 16]);
  const opacity = useTransform(scrollYProgress, [0.1, 1], [1, 0]);
  const willChange = useTransform(scrollYProgress, (v) => (v > 0 && v < 1 ? "transform, opacity" : "auto"));
  const mirrored = isMirrored(id);
  // A long section only fades: tipping it back would move the stops inside it
  const exit = long ? { opacity } : { scale, rotateX, opacity, willChange, transformPerspective: 1400, transformOrigin: "50% 100%" };
  return (
    <section ref={ref} id={id} data-tone={tone} className={cn(shell, long ? "landing-long" : "landing-panel landing-stop", "scroll-mt-0 py-20 md:py-28 lg:py-36", className)}>
      <motion.div
        data-mirrored={mirrored}
        className={inner}
        style={reduced ? undefined : exit}
      >
        <Mirrored.Provider value={mirrored}>{children}</Mirrored.Provider>
      </motion.div>
    </section>
  );
}

const BUTTON =
  "inline-flex h-12 items-center justify-center gap-2 rounded-full px-6 text-[15px] font-semibold transition-[background-color,border-color,transform] active:scale-[0.98]";

export const primaryButton = cn(BUTTON, "bg-[color:var(--l-fg)] text-[color:var(--l-bg)] hover:bg-[color:var(--l-accent)]");
export const quietButton = cn(
  BUTTON,
  "border border-[color:var(--l-line)] text-[color:var(--l-fg)] hover:border-[color:var(--l-accent)]",
);

/** Page margins. The left one clears the floating dock on wide screens. */
export const shell = "mx-auto w-full max-w-[1400px] px-5 md:px-10 lg:pl-28 lg:pr-12";

function useMedia(text: string) {
  const [matches, setMatches] = useState(() => window.matchMedia(text).matches);
  useEffect(() => {
    const query = window.matchMedia(text);
    const change = () => setMatches(query.matches);
    change();
    query.addEventListener("change", change);
    return () => query.removeEventListener("change", change);
  }, [text]);
  return matches;
}

/** True where the layout has room for a model beside the words. Matches Tailwind's `lg`. */
export const useWide = () => useMedia("(min-width: 1024px)");

/** True where every section fills one window and scrolling snaps. Matches the query in landing.css. */
export const useFits = () => useMedia("(min-width: 1024px) and (min-height: 600px)");
