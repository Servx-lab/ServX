/**
 * Drawing-set primitives shared by the console and the landing page.
 * Panel = a framed detail, Status = a markup-coloured tag, EmptySheet = an honest
 * "nothing here yet" state, Figure = a damped number, ThemeToggle = whiteprint/blueprint.
 */
import * as React from "react";
import { animate, useReducedMotion } from "framer-motion";
import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";

type Tone = "redline" | "hold" | "approved" | "note" | "neutral";

const TONE_TEXT: Record<Tone, string> = {
  redline: "text-redline",
  hold: "text-hold",
  approved: "text-approved",
  note: "text-note",
  neutral: "text-muted-foreground",
};

const TONE_TAG: Record<Tone, string> = {
  redline: "border-redline/50 bg-redline/10 text-redline",
  hold: "border-hold-mark/60 bg-hold-mark/10 text-hold",
  approved: "border-approved/50 bg-approved/10 text-approved",
  note: "border-note/50 bg-note/10 text-note",
  neutral: "border-border bg-secondary text-muted-foreground",
};

/** Map any severity or state word the API uses to a markup tone. */
export function toneFor(value?: string | null): Tone {
  const v = (value ?? "").toLowerCase();
  if (/(critical|high|fail|error|down|denied|danger|crash|offline|revoked|blocked|exposed|on$|active_incident)/.test(v)) return "redline";
  if (/(medium|warn|pending|queued|running|building|deploying|hold|degraded|partial|waiting|gaps)/.test(v)) return "hold";
  // Low is still an open risk, so it is a note, never approved green; info is plain ink
  if (/(ok|success|healthy|live|ready|approved|\ballowed\b|connected|online|pass|complete|done|resolved|secure)/.test(v)) return "approved";
  if (/(\blow\b|note|new)/.test(v)) return "note";
  return "neutral";
}

/** Small square tag: a coloured mark plus a word, never colour alone. */
export function Status({
  tone,
  children,
  className,
  dot = true,
}: {
  tone: Tone;
  children: React.ReactNode;
  className?: string;
  dot?: boolean;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-sm border px-1.5 py-0.5 font-mono text-[10.5px] font-medium uppercase leading-4 tracking-[0.06em] [font-stretch:87.5%]",
        TONE_TAG[tone],
        className,
      )}
    >
      {dot && <span aria-hidden className={cn("h-1.5 w-1.5 shrink-0", tone === "hold" ? "bg-hold-mark" : "bg-current")} />}
      {children}
    </span>
  );
}

export function toneText(tone: Tone) {
  return TONE_TEXT[tone];
}

/** A framed detail: hairline frame, header row with title and optional actions. */
export function Panel({
  title,
  description,
  actions,
  children,
  className,
  bodyClassName,
  as: Tag = "section",
}: {
  title?: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  as?: "section" | "div" | "article";
}) {
  return (
    <Tag className={cn("min-w-0 rounded-md border bg-card text-card-foreground", className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 border-b px-4 py-3">
          <div className="min-w-0">
            {title && <h2 className="text-[15px] font-semibold leading-tight tracking-[-0.01em]">{title}</h2>}
            {description && <p className="mt-1 text-[13px] leading-snug text-muted-foreground">{description}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cn("p-4", bodyClassName)}>{children}</div>
    </Tag>
  );
}

/** Honest empty state: dashed frame (nothing drawn yet), hatch corner, next step. */
export function EmptySheet({
  icon: Icon,
  title,
  children,
  action,
  className,
}: {
  icon?: React.ComponentType<{ className?: string }>;
  title: React.ReactNode;
  children?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "relative flex flex-col items-center justify-center gap-3 overflow-hidden rounded-md border border-dashed border-line-strong bg-card/60 px-6 py-10 text-center",
        className,
      )}
    >
      <span aria-hidden className="hatch pointer-events-none absolute right-0 top-0 h-10 w-10 text-line-strong/50 [clip-path:polygon(0_0,100%_0,100%_100%)]" />
      {Icon && (
        <span className="grid h-10 w-10 place-items-center rounded-sm border border-line-strong bg-background text-muted-foreground">
          <Icon className="h-5 w-5" />
        </span>
      )}
      <h3 className="text-[15px] font-semibold">{title}</h3>
      {children && <div className="max-w-md text-sm leading-relaxed text-muted-foreground">{children}</div>}
      {action && <div className="mt-1 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

/** Label in drafting caps, used for figure captions and table-like keys. */
export function Caps({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cn("label-caps text-muted-foreground", className)}>{children}</span>;
}

/**
 * A number that settles into place with damping, like a meter needle.
 * Reduced motion shows the final value at once.
 */
export function Figure({
  value,
  className,
  format = (n: number) => Math.round(n).toLocaleString(),
}: {
  value: number | null | undefined;
  className?: string;
  format?: (n: number) => string;
}) {
  const reduce = useReducedMotion();
  const [shown, setShown] = React.useState<number>(reduce ? value ?? 0 : 0);
  const from = React.useRef(0);

  React.useEffect(() => {
    if (value == null) return;
    if (reduce) {
      setShown(value);
      return;
    }
    const controls = animate(from.current, value, {
      type: "spring",
      stiffness: 90,
      damping: 16,
      mass: 0.8,
      onUpdate: (v) => setShown(v),
      onComplete: () => setShown(value),
    });
    from.current = value;
    return () => controls.stop();
  }, [value, reduce]);

  return <span className={cn("tabular-nums", className)}>{value == null ? "–" : format(shown)}</span>;
}

/** Whiteprint (light) / blueprint (dark) switch. */
export function ThemeToggle({ className }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  const dark = resolvedTheme === "dark";
  return (
    <button
      type="button"
      onClick={() => setTheme(dark ? "light" : "dark")}
      className={cn(
        "inline-flex h-8 items-center gap-2 rounded-sm border border-border px-2 text-xs font-medium text-muted-foreground transition-colors hover:border-line-strong hover:text-foreground",
        className,
      )}
      aria-label={dark ? "Switch to light sheet" : "Switch to dark sheet"}
      title={dark ? "Light sheet" : "Dark sheet"}
    >
      {dark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
      <span>{dark ? "Light" : "Dark"}</span>
    </button>
  );
}
