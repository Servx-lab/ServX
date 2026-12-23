import { useEffect, useState, type ReactNode } from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

const EASE = [0.16, 1, 0.3, 1] as const;

/** A section heading whose words tip up into place, with one short paragraph under it */
export function Heading({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("max-w-[42rem]", className)}>
      <motion.h2
        initial="down"
        whileInView="up"
        viewport={{ once: true, amount: 0.6 }}
        transition={{ staggerChildren: 0.045 }}
        className="landing-display font-display text-[clamp(2.1rem,4.4vw,4rem)] [perspective:900px]"
      >
        {title.split(" ").map((word, i) => (
          <span key={i}>
            <motion.span
              variants={{ down: { opacity: 0, y: "0.7em", rotateX: -70 }, up: { opacity: 1, y: 0, rotateX: 0 } }}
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
        viewport={{ once: true, amount: 0.6 }}
        transition={{ duration: 0.8, ease: EASE, delay: 0.15 }}
        className="mt-6 max-w-[52ch] text-[17px] leading-relaxed text-[color:var(--l-muted)] md:text-lg"
      >
        {children}
      </motion.p>
    </div>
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

const WIDE = "(min-width: 1024px)";

/** True where the layout has room for a model beside the words. Matches Tailwind's `lg`. */
export function useWide() {
  const [wide, setWide] = useState(() => window.matchMedia(WIDE).matches);
  useEffect(() => {
    const query = window.matchMedia(WIDE);
    const change = () => setWide(query.matches);
    query.addEventListener("change", change);
    return () => query.removeEventListener("change", change);
  }, []);
  return wide;
}
