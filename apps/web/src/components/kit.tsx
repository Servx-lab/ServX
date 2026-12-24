/**
 * The console's shared parts, in the landing page's language: rounded panels, pill tags, big wide figures.
 * Panel = a titled surface, Status = a state in a pill, EmptyState = an honest "nothing here yet",
 * IconTile = the square behind an icon, Figure = a damped number, ThemeToggle = night/day.
 */
import * as React from "react";
import { animate, useReducedMotion } from "framer-motion";
import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";

export type Tone = "redline" | "hold" | "approved" | "note" | "neutral";

const TONE_TEXT: Record<Tone, string> = {
  redline: "text-redline",
  hold: "text-hold",
  approved: "text-approved",
  note: "text-note",
  neutral: "text-muted-foreground",
};

const TONE_TAG: Record<Tone, string> = {
  redline: "bg-redline/10 text-redline",
  hold: "bg-hold-mark/10 text-hold",
  approved: "bg-approved/10 text-approved",
  note: "bg-note/10 text-note",
  neutral: "bg-muted text-muted-foreground",
};

/** Map any severity or state word the API uses to a tone. */
export function toneFor(value?: string | null): Tone {
  const v = (value ?? "").toLowerCase();
  if (/(critical|high|fail|error|down|denied|danger|crash|offline|revoked|blocked|exposed|on$|active_incident)/.test(v)) return "redline";
  if (/(medium|warn|pending|queued|running|building|deploying|hold|degraded|partial|waiting|gaps)/.test(v)) return "hold";
  // Low is still an open risk, so it is a note, never approved green; info is plain ink
  if (/(ok|success|healthy|live|ready|approved|\ballowed\b|connected|online|pass|complete|done|resolved|secure)/.test(v)) return "approved";
  if (/(\blow\b|note|new)/.test(v)) return "note";
  return "neutral";
}

/** "ACTIVE_INCIDENT" or "running" as people write it. Words that already mix cases stay as they are. */
export function sentence(word: string) {
  const plain = word === word.toUpperCase() && word.length > 3 ? word.toLowerCase().replace(/_/g, " ") : word;
  return plain.charAt(0).toUpperCase() + plain.slice(1);
}

/** Pill tag: a coloured dot plus a word, never colour alone. */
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
        "inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[12.5px] font-medium leading-none",
        TONE_TAG[tone],
        className,
      )}
    >
      {dot && <span aria-hidden className={cn("h-1.5 w-1.5 shrink-0 rounded-full", tone === "hold" ? "bg-hold-mark" : "bg-current")} />}
      {typeof children === "string" ? sentence(children) : children}
    </span>
  );
}

/** The rounded square an icon or a logo sits in */
export function IconTile({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-secondary text-muted-foreground [&>svg]:h-[18px] [&>svg]:w-[18px]", className)}>
      {children}
    </span>
  );
}

export function toneText(tone: Tone) {
  return TONE_TEXT[tone];
}

/** A titled surface. `flush` hands the whole width to a list or a table. */
export function Panel({
  title,
  description,
  actions,
  children,
  className,
  bodyClassName,
  flush = false,
  as: Tag = "section",
}: {
  title?: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  flush?: boolean;
  as?: "section" | "div" | "article";
}) {
  const header = Boolean(title || actions);
  return (
    <Tag className={cn("min-w-0 overflow-clip rounded-3xl border bg-card text-card-foreground", className)}>
      {header && (
        <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3 px-5 pb-4 pt-5 md:px-6 md:pt-6">
          <div className="min-w-0">
            {title && <h2 className="font-display text-lg font-bold leading-tight tracking-tight">{title}</h2>}
            {description && <p className="mt-1.5 max-w-[70ch] text-sm leading-snug text-muted-foreground">{description}</p>}
          </div>
          {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cn(!flush && "p-5 md:p-6", !flush && header && "pt-0 md:pt-0", bodyClassName)}>{children}</div>
    </Tag>
  );
}

/** Honest empty state: what is missing, why, and the next step. */
export function EmptyState({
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
    <div className={cn("flex flex-col items-center justify-center rounded-2xl bg-secondary/50 px-6 py-12 text-center", className)}>
      {Icon && (
        <span className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-brand/10 text-brand">
          <Icon className="h-5 w-5" />
        </span>
      )}
      <h3 className="font-display text-lg font-bold tracking-tight">{title}</h3>
      {children && <div className="mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">{children}</div>}
      {action && <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

/** Small label above a value or a list. */
export function FieldLabel({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cn("label", className)}>{children}</span>;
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

/** Night / day switch. */
export function ThemeToggle({ className }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  const dark = resolvedTheme === "dark";
  const label = dark ? "Switch to light theme" : "Switch to dark theme";
  return (
    <button
      type="button"
      onClick={() => setTheme(dark ? "light" : "dark")}
      className={cn(
        "grid h-9 w-9 shrink-0 place-items-center rounded-full border border-border text-muted-foreground transition-colors hover:border-brand hover:text-foreground",
        className,
      )}
      aria-label={label}
      title={label}
    >
      {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </button>
  );
}
