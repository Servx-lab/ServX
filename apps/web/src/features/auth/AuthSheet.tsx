import * as React from "react";
import ServXLogo from "@/components/ServXLogo";
import { ThemeToggle } from "@/components/drawing";
import { cn } from "@/lib/utils";

/**
 * Standalone auth screens (no sidebar): the drafting grid, one framed sheet centred on it,
 * and a title strip closed by a double rule, like PageLayout's.
 */
export function AuthSheet({
  title,
  subtitle,
  icon,
  alert = false,
  children,
  width = "max-w-lg",
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  /** Optional mark drawn in a square tile beside the title. */
  icon?: React.ReactNode;
  /** Redline the tile: the screen is reporting a refusal. */
  alert?: boolean;
  children: React.ReactNode;
  width?: string;
}) {
  return (
    <div className="sheet-grid flex min-h-[100dvh] w-full flex-col bg-background text-foreground">
      <header className="flex items-center justify-between px-4 py-4 md:px-8">
        <ServXLogo size="sm" wordmark className="items-start" />
        <ThemeToggle />
      </header>

      <main className="flex flex-1 items-start justify-center px-4 pb-12 pt-4 md:items-center md:pt-0">
        <div className={cn("w-full animate-sheet-in", width)}>
          <div className="min-w-0 border-[1.5px] border-foreground bg-card">
            <div className="relative flex items-start gap-3 border-b border-line-strong px-5 pb-4 pt-5 md:px-6">
              {icon && (
                <span
                  className={cn(
                    "grid h-8 w-8 shrink-0 place-items-center rounded-sm border bg-background text-muted-foreground",
                    alert && "border-redline/50 text-redline",
                  )}
                >
                  {icon}
                </span>
              )}
              <div className="min-w-0">
                <h1 className="font-display text-[22px] font-bold leading-[1.1] tracking-[-0.02em] [font-stretch:108%] md:text-2xl">
                  {title}
                </h1>
                {subtitle && <p className="mt-1.5 max-w-[60ch] text-sm leading-relaxed text-muted-foreground">{subtitle}</p>}
              </div>
              {/* Second rule of the double border */}
              <span aria-hidden className="pointer-events-none absolute inset-x-0 -bottom-[4px] h-px bg-border" />
            </div>
            <div className="mt-[4px]">{children}</div>
          </div>
        </div>
      </main>
    </div>
  );
}

/** Ruled key/value list: label in drafting caps, value in mono (ids, addresses, emails). */
export function KeyRows({
  rows,
  className,
}: {
  rows: { k: string; v: React.ReactNode; plain?: boolean }[];
  className?: string;
}) {
  return (
    <dl className={cn("divide-y border", className)}>
      {rows.map((r) => (
        <div key={r.k} className="grid grid-cols-[104px_minmax(0,1fr)] items-baseline gap-3 px-3 py-2">
          <dt className="label-caps text-muted-foreground">{r.k}</dt>
          <dd className={cn("min-w-0 break-words text-foreground", r.plain ? "text-sm" : "break-all font-mono text-[12px]")}>{r.v}</dd>
        </div>
      ))}
    </dl>
  );
}
