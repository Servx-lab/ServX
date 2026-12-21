// Adapted from Bencho "Context meter", bar style (https://bencho.dev/blocks/context-meter).
// MIT License, Copyright (c) 2026 Lorenzo Cabra. See apps/web/THIRD_PARTY_NOTICES.md.
// ServX changes: parts of any whole come in as props instead of a fixed context window; segments
// take the drawing set's hatched markup tones and 2px corners; the dot field, Compact and sounds are gone.
import { useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Status } from "@/components/drawing";
import { cn } from "@/lib/utils";

export type ShareTone = "redline" | "hold" | "approved" | "note" | "neutral";
export type SharePart = { id: string; name: string; value: number; tone: ShareTone };

const TONE_TEXT: Record<ShareTone, string> = {
  redline: "text-redline",
  hold: "text-hold",
  approved: "text-approved",
  note: "text-note",
  neutral: "text-muted-foreground",
};

/* The bar is one shape cut into pieces: square-ish at its two ends, nearly square where two pieces meet. */
const OUTER = 2;
const INNER = 1;
const corners = (first: boolean, last: boolean) => ({
  borderTopLeftRadius: first ? OUTER : INNER,
  borderBottomLeftRadius: first ? OUTER : INNER,
  borderTopRightRadius: last ? OUTER : INNER,
  borderBottomRightRadius: last ? OUTER : INNER,
});

/* Bencho's odometer: a digit that changes rises a hair out of a 2px blur and lands a touch past its mark,
   left to right 70ms apart, from below when the figure grows and from above when it shrinks. Each digit
   is keyed by its place counted from the right, so a digit that did not change never moves. */
function Roll({ text, up }: { text: string; up: boolean }) {
  const chars = text.split("");
  return (
    <span className="flex leading-none" aria-hidden="true">
      {chars.map((c, i) => {
        const place = chars.length - 1 - i;
        return (
          <span key={`p${place}`} className="relative inline-block h-[1.15em] overflow-hidden">
            <AnimatePresence initial={false} mode="popLayout">
              <motion.span
                key={c}
                className="block leading-[1.15em]"
                initial={{ y: up ? "0.18em" : "-0.18em", opacity: 0, filter: "blur(2px)" }}
                animate={{ y: "0em", opacity: 1, filter: "blur(0px)" }}
                exit={{ opacity: 0, filter: "blur(2px)", transition: { duration: 0.16 } }}
                transition={{ duration: 0.5, ease: [0.34, 1.45, 0.64, 1], delay: i * 0.07 }}
              >
                {c}
              </motion.span>
            </AnimatePresence>
          </span>
        );
      })}
    </span>
  );
}

/**
 * Parts of one whole as a single stacked bar. Point at a segment or a tag (or focus the tag) and that
 * part holds while the rest fall back, and the figure rolls from the total to that part's count.
 */
export function ShareMeter({ parts, unit, className }: { parts: SharePart[]; unit: string; className?: string }) {
  const reduce = useReducedMotion();
  const [hot, setHot] = useState<string | null>(null);
  const total = parts.reduce((sum, p) => sum + p.value, 0);
  const hotPart = parts.find((p) => p.id === hot);
  const target = hotPart ? hotPart.value : total;
  /* which way the wheels turn: up for more, down for less */
  const last = useRef(target);
  const up = useRef(true);
  if (target !== last.current) {
    up.current = target > last.current;
    last.current = target;
  }

  return (
    <div className={cn("w-full select-none", className)} onPointerLeave={() => setHot(null)}>
      <div className="flex items-baseline gap-2" aria-live="polite">
        <span className="relative font-mono text-[30px] font-semibold leading-8 tabular-nums">
          <span className="sr-only">{hotPart ? `${target} ${hotPart.name}` : `${total} ${unit}`}</span>
          {reduce ? <span aria-hidden="true">{target}</span> : <Roll text={String(target)} up={up.current} />}
        </span>
        <span className="label-caps text-muted-foreground">{hotPart ? hotPart.name : unit}</span>
      </div>

      <div className="mt-3 flex h-7 gap-[3px]" aria-hidden="true">
        {parts.map((p, n) => (
          <i
            key={p.id}
            className={cn(
              "hatch block min-w-[3px] basis-0 border-[1.5px] border-current",
              "[transition:flex-grow_820ms_cubic-bezier(0.65,0,0.2,1),opacity_220ms_ease] motion-reduce:[transition:none]",
              TONE_TEXT[p.tone],
              hot !== null && hot !== p.id && "opacity-[0.22]",
            )}
            style={{ flexGrow: p.value, ...corners(n === 0, n === parts.length - 1) }}
            onPointerEnter={() => setHot(p.id)}
          />
        ))}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {parts.map((p) => (
          <button
            key={p.id}
            type="button"
            className={cn(
              "cursor-default rounded-sm transition-transform duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1",
              hot === p.id && "scale-[0.975]",
            )}
            onPointerEnter={() => setHot(p.id)}
            onFocus={() => setHot(p.id)}
            onBlur={() => setHot(null)}
          >
            <Status tone={p.tone}>
              {p.name} {p.value}
            </Status>
          </button>
        ))}
      </div>
    </div>
  );
}
